/* The world around the firmware: sky, lamps, mains and radio. Every pole runs its own node_t.
 * The radio model has distance, fixed obstacles and random loss. It does not model collisions. */
#include "gateway.h"
#include <emscripten.h>
#include <math.h>
#include <string.h>

#define NODES 25           /* gateway + 24 poles */
#define STEP  100u         /* ms */
#define AIR   128          /* frames in the air per step */
#define VIEW  28

/* metres */
static const short place[NODES][2] = {
    { 262, 200 },
    { 40, 100 }, { 110, 100 }, { 180, 100 }, { 250, 100 }, { 320, 100 }, { 390, 100 }, { 460, 100 }, { 530, 100 }, { 600, 100 },
    { 180, 167 }, { 180, 233 }, { 320, 167 }, { 320, 233 }, { 460, 167 }, { 460, 233 },
    { 40, 300 }, { 110, 300 }, { 180, 300 }, { 250, 300 }, { 320, 300 }, { 390, 300 }, { 460, 300 }, { 530, 300 }, { 600, 300 }
};

/* SENSOR_BRIGHT is only used by the tests. */
enum { OK, LAMP_DEAD, LAMP_HALF, CONTACTOR_STUCK, SENSOR_COVERED, SENSOR_BRIGHT };

typedef struct { uint8_t data[FRAME_MAX], size; uint16_t src; } air_t;
typedef struct { bool valid; uint8_t hops; uint32_t at; uint8_t data[NODE_REPORT]; } seen_t;

static node_t node[NODES];
static gateway_t gateway;
static uint32_t local[NODES];   /* every node counts time with its own crystal */
static float ppm[NODES], drift[NODES];
static store_t flash[NODES];
static bool powered[NODES];
static uint8_t fault[NODES];
static float shade[NODES], rated[NODES], watt[NODES], loss[NODES][NODES];
static seen_t server[NODES];
static air_t air[2][AIR];
static int in_air[2], side;
static uint32_t now, rng;
static double hour;
static int32_t view[VIEW];

EM_JS(void, js_frame, (int src, int dst, int type, const uint8_t *data, int size), {
    if (Module.onFrame) Module.onFrame(src, dst, type, HEAPU8.slice(data, data + size));
});

uint32_t hal_random(void) { rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5; return rng; }
static float chance(void) { return (float)(hal_random() >> 8) / 16777216.0f; }
void hal_save(uint16_t id, const store_t *s) { flash[id] = *s; }

void hal_send(uint16_t id, const uint8_t *data, uint8_t size)
{
    if (!size || in_air[side] == AIR) return;
    air_t *a = &air[side][in_air[side]++];
    memcpy(a->data, data, size);
    a->size = size;
    a->src = id;
    js_frame(id, get16(data + 1), data[0] & 15, a->data, size);
}

void hal_deliver(uint16_t origin, uint8_t hops, const uint8_t *data, uint8_t size)
{
    if (origin >= NODES || size != NODE_REPORT) return;
    server[origin].valid = true;
    server[origin].hops = hops;
    server[origin].at = now;
    memcpy(server[origin].data, data, size);
    gateway_report(&gateway, local[0], origin, data);
}

/* Lux on open ground near the equator: sunrise at 6, sunset at 18. */
static float sky(void)
{
    double up = 80 * sin((hour - 6) / 12 * M_PI);
    double lux = up > 0 ? 400 + 90000 * pow(sin(up * M_PI / 180), 1.2) : 400 * pow(10, up / 2.9);
    return (float)(lux < 0.2 ? 0.2 : lux);
}

static void boot(int i) { node_init(&node[i], (uint16_t)i, local[i], &flash[i]); watt[i] = 0; }

EMSCRIPTEN_KEEPALIVE void sim_init(uint32_t seed, double start_hour)
{
    rng = seed ? seed : 1;
    now = 0;
    hour = start_hour;
    in_air[0] = in_air[1] = 0;
    memset(server, 0, sizeof server);
    memset(flash, 0, sizeof flash);
    memset(local, 0, sizeof local);
    memset(drift, 0, sizeof drift);
    gateway_init(&gateway);
    for (int i = 0; i < NODES; i++) {
        ppm[i] = 80 * (chance() - 0.5f);
        shade[i] = 0.35f + 0.65f * chance();
        rated[i] = 87 + 6 * chance();
        flash[i].burn_ms = (uint64_t)(2000 + 7000 * chance()) * 3600000u;
        if (i == 21) flash[i].burn_ms = LAMP_LIFE_H * 3600000ull - 1800000;   /* gets old tonight */
        flash[i].energy_uwh = (uint64_t)((double)flash[i].burn_ms / 3600000 * rated[i] * 1e6);
        for (int j = 0; j < i; j++) {
            float d = hypotf((float)(place[i][0] - place[j][0]), (float)(place[i][1] - place[j][1]));
            loss[i][j] = loss[j][i] = 22 + 35 * log10f(d) + 6 * (chance() - 0.5f);
        }
    }
    for (int i = 0; i < NODES; i++) { powered[i] = true; fault[i] = OK; boot(i); }
}

static void radio(void)
{
    air_t *list = air[side];
    int count = in_air[side];
    side ^= 1;
    in_air[side] = 0;
    for (int k = 0; k < count; k++)
        for (int i = 0; i < NODES; i++) {
            if (i == list[k].src || !powered[i]) continue;
            float rssi = -loss[i][list[k].src] + 3 * (chance() - 0.5f);
            if (rssi < -110 || chance() > 0.995f / (1 + expf((-97 - rssi) * 0.9f))) continue;
            mesh_receive(&node[i].mesh, local[i], list[k].data, list[k].size, (int8_t)rssi);
        }
}

EMSCRIPTEN_KEEPALIVE void sim_run(uint32_t ms)
{
    for (; ms >= STEP; ms -= STEP) {
        now += STEP;
        hour += STEP / 3600000.0;
        if (hour >= 24) hour -= 24;
        float lux = sky();
        mesh_set_clock(&node[0].mesh, local[0], (uint32_t)(hour * 3600000.0));
        radio();
        gateway_tick(&gateway, &node[0].mesh, local[0]);
        for (int i = 0; i < NODES; i++) {
            drift[i] += STEP * ppm[i] / 1e6f;
            uint32_t dt = STEP;
            if (drift[i] >= 1) { dt++; drift[i]--; }
            if (drift[i] <= -1) { dt--; drift[i]++; }
            local[i] += dt;
            if (!powered[i]) continue;
            float volt = 230 + 1.5f * (chance() - 0.5f);
            /* the lamp warms up to its rated power, and a little of its light reaches the sensor */
            float target = node[i].contactor || fault[i] == CONTACTOR_STUCK ? rated[i] : 0;
            if (fault[i] == LAMP_DEAD) target = 0;
            if (fault[i] == LAMP_HALF) target *= 0.5f;
            watt[i] = target ? watt[i] + (target - watt[i]) * 0.1f : 0;
            float w = target ? watt[i] * (1 + 0.01f * (chance() - 0.5f)) : 0;
            float seen = lux * shade[i] * (1 + 0.06f * (chance() - 0.5f)) + watt[i] * 0.08f;
            if (fault[i] == SENSOR_COVERED) seen *= 0.0001f;
            if (fault[i] == SENSOR_BRIGHT) seen = 5000;
            inputs_t in = { seen, volt, w / volt / 0.95f, w };
            node_tick(&node[i], local[i], dt, &in);
        }
    }
}

EMSCRIPTEN_KEEPALIVE void sim_hour(double h) { hour = h; }
EMSCRIPTEN_KEEPALIVE double sim_clock(void) { return hour; }
EMSCRIPTEN_KEEPALIVE double sim_lux(void) { return sky(); }
EMSCRIPTEN_KEEPALIVE uint32_t sim_now(void) { return now; }
EMSCRIPTEN_KEEPALIVE int sim_nodes(void) { return NODES; }
EMSCRIPTEN_KEEPALIVE int sim_x(int i) { return place[i][0]; }
EMSCRIPTEN_KEEPALIVE int sim_y(int i) { return place[i][1]; }

EMSCRIPTEN_KEEPALIVE void sim_power(int i, int on)
{
    if (i <= 0 || i >= NODES || powered[i] == !!on) return;
    powered[i] = on;
    watt[i] = 0;
    if (on) boot(i);
}

EMSCRIPTEN_KEEPALIVE void sim_fault(int i, int kind) { if (i > 0 && i < NODES) fault[i] = (uint8_t)kind; }

/* A crew fixes the pole and restarts the node. A new lamp starts at zero hours. */
EMSCRIPTEN_KEEPALIVE void sim_repair(int i)
{
    if (i <= 0 || i >= NODES) return;
    if (powered[i]) flash[i] = node[i].store;
    if (fault[i] == LAMP_DEAD || fault[i] == LAMP_HALF || flash[i].burn_ms >= LAMP_LIFE_H * 3600000ull) flash[i].burn_ms = 0;
    fault[i] = OK;
    powered[i] = true;
    boot(i);
}

EMSCRIPTEN_KEEPALIVE void sim_mode(int i, int mode, int minutes) { gateway_mode(&gateway, local[0], (uint16_t)i, (uint8_t)mode, (uint16_t)minutes); }
EMSCRIPTEN_KEEPALIVE void sim_saving(int i, int from, int to) { gateway_saving(&gateway, local[0], (uint16_t)i, (uint16_t)from, (uint16_t)to); }

/* How far the clock of a node is off, in ms */
static int32_t clock_error(int i)
{
    int32_t e = (int32_t)mesh_clock(&node[i].mesh, local[i]) - (int32_t)(hour * 3600000.0), day = MESH_DAY_MS;
    return e > day / 2 ? e - day : e < -day / 2 ? e + day : e;
}

/* 0..6, 20, 21 and 26 are the state of the pole itself. The rest is what the gateway last heard. */
EMSCRIPTEN_KEEPALIVE const int32_t *sim_view(int i)
{
    const node_t *n = &node[i];
    const seen_t *s = &server[i];
    const uint8_t *d = s->data;
    const mesh_t *m = &n->mesh;
    int32_t v[VIEW] = {
        powered[i], powered[i] && watt[i] > LAMP_MIN_WATT, powered[i] && m->parent != MESH_NONE ? m->parent : -1,
        m->cost, m->hops, m->queued, m->best_round,
        s->valid, (int32_t)(now - s->at), s->hops, d[0], get16(d + 1), (int8_t)d[3], get16(d + 4), get16(d + 6),
        get16(d + 8), get16(d + 10), (int32_t)get32(d + 12), (int32_t)get32(d + 16), get16(d + 20),
        fault[i], (int32_t)watt[i],
        gateway.remote[i].state, gateway.remote[i].tries, d[REPORT_STATE], gateway.remote[i].mode,
        node[i].mesh.clock_valid ? clock_error(i) : INT32_MAX
    };
    memcpy(view, v, sizeof view);
    return view;
}

/* Signal in dBm of a neighbour that node i knows, or 0. */
EMSCRIPTEN_KEEPALIVE int sim_signal(int i, int other)
{
    for (int k = 0; k < MESH_NEIGHBOURS; k++) {
        const neighbour_t *n = &node[i].mesh.neighbours[k];
        if (powered[i] && n->used && n->id == other) return n->rssi / 8;
    }
    return 0;
}
