/* SPDX-License-Identifier: GPL-2.0-only
 *
 * A DLMS/COSEM meter (server) and a client in one WebAssembly module, both
 * running the Gurux DLMS C stack. They only exchange HDLC bytes, and every
 * frame is reported to JavaScript.
 *
 * JavaScript owns the object model: it adds objects, pushes values as A-XDR
 * bytes, and asks the client to read, write or execute.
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
#define SERVER_ADDRESS 1

static dlmsServerSettings srv;
static dlmsSettings cli;
static unsigned char frameBuf[FRAME_SIZE + 32], pduBuf[PDU_SIZE + 64];
static gxByteBuffer result;
static int ready;
static gxAssociationLogicalName *assoc;

typedef struct { gxObject *obj; int writable; } entry;
static entry entries[MAX_OBJECTS];
static int entryCount;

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

/* ---------------------------------------------------------------- Server */

void time_now(gxtime *value, unsigned char meterTime)
{
    (void)meterTime;
    time_initUnix(value, (uint32_t)time(NULL));
}

/* Milliseconds since start, used for the inactivity timeout. */
uint32_t time_elapsed(void) { return (uint32_t)emscripten_get_now(); }

unsigned char svr_isTarget(dlmsSettings *s, uint32_t server, uint32_t client)
{
    if (server != SERVER_ADDRESS || assoc == NULL || client != (uint32_t)assoc->clientSAP)
        return 0;
    s->proposedConformance = assoc->xDLMSContextInfo.conformance;
    return 1;
}

DLMS_SOURCE_DIAGNOSTIC svr_validateAuthentication(
    dlmsServerSettings *s, DLMS_AUTHENTICATION auth, gxByteBuffer *password)
{
    (void)s;
    if (auth == DLMS_AUTHENTICATION_LOW && password->size == assoc->secret.size &&
        memcmp(password->data, assoc->secret.data, password->size) == 0)
        return DLMS_SOURCE_DIAGNOSTIC_NONE;
    return DLMS_SOURCE_DIAGNOSTIC_AUTHENTICATION_FAILURE;
}

DLMS_ATTRIBUTE_ACCESS svr_getAttributeAccess(dlmsSettings *s, gxObject *obj, unsigned char index)
{
    (void)s;
    for (int i = 0; i != entryCount; ++i)
        if (entries[i].obj == obj && index == 2 && entries[i].writable)
            return DLMS_ACCESS_MODE_READ_WRITE;
    return DLMS_ACCESS_MODE_READ;
}

DLMS_METHOD_ACCESS_MODE svr_getMethodAccess(dlmsSettings *s, gxObject *obj, unsigned char index)
{
    (void)s;
    (void)index;
    return obj->objectType == DLMS_OBJECT_TYPE_DISCONNECT_CONTROL ? DLMS_METHOD_ACCESS_MODE_ACCESS
                                                                  : DLMS_METHOD_ACCESS_MODE_NONE;
}

int svr_findObject(dlmsSettings *s, DLMS_OBJECT_TYPE type, int sn, unsigned char *ln, gxValueEventArg *e)
{
    (void)s;
    (void)sn;
    (void)ln;
    if (type == DLMS_OBJECT_TYPE_ASSOCIATION_LOGICAL_NAME)
        e->target = (gxObject *)assoc;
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
void svr_postWrite(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_postAction(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
void svr_getDataType(dlmsSettings *s, gxValueEventCollection *a) { (void)s; (void)a; }
int svr_connected(dlmsServerSettings *s) { (void)s; return 0; }
int svr_invalidConnection(dlmsServerSettings *s) { (void)s; return 0; }
int svr_disconnected(dlmsServerSettings *s) { (void)s; return 0; }

/* ---------------------------------------------------------- Object model */

/* Drop every object and start an empty meter with one password association. */
EMSCRIPTEN_KEEPALIVE int meter_reset(int client, const char *password)
{
    static const unsigned char ln[6] = {0, 0, 40, 0, 1, 255};
    int ret;
    if (ready)
    {
        if (assoc != NULL)
            oa_empty(&assoc->objectList);
        oa_clear(&srv.base.objects, 1);
        svr_clear(&srv);
        cl_clear(&cli);
        bb_clear(&result);
    }
    entryCount = 0;
    assoc = NULL;
    bb_init(&result);
    svr_init(&srv, 1, DLMS_INTERFACE_TYPE_HDLC, FRAME_SIZE, PDU_SIZE, frameBuf, sizeof(frameBuf), pduBuf,
             sizeof(pduBuf));
    cl_init(&cli, 1, (uint16_t)client, SERVER_ADDRESS, DLMS_AUTHENTICATION_LOW, password, DLMS_INTERFACE_TYPE_HDLC);
    ready = 1;
    if ((ret = cosem_createObject(DLMS_OBJECT_TYPE_ASSOCIATION_LOGICAL_NAME, (gxObject **)&assoc)) != 0)
        return ret;
    memcpy(assoc->base.logicalName, ln, 6);
    assoc->authenticationMechanismName.mechanismId = DLMS_AUTHENTICATION_LOW;
    assoc->clientSAP = (signed char)client;
    assoc->xDLMSContextInfo.maxSendPduSize = assoc->xDLMSContextInfo.maxReceivePduSize = PDU_SIZE;
    assoc->xDLMSContextInfo.conformance =
        DLMS_CONFORMANCE_GET | DLMS_CONFORMANCE_SET | DLMS_CONFORMANCE_ACTION |
        DLMS_CONFORMANCE_BLOCK_TRANSFER_WITH_GET_OR_READ;
    if ((ret = bb_addString(&assoc->secret, password)) != 0)
        return ret;
    return oa_push(&srv.base.objects, (gxObject *)assoc);
}

EMSCRIPTEN_KEEPALIVE int meter_add(int cls, const unsigned char *ln, int scaler, int unit, int writable)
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
    entries[entryCount].obj = o;
    entries[entryCount++].writable = writable;
    return oa_push(&srv.base.objects, o);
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
    d->controlMode = DLMS_CONTROL_MODE_MODE_1;
    return 0;
}

/* 1 closed, 0 open, -1 when the model has no such relay. */
EMSCRIPTEN_KEEPALIVE int meter_relay(const unsigned char *ln)
{
    gxDisconnectControl *d = (gxDisconnectControl *)find(DLMS_OBJECT_TYPE_DISCONNECT_CONTROL, ln);
    return d == NULL ? -1 : d->outputState;
}

EMSCRIPTEN_KEEPALIVE int meter_start(void) { return svr_initialize(&srv); }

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
            if ((ret = svr_handleRequest2(&srv, tx->data, tx->size, &rx)) != 0)
                break;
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

EMSCRIPTEN_KEEPALIVE int client_connect(void)
{
    message m;
    int ret;
    mes_init(&m);
    if ((ret = step(cl_snrmRequest(&cli, &m), &m, cl_parseUAResponse)) != 0)
        return ret;
    return step(cl_aarqRequest(&cli, &m), &m, cl_parseAAREResponse);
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
