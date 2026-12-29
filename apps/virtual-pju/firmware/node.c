#include "node.h"
#include <string.h>

static uint16_t u16(float v) { return v <= 0 ? 0 : v >= 65535 ? 65535 : (uint16_t)(v + 0.5f); }

/* Report, big endian: flags (bit 0 contactor, then the alarms), parent, signal, lux, V x10, mA, W x10, Wh, lamp minutes,
 * path cost, state, last command */
static void report(node_t *n)
{
    uint8_t p[NODE_REPORT];
    int rssi = 0;
    for (int i = 0; i < MESH_NEIGHBOURS; i++)
        if (n->mesh.neighbours[i].used && n->mesh.neighbours[i].id == n->mesh.parent) rssi = n->mesh.neighbours[i].rssi / 8;
    p[0] = (uint8_t)(n->contactor | n->diagnose.alarms << 1);
    put16(p + 1, n->mesh.parent);
    p[3] = (uint8_t)(int8_t)rssi;
    put16(p + 4, u16(n->light.lux));
    put16(p + 6, u16(n->in.volt * 10));
    put16(p + 8, u16(n->in.amp * 1000));
    put16(p + 10, u16(n->in.watt * 10));
    put32(p + 12, (uint32_t)(n->store.energy_uwh / 1000000));
    put32(p + 16, (uint32_t)(n->store.burn_ms / 60000));
    put16(p + 20, n->mesh.cost);
    p[REPORT_STATE] = (uint8_t)(n->mode | (n->saving ? STATE_SAVING : 0) | (n->mesh.clock_valid ? STATE_CLOCK : 0) | (n->commanded ? STATE_COMMANDED : 0));
    p[REPORT_COMMAND] = n->command;
    n->told_parent = n->mesh.parent;
    if (mesh_report(&n->mesh, p, sizeof p)) n->report_due = false;
}

/* Counts the neighbours with a healthy light sensor, and how many of them see darkness. */
static void ask_neighbours(const mesh_t *m, observation_t *o)
{
    for (int i = 0; i < MESH_NEIGHBOURS; i++) {
        const neighbour_t *b = &m->neighbours[i];
        if (!b->used || b->id == MESH_GATEWAY || !(b->flags & NODE_SENSOR_OK)) continue;
        o->votes++;
        if (b->flags & NODE_SAYS_DARK) o->votes_dark++;
    }
}

void node_init(node_t *n, uint16_t id, uint32_t now, const store_t *saved)
{
    memset(n, 0, sizeof *n);
    n->store = *saved;
    mesh_init(&n->mesh, id, now);
    n->report_at = now + 5000 + hal_random() % 20000;
    n->save_at = now + NODE_SAVE_MS;
}

void node_command(mesh_t *m, const uint8_t *data, uint8_t size)
{
    node_t *n = (node_t *)m;
    if (size != COMMAND_SIZE || data[1] > MODE_KEEP) return;
    n->commanded_now = true;   /* always answer, the earlier answer may have been lost */
    if (n->commanded && (int8_t)(data[0] - n->command) <= 0) return;   /* repeated or overtaken */
    n->commanded = true;
    n->command = data[0];
    if (data[1] != MODE_KEEP) {
        n->mode = data[1];
        n->mode_ms = get16(data + 2) * 60000u;
    }
    uint16_t from = get16(data + 4), to = get16(data + 6);
    if (from != n->store.save_from || to != n->store.save_to) {
        n->store.save_from = from;
        n->store.save_to = to;
        hal_save(n->mesh.id, &n->store);
    }
}

/* The window may pass midnight. */
static bool in_window(uint32_t minute, uint16_t from, uint16_t to)
{
    return from <= to ? minute >= from && minute < to : minute >= from || minute < to;
}

static bool lamp_needed(node_t *n, uint32_t now, uint32_t dt_ms, const observation_t *seen, bool sensor_ok)
{
    uint32_t minute = mesh_clock(&n->mesh, now) / 60000;
    bool clock = n->mesh.clock_valid, on = seen->dark;
    /* With a broken sensor, do what most neighbours do. Alone, go by the clock. */
    if (!sensor_ok && seen->votes) on = seen->votes_dark * 2 == seen->votes ? n->contactor : seen->votes_dark * 2 > seen->votes;
    else if (!sensor_ok && clock) on = in_window(minute, 18 * 60, 6 * 60);

    n->saving = clock && in_window(minute, n->store.save_from, n->store.save_to);
    if (n->saving) on = false;

    if (n->mode != MODE_AUTO) {
        if (n->mode_ms > dt_ms) { n->mode_ms -= dt_ms; on = n->mode == MODE_ON; }
        else { n->mode = MODE_AUTO; n->report_due = true; }
    }
    return on;
}

bool node_tick(node_t *n, uint32_t now, uint32_t dt_ms, const inputs_t *in)
{
    if (n->mesh.id != MESH_GATEWAY) {
        n->in = *in;
        n->energy_rest += (double)in->watt * dt_ms / 3.6;   /* W x ms to micro Wh */
        uint64_t whole = (uint64_t)n->energy_rest;
        n->store.energy_uwh += whole;
        n->energy_rest -= (double)whole;
        if (in->watt > LAMP_MIN_WATT) n->store.burn_ms += dt_ms;

        observation_t seen = { .contactor = n->contactor, .watt = in->watt, .burn_ms = n->store.burn_ms };
        seen.dark = light_update(&n->light, in->lux, dt_ms);
        ask_neighbours(&n->mesh, &seen);
        uint8_t before = n->diagnose.alarms, alarms = diagnose_update(&n->diagnose, &seen, dt_ms);
        bool sensor_ok = !(alarms & ALARM_SENSOR);
        n->mesh.flags = (uint8_t)((seen.dark ? NODE_SAYS_DARK : 0) | (sensor_ok ? NODE_SENSOR_OK : 0));

        bool on = lamp_needed(n, now, dt_ms, &seen, sensor_ok);
        if (on != n->contactor || alarms != before) {
            n->contactor = on;
            n->report_at = now + 1000 + hal_random() % 4000;   /* let the measurement settle */
        }
        if (n->commanded_now) { n->commanded_now = false; n->report_due = true; }
        /* The gateway needs the new parent to reach us. */
        uint16_t parent = n->mesh.parent;
        if (parent != MESH_NONE && parent != n->told_parent && (int32_t)(n->report_at - now) > 5000) n->report_at = now + 1000 + hal_random() % 4000;
        if ((int32_t)(now - n->report_at) >= 0) {
            n->report_at = now + NODE_REPORT_MS - 5000 + hal_random() % 10000;
            n->report_due = true;
        }
        if (n->report_due && n->mesh.parent != MESH_NONE) report(n);
        if ((int32_t)(now - n->save_at) >= 0) { n->save_at = now + NODE_SAVE_MS; hal_save(n->mesh.id, &n->store); }
    }
    mesh_tick(&n->mesh, now);
    return n->contactor;
}
