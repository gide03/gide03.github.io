#include "gateway.h"
#include <string.h>

void gateway_init(gateway_t *g)
{
    memset(g, 0, sizeof *g);
    for (int i = 0; i < GATEWAY_NODES; i++) {
        g->remote[i].mode = MODE_KEEP;
        g->remote[i].seq = (uint8_t)hal_random();
    }
}

static void start(remote_t *r, uint32_t now)
{
    r->seq++;
    r->tries = 0;
    r->state = COMMAND_WAITING;
    r->next_try = now;
}

void gateway_mode(gateway_t *g, uint32_t now, uint16_t id, uint8_t mode, uint16_t minutes)
{
    if (id >= GATEWAY_NODES) return;
    g->remote[id].mode = mode;
    g->remote[id].minutes = minutes;
    start(&g->remote[id], now);
}

void gateway_saving(gateway_t *g, uint32_t now, uint16_t id, uint16_t from, uint16_t to)
{
    if (id >= GATEWAY_NODES) return;
    remote_t *r = &g->remote[id];
    if (r->state != COMMAND_WAITING) r->mode = MODE_KEEP;   /* do not repeat an old lamp command */
    r->save_from = from;
    r->save_to = to;
    start(r, now);
}

void gateway_report(gateway_t *g, uint32_t now, uint16_t origin, const uint8_t *report)
{
    if (origin >= GATEWAY_NODES) return;
    remote_t *r = &g->remote[origin];
    r->parent = get16(report + REPORT_PARENT);
    r->known = true;
    if (r->state == COMMAND_WAITING && report[REPORT_STATE] & STATE_COMMANDED && report[REPORT_COMMAND] == r->seq)
        r->state = COMMAND_CONFIRMED;
    else if (r->state == COMMAND_FAILED) {
        /* The node is back. Settings still matter, but a late lamp command would only surprise people. */
        r->mode = MODE_KEEP;
        start(r, now);
    }
}

/* Fills the path from the first hop to the target. Returns the number of hops, 0 when unknown. */
static uint8_t route(const gateway_t *g, uint16_t id, uint16_t *path)
{
    uint8_t n = 0;
    for (uint16_t i = id; i != MESH_GATEWAY; i = g->remote[i].parent) {
        if (i >= GATEWAY_NODES || !g->remote[i].known || n == MESH_MAX_HOPS) return 0;
        path[n++] = i;
    }
    for (uint8_t a = 0, b = (uint8_t)(n - 1); a < b; a++, b--) { uint16_t t = path[a]; path[a] = path[b]; path[b] = t; }
    return n;
}

void gateway_tick(gateway_t *g, mesh_t *m, uint32_t now)
{
    for (uint16_t id = 1; id < GATEWAY_NODES; id++) {
        remote_t *r = &g->remote[id];
        if (r->state != COMMAND_WAITING || (int32_t)(now - r->next_try) < 0) continue;
        if (r->tries == GATEWAY_TRIES) { r->state = COMMAND_FAILED; continue; }
        uint16_t path[MESH_MAX_HOPS];
        uint8_t hops = route(g, id, path), p[COMMAND_SIZE] = { r->seq, r->mode };
        put16(p + 2, r->minutes);
        put16(p + 4, r->save_from);
        put16(p + 6, r->save_to);
        if (hops && !mesh_command(m, path, hops, p, sizeof p)) return;   /* queue full: next time */
        r->tries++;
        r->next_try = now + GATEWAY_RETRY_MS;
    }
}
