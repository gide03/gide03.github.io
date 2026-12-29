/* One street light node: light sensor, contactor, metering, lamp hours, fault checks and reports. */
#ifndef NODE_H
#define NODE_H
#include "diagnose.h"
#include "light.h"
#include "mesh.h"

#define NODE_REPORT_MS  120000u
#define NODE_SAVE_MS    900000u   /* limits flash wear; a power cut loses 15 minutes at most */
#define NODE_REPORT     24

/* Offsets in a report that the gateway needs */
#define REPORT_PARENT   1
#define REPORT_STATE    22        /* bits 0..1 mode, then STATE_* */
#define REPORT_COMMAND  23        /* number of the last command */
#define STATE_SAVING    4
#define STATE_CLOCK     8
#define STATE_COMMANDED 16

/* Command: number (1), mode (1), minutes (2), saving from (2) and to (2) in minutes of the day */
#define COMMAND_SIZE    8
enum { MODE_AUTO, MODE_ON, MODE_OFF, MODE_KEEP };

/* Beacon flags: neighbours use them to check their own light sensor. */
#define NODE_SAYS_DARK  1
#define NODE_SENSOR_OK  2

typedef struct { float lux, volt, amp, watt; } inputs_t;

/* Kept in non-volatile memory. */
typedef struct { uint64_t energy_uwh, burn_ms; uint16_t save_from, save_to; } store_t;

typedef struct {
    mesh_t mesh;                  /* first: node_command() gets back from the mesh to the node */
    light_t light;
    diagnose_t diagnose;
    inputs_t in;
    store_t store;
    double energy_rest;
    bool contactor, report_due;
    uint32_t report_at, save_at;
    uint8_t mode, command;        /* a lamp command ends by itself, so a forgotten one does no harm */
    uint32_t mode_ms;
    bool commanded, commanded_now, saving;
    uint16_t told_parent;
} node_t;

void node_init(node_t *n, uint16_t id, uint32_t now, const store_t *saved);
/* Call often with fresh measurements. The result is the contactor output. */
bool node_tick(node_t *n, uint32_t now, uint32_t dt_ms, const inputs_t *in);

void hal_save(uint16_t id, const store_t *store);
#endif
