/* Commands from the gateway to single nodes.
 *
 * The gateway builds the route from the parents that nodes report, sends the command along it, and
 * repeats until a report from the node carries the command's number. There is one open command per
 * node; a newer one replaces it. */
#ifndef GATEWAY_H
#define GATEWAY_H
#include "node.h"

#define GATEWAY_NODES    64
#define GATEWAY_RETRY_MS 12000u
#define GATEWAY_TRIES    12

typedef enum { COMMAND_NONE, COMMAND_WAITING, COMMAND_CONFIRMED, COMMAND_FAILED } command_state_t;

typedef struct {
    uint16_t parent;            /* as last reported */
    bool known;
    uint8_t mode, seq, tries;
    uint16_t minutes, save_from, save_to;
    command_state_t state;
    uint32_t next_try;
} remote_t;

typedef struct { remote_t remote[GATEWAY_NODES]; } gateway_t;

void gateway_init(gateway_t *g);
/* Lamp on or off for some minutes, or back to automatic. */
void gateway_mode(gateway_t *g, uint32_t now, uint16_t id, uint8_t mode, uint16_t minutes);
/* Lamp off between two times of day, in minutes. Equal times switch this off. The node remembers it. */
void gateway_saving(gateway_t *g, uint32_t now, uint16_t id, uint16_t from, uint16_t to);
void gateway_report(gateway_t *g, uint32_t now, uint16_t origin, const uint8_t *report);
void gateway_tick(gateway_t *g, mesh_t *m, uint32_t now);
#endif
