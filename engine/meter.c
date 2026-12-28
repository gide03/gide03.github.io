/* SPDX-License-Identifier: GPL-2.0-only
 *
 * A DLMS/COSEM meter (server) and a client in one WebAssembly module, both
 * running the Gurux DLMS C stack. They only exchange HDLC or TCP wrapper
 * frames, and every frame is reported to JavaScript.
 *
 * JavaScript owns the object model: it adds associations and objects, pushes
 * values as A-XDR bytes, and drives the client step by step: open the link,
 * associate, then read, write or execute.
 */
#include <emscripten.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "client.h"
#include "cosem.h"
#include "gxkey.h"
#include "server.h"

#define FRAME_SIZE 128
#define PDU_SIZE 1024
#define MAX_OBJECTS 200
#define MAX_ASSOCIATIONS 8
#define SERVER_ADDRESS 1
#define MAX_ATTRIBUTES 9

static dlmsServerSettings srv;
static dlmsSettings cli;
static unsigned char frameBuf[PDU_SIZE + 64] /* a wrapper frame holds a whole PDU */, pduBuf[PDU_SIZE + 64];
static gxByteBuffer result;
static int ready;
static gxAssociationLogicalName *assocs[MAX_ASSOCIATIONS];
static int assocCount;

/* Rights of one association on one object. attributes[i]: 0 none, 1 read, 2 write, 3 both.
 * methods: bit n is set when method n may be executed. */
typedef struct { unsigned char attributes[MAX_ATTRIBUTES + 1]; unsigned char methods; } rights;
typedef struct { gxObject *obj; rights of[MAX_ASSOCIATIONS]; } entry;
static entry entries[MAX_OBJECTS];
static int entryCount;
static int32_t clockOffset; /* Seconds between the meter clock and the browser clock. */

EM_JS(void, js_frame, (int fromMeter, const unsigned char *p, int n), {
    Module.onFrame(fromMeter, Array.from(HEAPU8.subarray(p, p + n)));
});

static gxObject *find(int cls, const unsigned char *ln)
{
    for (int i = 0; i != entryCount; ++i)
        if (entries[i].obj->objectType == cls && memcmp(entries[i].obj->logicalName, ln, 6) == 0)
            return entries[i].obj;
    return NULL;
}

/* Index of the association for a client address, or -1. */
static int assocOf(uint32_t client)
{
    for (int i = 0; i != assocCount; ++i)
        if ((uint32_t)assocs[i]->clientSAP == client)
            return i;
    return -1;
}

static const rights *rightsOf(dlmsSettings *s, gxObject *obj)
{
    int a = assocOf(s->clientAddress);
    for (int i = 0; a != -1 && i != entryCount; ++i)
        if (entries[i].obj == obj)
            return &entries[i].of[a];
    return NULL;
}

/* ---------------------------------------------------------------- Server */

void time_now(gxtime *value, unsigned char meterTime)
{
    (void)meterTime;
    time_initUnix(value, (uint32_t)(time(NULL) + clockOffset));
}

/* Milliseconds since start, used for the inactivity timeout. */
uint32_t time_elapsed(void) { return (uint32_t)emscripten_get_now(); }

/* A frame for an unknown client address gets no answer, as on a real meter. */
unsigned char svr_isTarget(dlmsSettings *s, uint32_t server, uint32_t client)
{
    int a = assocOf(client);
    if (server != SERVER_ADDRESS || a == -1)
        return 0;
    s->proposedConformance = assocs[a]->xDLMSContextInfo.conformance;
    return 1;
}

DLMS_SOURCE_DIAGNOSTIC svr_validateAuthentication(
    dlmsServerSettings *s, DLMS_AUTHENTICATION auth, gxByteBuffer *password)
{
    int a = assocOf(s->base.clientAddress);
    if (a == -1)
        return DLMS_SOURCE_DIAGNOSTIC_NO_REASON_GIVEN;
    if (auth != assocs[a]->authenticationMechanismName.mechanismId)
        return auth == DLMS_AUTHENTICATION_NONE ? DLMS_SOURCE_DIAGNOSTIC_AUTHENTICATION_REQUIRED
                                                : DLMS_SOURCE_DIAGNOSTIC_AUTHENTICATION_MECHANISM_NAME_NOT_RECOGNISED;
    if (auth == DLMS_AUTHENTICATION_LOW &&
        (password->size != assocs[a]->secret.size ||
         memcmp(password->data, assocs[a]->secret.data, password->size) != 0))
        return DLMS_SOURCE_DIAGNOSTIC_AUTHENTICATION_FAILURE;
    return DLMS_SOURCE_DIAGNOSTIC_NONE;
}

DLMS_ATTRIBUTE_ACCESS svr_getAttributeAccess(dlmsSettings *s, gxObject *obj, unsigned char index)
{
    const rights *r;
    if (obj->objectType == DLMS_OBJECT_TYPE_ASSOCIATION_LOGICAL_NAME)
    {
        int a = assocOf(s->clientAddress);
        /* A client sees its own association only, and never the password. */
        return a != -1 && obj == (gxObject *)assocs[a] && index != 7 ? DLMS_ACCESS_MODE_READ : DLMS_ACCESS_MODE_NONE;
    }
    r = rightsOf(s, obj);
    return r != NULL && index <= MAX_ATTRIBUTES ? (DLMS_ATTRIBUTE_ACCESS)r->attributes[index] : DLMS_ACCESS_MODE_NONE;
}

DLMS_METHOD_ACCESS_MODE svr_getMethodAccess(dlmsSettings *s, gxObject *obj, unsigned char index)
{
    const rights *r = rightsOf(s, obj);
    return obj->objectType == DLMS_OBJECT_TYPE_DISCONNECT_CONTROL && r != NULL && (r->methods >> index & 1)
               ? DLMS_METHOD_ACCESS_MODE_ACCESS
               : DLMS_METHOD_ACCESS_MODE_NONE;
}

/* 0.0.40.0.0.255 means "the association I am using". */
int svr_findObject(dlmsSettings *s, DLMS_OBJECT_TYPE type, int sn, unsigned char *ln, gxValueEventArg *e)
{
    static const unsigned char current[6] = {0, 0, 40, 0, 0, 255};
    int a = assocOf(s->clientAddress);
    (void)sn;
    if (type == DLMS_OBJECT_TYPE_ASSOCIATION_LOGICAL_NAME && a != -1 && memcmp(ln, current, 6) == 0)
        e->target = (gxObject *)assocs[a];
    return 0;
}

void svr_preRead(dlmsSettings *s, gxValueEventCollection *args)
{
    (void)s;
    gxValueEventArg *e;
    for (int i = 0; i != args->size; ++i)
        if (vec_getByIndex(args, i, &e) == 0 && e->target->objectType == DLMS_OBJECT_TYPE_CLOCK && e->index == 2)
            time_now(&((gxClock *)e->target)->time, 1);
}

void svr_preAction(dlmsSettings *s, gxValueEventCollection *args)
{
    (void)s;
    gxValueEventArg *e;
    for (int i = 0; i != args->size; ++i)
    {
        if (vec_getByIndex(args, i, &e) != 0 || e->target->objectType != DLMS_OBJECT_TYPE_DISCONNECT_CONTROL)
            continue;
        gxDisconnectControl *d = (gxDisconnectControl *)e->target;
        if (e->index != 1 && e->index != 2)
        {
            e->error = DLMS_ERROR_CODE_INCONSISTENT_CLASS_OR_OBJECT;
            continue;
        }
        d->outputState = e->index == 2;
        d->controlState = d->outputState ? DLMS_CONTROL_STATE_CONNECTED : DLMS_CONTROL_STATE_DISCONNECTED;
        e->handled = 1;
    }
}

void svr_preWrite(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_preGet(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_postGet(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_postRead(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }

/* A written clock keeps running from the new time. */
void svr_postWrite(dlmsSettings *s, gxValueEventCollection *args)
{
    (void)s;
    gxValueEventArg *e;
    for (int i = 0; i != args->size; ++i)
        if (vec_getByIndex(args, i, &e) == 0 && e->error == 0 && e->index == 2 &&
            e->target->objectType == DLMS_OBJECT_TYPE_CLOCK)
        {
            /* timegm, because time_toUnixTime2 would use the time zone of the browser.
             * The deviation is what to add to local time to get UTC, 0x8000 when not given. */
            gxtime t = ((gxClock *)e->target)->time;
            int32_t deviation = t.deviation == (short)0x8000 ? 0 : t.deviation;
            clockOffset = (int32_t)(timegm(&t.value) + 60 * deviation - time(NULL));
        }
}

void svr_postAction(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_getDataType(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
int svr_connected(dlmsServerSettings *s) { (void)s; return 0; }
int svr_invalidConnection(dlmsServerSettings *s) { (void)s; return 0; }
int svr_disconnected(dlmsServerSettings *s) { (void)s; return 0; }

/* ---------------------------------------------------------- Object model */

static void clientReset(void)
{
    if (ready)
        cl_clear(&cli);
    cl_init(&cli, 1, 1, SERVER_ADDRESS, DLMS_AUTHENTICATION_NONE, NULL, DLMS_INTERFACE_TYPE_HDLC);
}

/* Drop every object and start an empty meter. */
EMSCRIPTEN_KEEPALIVE void meter_reset(void)
{
    if (ready)
    {
        for (int i = 0; i != assocCount; ++i)
            oa_empty(&assocs[i]->objectList);
        oa_clear(&srv.base.objects, 1);
        svr_clear(&srv);
        bb_clear(&result);
    }
    clientReset();
    entryCount = assocCount = 0;
    clockOffset = 0;
    bb_init(&result);
    svr_init(&srv, 1, DLMS_INTERFACE_TYPE_HDLC, FRAME_SIZE, PDU_SIZE, frameBuf, sizeof(frameBuf), pduBuf,
             sizeof(pduBuf));
    ready = 1;
}

/* Add an association as object 0.0.40.0.n.255. authentication: 0 none, 1 password. */
EMSCRIPTEN_KEEPALIVE int meter_association(int client, int authentication, const char *password)
{
    const unsigned char ln[6] = {0, 0, 40, 0, (unsigned char)(assocCount + 1), 255};
    gxAssociationLogicalName *a;
    int ret;
    if (assocCount == MAX_ASSOCIATIONS || client < 1 || client > 127 || assocOf((uint32_t)client) != -1 ||
        (authentication != DLMS_AUTHENTICATION_NONE && authentication != DLMS_AUTHENTICATION_LOW))
        return DLMS_ERROR_CODE_INVALID_PARAMETER;
    if ((ret = cosem_createObject(DLMS_OBJECT_TYPE_ASSOCIATION_LOGICAL_NAME, (gxObject **)&a)) != 0)
        return ret;
    memcpy(a->base.logicalName, ln, 6);
    a->authenticationMechanismName.mechanismId = (DLMS_AUTHENTICATION)authentication;
    a->clientSAP = (signed char)client;
    a->serverSAP = SERVER_ADDRESS;
    a->xDLMSContextInfo.dlmsVersionNumber = 6;
    a->xDLMSContextInfo.maxSendPduSize = a->xDLMSContextInfo.maxReceivePduSize = PDU_SIZE;
    a->xDLMSContextInfo.conformance = DLMS_CONFORMANCE_GET | DLMS_CONFORMANCE_BLOCK_TRANSFER_WITH_GET_OR_READ;
    if (authentication != DLMS_AUTHENTICATION_NONE)
        a->xDLMSContextInfo.conformance |= DLMS_CONFORMANCE_SET | DLMS_CONFORMANCE_ACTION;
    assocs[assocCount++] = a;
    if ((ret = oa_push(&srv.base.objects, (gxObject *)a)) != 0 || (ret = oa_push(&a->objectList, (gxObject *)a)) != 0)
        return ret;
    return bb_addString(&a->secret, password);
}

EMSCRIPTEN_KEEPALIVE int meter_add(int cls, const unsigned char *ln, int scaler, int unit)
{
    gxObject *o;
    int ret;
    if (entryCount == MAX_OBJECTS)
        return DLMS_ERROR_CODE_OUTOFMEMORY;
    if (cls != DLMS_OBJECT_TYPE_DATA && cls != DLMS_OBJECT_TYPE_REGISTER && cls != DLMS_OBJECT_TYPE_CLOCK &&
        cls != DLMS_OBJECT_TYPE_DISCONNECT_CONTROL)
        return DLMS_ERROR_CODE_UNAVAILABLE_OBJECT;
    if (find(cls, ln) != NULL)
        return DLMS_ERROR_CODE_INVALID_PARAMETER;
    if ((ret = cosem_createObject((DLMS_OBJECT_TYPE)cls, &o)) != 0)
        return ret;
    memcpy(o->logicalName, ln, 6);
    if (cls == DLMS_OBJECT_TYPE_REGISTER)
    {
        ((gxRegister *)o)->scaler = (signed char)scaler;
        ((gxRegister *)o)->unit = (unsigned char)unit;
    }
    memset(&entries[entryCount], 0, sizeof(entry));
    entries[entryCount++].obj = o;
    return oa_push(&srv.base.objects, o);
}

/* Set the rights of one association on one attribute, or with a negative index on one method.
 * An object is listed for an association as soon as it has any right on it. */
EMSCRIPTEN_KEEPALIVE int meter_access(int cls, const unsigned char *ln, int client, int index, int mode)
{
    static const rights none;
    int a = assocOf((uint32_t)client);
    gxObject *o = find(cls, ln);
    if (a == -1 || o == NULL)
        return DLMS_ERROR_CODE_UNDEFINED_OBJECT;
    if (index == 0 || index > MAX_ATTRIBUTES || index < -7 || mode < 1 || mode > 3)
        return DLMS_ERROR_CODE_INVALID_PARAMETER;
    for (int i = 0; i != entryCount; ++i)
    {
        rights *r = &entries[i].of[a];
        if (entries[i].obj != o)
            continue;
        if (memcmp(r, &none, sizeof(none)) == 0)
        {
            int ret = oa_push(&assocs[a]->objectList, o);
            if (ret != 0)
                return ret;
        }
        if (index > 0)
            r->attributes[index] = (unsigned char)mode;
        else
            r->methods |= (unsigned char)(1 << -index);
    }
    return 0;
}

/* Set the value of a Data or Register from A-XDR bytes. */
EMSCRIPTEN_KEEPALIVE int meter_set(int cls, const unsigned char *ln, unsigned char *axdr, int size)
{
    gxObject *o = find(cls, ln);
    dlmsVARIANT *target, value;
    gxDataInfo info;
    gxByteBuffer bb;
    int ret;
    if (o == NULL)
        return DLMS_ERROR_CODE_UNDEFINED_OBJECT;
    if (cls == DLMS_OBJECT_TYPE_DATA)
        target = &((gxData *)o)->value;
    else if (cls == DLMS_OBJECT_TYPE_REGISTER)
        target = &((gxRegister *)o)->value;
    else
        return DLMS_ERROR_CODE_READ_WRITE_DENIED;
    bb_init(&bb);
    var_init(&value);
    di_init(&info);
    if ((ret = bb_set(&bb, axdr, size)) == 0 && (ret = dlms_getData(&bb, &info, &value)) == 0)
    {
        if (!info.complete || bb.position != bb.size)
            ret = DLMS_ERROR_CODE_INVALID_PARAMETER;
        else
        {
            var_clear(target);
            ret = var_copy(target, &value);
        }
    }
    var_clear(&value);
    bb_clear(&bb);
    return ret;
}

EMSCRIPTEN_KEEPALIVE int meter_setRelay(const unsigned char *ln, int closed)
{
    gxDisconnectControl *d = (gxDisconnectControl *)find(DLMS_OBJECT_TYPE_DISCONNECT_CONTROL, ln);
    if (d == NULL)
        return DLMS_ERROR_CODE_UNDEFINED_OBJECT;
    d->outputState = closed != 0;
    d->controlState = closed ? DLMS_CONTROL_STATE_CONNECTED : DLMS_CONTROL_STATE_DISCONNECTED;
    d->controlMode = DLMS_CONTROL_MODE_MODE_4; /* Remote disconnect and direct remote reconnect. */
    return 0;
}

/* 1 closed, 0 open, -1 when the model has no such relay. */
EMSCRIPTEN_KEEPALIVE int meter_relay(const unsigned char *ln)
{
    gxDisconnectControl *d = (gxDisconnectControl *)find(DLMS_OBJECT_TYPE_DISCONNECT_CONTROL, ln);
    return d == NULL ? -1 : d->outputState;
}

EMSCRIPTEN_KEEPALIVE int meter_setTimeZone(const unsigned char *ln, int minutes)
{
    gxClock *c = (gxClock *)find(DLMS_OBJECT_TYPE_CLOCK, ln);
    if (c == NULL)
        return DLMS_ERROR_CODE_UNDEFINED_OBJECT;
    c->timeZone = (int16_t)minutes;
    return 0;
}

EMSCRIPTEN_KEEPALIVE int meter_start(void) { return svr_initialize(&srv); }

/* Start a new link, with HDLC frames or with the TCP wrapper. */
EMSCRIPTEN_KEEPALIVE void meter_interface(int wrapper)
{
    srv.base.interfaceType = wrapper ? DLMS_INTERFACE_TYPE_WRAPPER : DLMS_INTERFACE_TYPE_HDLC;
    bb_clear(&srv.receivedData);
    svr_reset(&srv);
}

/* One frame from a client outside this module. The reply, if any, goes to js_frame. */
EMSCRIPTEN_KEEPALIVE int meter_frame(unsigned char *data, int size)
{
    gxByteBuffer rx;
    int ret;
    bb_init(&rx);
    js_frame(0, data, size);
    ret = svr_handleRequest2(&srv, data, (uint16_t)size, &rx);
    if (rx.size != 0)
        js_frame(1, rx.data, rx.size);
    bb_clear(&rx);
    return ret;
}

/* The line was cut: close the link without a DISC. */
EMSCRIPTEN_KEEPALIVE void meter_unlink(void) { svr_reset(&srv); }

/* Put the current value of a writable attribute in the result, as A-XDR. */
EMSCRIPTEN_KEEPALIVE int meter_get(int cls, const unsigned char *ln, int attribute)
{
    gxObject *o = find(cls, ln);
    int ret;
    bb_clear(&result);
    if (o == NULL)
        return DLMS_ERROR_CODE_UNDEFINED_OBJECT;
    if (cls == DLMS_OBJECT_TYPE_CLOCK && attribute == 3)
    {
        if ((ret = bb_setUInt8(&result, DLMS_DATA_TYPE_INT16)) == 0)
            ret = bb_setUInt16(&result, (uint16_t)((gxClock *)o)->timeZone);
        return ret;
    }
    if (cls == DLMS_OBJECT_TYPE_REGISTER && attribute == 3)
    {
        const unsigned char v[6] = {DLMS_DATA_TYPE_STRUCTURE, 2, DLMS_DATA_TYPE_INT8,
                                    (unsigned char)((gxRegister *)o)->scaler, DLMS_DATA_TYPE_ENUM,
                                    ((gxRegister *)o)->unit};
        return bb_set(&result, v, sizeof(v));
    }
    if (attribute == 2 && (cls == DLMS_OBJECT_TYPE_DATA || cls == DLMS_OBJECT_TYPE_REGISTER))
    {
        dlmsVARIANT *v = cls == DLMS_OBJECT_TYPE_DATA ? &((gxData *)o)->value : &((gxRegister *)o)->value;
        return dlms_setData(&result, v->vt, v);
    }
    return DLMS_ERROR_CODE_INVALID_PARAMETER;
}

/* ---------------------------------------------------------------- Client */

/* Send messages to the meter and collect the whole reply. */
static int transfer(message *out, gxReplyData *reply)
{
    gxByteBuffer rx, rr;
    int ret = 0;
    bb_init(&rx);
    bb_init(&rr);
    for (int i = 0; i != out->size && ret == 0; ++i)
    {
        gxByteBuffer *tx = out->data[i];
        for (;;)
        {
            reply->complete = 0;
            bb_clear(&rx);
            js_frame(0, tx->data, tx->size);
            ret = svr_handleRequest2(&srv, tx->data, tx->size, &rx);
            if (rx.size == 0)
            {
                ret = DLMS_ERROR_CODE_RECEIVE_FAILED;
                break;
            }
            js_frame(1, rx.data, rx.size);
            if ((ret = cl_getData(&cli, &rx, reply)) != 0 || !reply_isMoreData(reply))
                break;
            bb_clear(&rr);
            if ((ret = cl_receiverReady(&cli, reply->moreData, &rr)) != 0)
                break;
            tx = &rr;
        }
    }
    bb_clear(&rx);
    bb_clear(&rr);
    return ret;
}

typedef int (*parser)(dlmsSettings *, gxByteBuffer *);

static int step(int ret, message *m, parser parse)
{
    gxReplyData reply;
    reply_init(&reply);
    if (parse == NULL)
        reply.ignoreValue = 1; /* Keep the A-XDR bytes, JavaScript decodes them. */
    if (ret == 0 && (ret = transfer(m, &reply)) == 0)
    {
        if (parse != NULL)
            ret = parse(&cli, &reply.data);
        else
        {
            bb_clear(&result);
            if (reply.data.size > reply.data.position)
                ret = bb_set(&result, reply.data.data + reply.data.position, reply.data.size - reply.data.position);
        }
    }
    reply_clear(&reply);
    mes_clear(m);
    return ret;
}

/* Forget the previous session and take a client address and credentials. */
EMSCRIPTEN_KEEPALIVE void client_open(int client, int authentication, const char *password, int wrapper)
{
    cl_clear(&cli);
    cl_init(&cli, 1, (uint16_t)client, SERVER_ADDRESS, (DLMS_AUTHENTICATION)authentication, password,
            wrapper ? DLMS_INTERFACE_TYPE_WRAPPER : DLMS_INTERFACE_TYPE_HDLC);
    meter_interface(wrapper);
}

/* SNRM and UA: open the HDLC link. The wrapper has no such step. */
EMSCRIPTEN_KEEPALIVE int client_link(void)
{
    message m;
    mes_init(&m);
    return step(cl_snrmRequest(&cli, &m), &m, cl_parseUAResponse);
}

/* AARQ and AARE: open the association. */
EMSCRIPTEN_KEEPALIVE int client_associate(void)
{
    message m;
    mes_init(&m);
    return step(cl_aarqRequest(&cli, &m), &m, cl_parseAAREResponse);
}

/* RLRQ and RLRE: close the association. */
EMSCRIPTEN_KEEPALIVE int client_release(void)
{
    message m;
    mes_init(&m);
    return step(cl_releaseRequest(&cli, &m), &m, NULL);
}

/* DISC and UA: close the HDLC link. */
EMSCRIPTEN_KEEPALIVE int client_disconnect(void)
{
    message m;
    mes_init(&m);
    return step(cl_disconnectRequest(&cli, &m), &m, NULL);
}

/* What was negotiated: 0 frame size, 1 PDU size, 2 GET, 3 SET, 4 ACTION, 5 block transfer. */
EMSCRIPTEN_KEEPALIVE int client_info(int what)
{
    static const int bits[] = {DLMS_CONFORMANCE_GET, DLMS_CONFORMANCE_SET, DLMS_CONFORMANCE_ACTION,
                               DLMS_CONFORMANCE_BLOCK_TRANSFER_WITH_GET_OR_READ};
    if (what == 0)
        return cli.maxInfoTX;
    if (what == 1)
        return cli.maxPduSize;
    return what < 6 && (cli.negotiatedConformance & bits[what - 2]) != 0;
}

EMSCRIPTEN_KEEPALIVE int client_get(int cls, const unsigned char *ln, int attribute)
{
    message m;
    mes_init(&m);
    return step(cl_readLN(&cli, ln, (DLMS_OBJECT_TYPE)cls, (unsigned char)attribute, NULL, &m), &m, NULL);
}

EMSCRIPTEN_KEEPALIVE int client_set(int cls, const unsigned char *ln, int attribute, unsigned char *axdr, int size)
{
    message m;
    dlmsVARIANT v;
    gxByteBuffer bb;
    int ret;
    mes_init(&m);
    var_init(&v);
    bb_init(&bb);
    /* byteArray = 1: the bytes are already A-XDR and are sent as they are. */
    if ((ret = bb_set(&bb, axdr, size)) == 0 && (ret = var_addOctetString(&v, &bb)) == 0)
        ret = cl_writeLN(&cli, ln, (DLMS_OBJECT_TYPE)cls, (unsigned char)attribute, &v, 1, &m);
    ret = step(ret, &m, NULL);
    var_clear(&v);
    bb_clear(&bb);
    return ret;
}

EMSCRIPTEN_KEEPALIVE int client_action(int cls, const unsigned char *ln, int method)
{
    message m;
    dlmsVARIANT v;
    mes_init(&m);
    var_init(&v);
    var_setInt8(&v, 0);
    return step(cl_methodLN(&cli, ln, (DLMS_OBJECT_TYPE)cls, (unsigned char)method, &v, &m), &m, NULL);
}

EMSCRIPTEN_KEEPALIVE const unsigned char *result_data(void) { return result.data; }
EMSCRIPTEN_KEEPALIVE int result_size(void) { return (int)result.size; }
EMSCRIPTEN_KEEPALIVE const char *error_text(int code) { return hlp_getErrorMessage(code); }
