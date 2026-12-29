#include "mesh.h"
#include <string.h>

/* Command payload: target (2), number (1), index of the receiver in the path (1), hops (1), path, data */
#define COMMAND_HEADER 5
#define SEEN_COMMAND  0x8000   /* keeps commands and reports apart in seen[] */
/* Report payload: origin (2), origin sequence (1), hops so far (1), data */
#define REPORT_HEADER 4
/* Beacon payload: round (2), path cost (2), hops (1), parent (2), application flags (1),
 * time of day in ms, FFFFFFFF when unknown (4) */
#define BEACON_SIZE   12
_Static_assert(COMMAND_HEADER + 2 * MESH_MAX_HOPS + MESH_COMMAND <= MESH_PACKET && REPORT_HEADER + MESH_DATA <= MESH_PACKET, "queue entry too small");
#define SWITCH_GAIN   12   /* a new parent must be this much cheaper */

static bool after(uint32_t now, uint32_t t) { return (int32_t)(now - t) >= 0; }

static uint16_t link_from_rssi(int16_t rssi8)
{
    int dbm = rssi8 / 8;
    if (dbm >= -88) return 16;
    return (uint16_t)(16 + (-88 - dbm) * 5);
}

static neighbour_t *find(mesh_t *m, uint16_t id)
{
    for (int i = 0; i < MESH_NEIGHBOURS; i++)
        if (m->neighbours[i].used && m->neighbours[i].id == id) return &m->neighbours[i];
    return NULL;
}

static void beacon_soon(mesh_t *m, uint32_t now)
{
    if (m->beacon_due) return;
    m->beacon_due = true;
    m->beacon_at = now + 100 + hal_random() % 1200;
}

static bool usable(const mesh_t *m, const neighbour_t *n)
{
    if (!n->used || n->cost == MESH_NO_ROUTE || n->parent == m->id) return false;
    if (!m->best_valid) return true;
    int16_t newer = (int16_t)(n->round - m->best_round);
    return newer > 0 || (newer == 0 && n->cost < m->best_cost);
}

static void choose_parent(mesh_t *m, uint32_t now)
{
    if (m->id == MESH_GATEWAY) return;
    neighbour_t *best = NULL, *cur = NULL;
    uint32_t best_cost = 0, cur_cost = 0;
    for (int i = 0; i < MESH_NEIGHBOURS; i++) {
        neighbour_t *n = &m->neighbours[i];
        if (n->used && now - n->heard > MESH_EXPIRE_MS) n->used = false;
        if (!usable(m, n)) continue;
        uint32_t cost = (uint32_t)n->cost + n->link;
        if (n->id == m->parent) { cur = n; cur_cost = cost; }
        if (!best || cost < best_cost) { best = n; best_cost = cost; }
    }
    if (cur && best_cost + SWITCH_GAIN > cur_cost) { best = cur; best_cost = cur_cost; }

    uint16_t old = m->parent;
    if (best) {
        if (m->parent != best->id || m->round != best->round) beacon_soon(m, now);
        m->parent = best->id;
        m->round = best->round;
        m->cost = (uint16_t)(best_cost < MESH_NO_ROUTE ? best_cost : MESH_NO_ROUTE - 1);
        m->hops = (uint8_t)(best->hops + 1);
    } else {
        m->parent = MESH_NONE;
        m->cost = MESH_NO_ROUTE;
        m->hops = 0;
        if (old != MESH_NONE) { m->lost_at = now; beacon_soon(m, now); }   /* tell the children */
        /* After a long outage nobody can still hold an old route of ours. */
        if (now - m->lost_at > 2 * MESH_EXPIRE_MS) m->best_valid = false;
    }
    if (m->parent != old && !(m->queued && m->queue[0].type == FRAME_COMMAND)) { m->tries = 0; m->next_try = now; }
}

void mesh_set_clock(mesh_t *m, uint32_t now, uint32_t day_ms)
{
    m->clock_offset = (day_ms % MESH_DAY_MS + MESH_DAY_MS - now % MESH_DAY_MS) % MESH_DAY_MS;
    m->clock_valid = true;
}

uint32_t mesh_clock(const mesh_t *m, uint32_t now) { return (now % MESH_DAY_MS + m->clock_offset) % MESH_DAY_MS; }

static void send_beacon(mesh_t *m, uint32_t now)
{
    uint8_t p[BEACON_SIZE], out[FRAME_MAX];
    put16(p, m->round);
    put16(p + 2, m->cost);
    p[4] = m->hops;
    put16(p + 5, m->parent);
    p[7] = m->flags;
    put32(p + 8, m->clock_valid ? mesh_clock(m, now) : 0xFFFFFFFF);
    hal_send(m->id, out, frame_build(out, FRAME_BEACON, FRAME_BROADCAST, m->id, ++m->seq, p, sizeof p));
    if (m->cost == MESH_NO_ROUTE) return;
    if (!m->best_valid || (int16_t)(m->round - m->best_round) > 0) {
        m->best_valid = true;
        m->best_round = m->round;
        m->best_cost = m->cost;
    } else if (m->round == m->best_round && m->cost < m->best_cost) m->best_cost = m->cost;
}

void mesh_init(mesh_t *m, uint16_t id, uint32_t now)
{
    memset(m, 0, sizeof *m);
    m->id = id;
    m->parent = MESH_NONE;
    m->cost = id == MESH_GATEWAY ? 0 : MESH_NO_ROUTE;
    m->seq = (uint8_t)hal_random();
    m->report_seq = (uint8_t)hal_random();   /* a restart must not look like repeated reports */
    m->lost_at = now;
    m->beacon_at = now + 500;
    m->beacon_due = id == MESH_GATEWAY;
}

static bool enqueue(mesh_t *m, uint8_t type, uint16_t dst, const uint8_t *data, uint8_t size)
{
    if (m->queued == MESH_QUEUE || size > sizeof m->queue[0].data) return false;
    memcpy(m->queue[m->queued].data, data, size);
    m->queue[m->queued].type = type;
    m->queue[m->queued].dst = dst;
    m->queue[m->queued++].size = size;
    return true;
}

static void dequeue(mesh_t *m)
{
    m->queued--;
    memmove(m->queue, m->queue + 1, m->queued * sizeof m->queue[0]);
    m->tries = 0;
}

bool mesh_command(mesh_t *m, const uint16_t *path, uint8_t hops, const uint8_t *data, uint8_t size)
{
    uint8_t p[COMMAND_HEADER + 2 * MESH_MAX_HOPS + MESH_COMMAND];
    if (!hops || hops > MESH_MAX_HOPS || size > MESH_COMMAND) return false;
    put16(p, path[hops - 1]);
    p[2] = m->report_seq;
    p[3] = 0;
    p[4] = hops;
    for (uint8_t i = 0; i < hops; i++) put16(p + COMMAND_HEADER + 2 * i, path[i]);
    memcpy(p + COMMAND_HEADER + 2 * hops, data, size);
    if (!enqueue(m, FRAME_COMMAND, path[0], p, (uint8_t)(COMMAND_HEADER + 2 * hops + size))) return false;
    m->report_seq++;
    return true;
}

bool mesh_report(mesh_t *m, const uint8_t *data, uint8_t size)
{
    uint8_t p[REPORT_HEADER + MESH_DATA];
    if (size > MESH_DATA) return false;
    put16(p, m->id);
    p[2] = m->report_seq;
    p[3] = 0;
    memcpy(p + REPORT_HEADER, data, size);
    if (!enqueue(m, FRAME_REPORT, MESH_NONE, p, (uint8_t)(size + REPORT_HEADER))) return false;
    m->report_seq++;
    return true;
}

static void on_beacon(mesh_t *m, uint32_t now, const frame_t *f, int8_t rssi)
{
    if (f->size != BEACON_SIZE) return;
    neighbour_t *n = find(m, f->src);
    if (!n) {   /* take a free place, or the one with the weakest signal */
        n = &m->neighbours[0];
        for (int i = 0; i < MESH_NEIGHBOURS; i++) {
            neighbour_t *c = &m->neighbours[i];
            if (!c->used) { n = c; break; }
            if (c->id != m->parent && (n->id == m->parent || c->rssi < n->rssi)) n = c;
        }
        if (n->used && n->rssi >= rssi * 8) return;
        n->used = true;
        n->id = f->src;
        n->rssi = (int16_t)(rssi * 8);
        n->link = link_from_rssi(n->rssi);
    }
    n->rssi = (int16_t)((n->rssi * 7 + rssi * 8) / 8);
    /* What we measured fades towards the estimate, so a bad link gets another chance. */
    n->link = (uint16_t)((n->link * 15 + link_from_rssi(n->rssi) + 8) / 16);
    n->round = get16(f->payload);
    n->cost = get16(f->payload + 2);
    n->hops = f->payload[4];
    n->parent = get16(f->payload + 5);
    n->flags = f->payload[7];
    n->heard = now;
    uint32_t clock = get32(f->payload + 8);
    if (m->id != MESH_GATEWAY && clock < MESH_DAY_MS && (!m->clock_valid || (int16_t)(n->round - m->clock_round) > 0)) {
        mesh_set_clock(m, now, clock);
        m->clock_round = n->round;
    }
    choose_parent(m, now);
}

/* True when this was handled before: our ACK was lost and the sender tried again. */
static bool seen_before(const mesh_t *m, uint16_t origin, uint8_t seq)
{
    for (int i = 0; i < MESH_SEEN; i++)
        if (m->seen[i].used && m->seen[i].origin == origin && m->seen[i].seq == seq) return true;
    return false;
}

static void remember(mesh_t *m, uint16_t origin, uint8_t seq)
{
    m->seen[m->seen_next].used = true;
    m->seen[m->seen_next].origin = origin;
    m->seen[m->seen_next].seq = seq;
    m->seen_next = (uint8_t)((m->seen_next + 1) % MESH_SEEN);
}

static void acknowledge(const mesh_t *m, const frame_t *f)
{
    uint8_t out[FRAME_MAX];
    hal_send(m->id, out, frame_build(out, FRAME_ACK, f->src, m->id, f->seq, NULL, 0));
}

static void on_report(mesh_t *m, const frame_t *f)
{
    if (f->size < REPORT_HEADER || f->size > REPORT_HEADER + MESH_DATA) return;
    uint16_t origin = get16(f->payload);
    uint8_t seq = f->payload[2], hops = f->payload[3];
    bool drop = origin == m->id || hops >= MESH_MAX_HOPS || seen_before(m, origin, seq);
    if (!drop) {
        if (m->id == MESH_GATEWAY)
            hal_deliver(origin, (uint8_t)(hops + 1), f->payload + REPORT_HEADER, (uint8_t)(f->size - REPORT_HEADER));
        else {
            uint8_t p[REPORT_HEADER + MESH_DATA];
            memcpy(p, f->payload, f->size);
            p[3]++;
            if (!enqueue(m, FRAME_REPORT, MESH_NONE, p, f->size)) return;   /* full: no ACK, the sender keeps it */
        }
        remember(m, origin, seq);
    }
    acknowledge(m, f);
}

static void on_command(mesh_t *m, const frame_t *f)
{
    const uint8_t *p = f->payload;
    if (f->size < COMMAND_HEADER) return;
    uint8_t index = p[3], hops = p[4], head = (uint8_t)(COMMAND_HEADER + 2 * hops);
    if (!hops || hops > MESH_MAX_HOPS || index >= hops || f->size < head || f->size > head + MESH_COMMAND) return;
    if (get16(p + COMMAND_HEADER + 2 * index) != m->id) return;
    uint16_t key = get16(p) | SEEN_COMMAND;
    if (!seen_before(m, key, p[2])) {
        if (index == hops - 1) node_command(m, p + head, (uint8_t)(f->size - head));
        else {
            uint8_t next[COMMAND_HEADER + 2 * MESH_MAX_HOPS + MESH_COMMAND];
            memcpy(next, p, f->size);
            next[3]++;
            if (!enqueue(m, FRAME_COMMAND, get16(p + COMMAND_HEADER + 2 * index + 2), next, f->size)) return;
        }
        remember(m, key, p[2]);
    }
    acknowledge(m, f);
}

/* Who gets the first packet in the queue. */
static uint16_t receiver(const mesh_t *m) { return m->queue[0].dst == MESH_NONE ? m->parent : m->queue[0].dst; }

static void on_ack(mesh_t *m, uint32_t now, const frame_t *f)
{
    if (!m->queued || !m->tries || f->src != receiver(m) || f->seq != m->sent_seq) return;
    neighbour_t *n = find(m, f->src);
    if (n) n->link = (uint16_t)((n->link * 7 + m->tries * 16 + 4) / 8);
    dequeue(m);
    m->next_try = now + 100;
}

void mesh_receive(mesh_t *m, uint32_t now, const uint8_t *data, uint8_t size, int8_t rssi)
{
    frame_t f;
    if (!frame_parse(&f, data, size) || f.src == m->id) return;
    if (f.type == FRAME_BEACON) on_beacon(m, now, &f, rssi);
    else if (f.dst != m->id) return;
    else if (f.type == FRAME_REPORT) on_report(m, &f);
    else if (f.type == FRAME_COMMAND) on_command(m, &f);
    else if (f.type == FRAME_ACK) on_ack(m, now, &f);
}

static void send_queue(mesh_t *m, uint32_t now)
{
    if (!m->queued || receiver(m) == MESH_NONE || !after(now, m->next_try)) return;
    bool down = m->queue[0].type == FRAME_COMMAND;
    if (m->tries == MESH_TRIES && down) { dequeue(m); return; }   /* the gateway tries again, maybe by another route */
    if (m->tries == MESH_TRIES) {   /* the parent does not answer: look for another one */
        neighbour_t *n = find(m, m->parent);
        m->tries = 0;
        if (n) { n->cost = MESH_NO_ROUTE; n->link = (uint16_t)(n->link < 200 ? n->link + 48 : 248); }
        choose_parent(m, now);
        return;
    }
    if (!m->tries) m->sent_seq = ++m->seq;
    m->tries++;
    m->next_try = now + 400 + hal_random() % 400;
    uint8_t out[FRAME_MAX];
    hal_send(m->id, out, frame_build(out, m->queue[0].type, receiver(m), m->id, m->sent_seq, m->queue[0].data, m->queue[0].size));
}

void mesh_tick(mesh_t *m, uint32_t now)
{
    if (m->id == MESH_GATEWAY) {
        if (after(now, m->beacon_at)) {
            m->round++;
            m->beacon_at = now + MESH_BEACON_MS;
            send_beacon(m, now);
        } else send_queue(m, now);
        return;
    }
    choose_parent(m, now);
    if (m->beacon_due && after(now, m->beacon_at)) { m->beacon_due = false; send_beacon(m, now); return; }
    send_queue(m, now);
}
