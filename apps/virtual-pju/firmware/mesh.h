/* Self-forming tree network towards one gateway.
 *
 * The gateway starts a new round every MESH_BEACON_MS. Each node repeats the beacon with its own
 * path cost, and picks the neighbour with the lowest total cost as its parent. Cost 16 is one
 * transmission that always arrives, so a path cost is the expected number of transmissions x 16.
 *
 * Beacons also carry the time of day from the gateway. Commands travel down with the whole path in
 * the frame, so nodes keep no routes for the way down.
 *
 * Loops are avoided as in the Babel routing protocol (RFC 8966, feasibility condition): a node only
 * accepts a parent whose round is newer, or whose cost is lower, than the best it ever advertised.
 */
#ifndef MESH_H
#define MESH_H
#include "frame.h"

#define MESH_GATEWAY    0
#define MESH_NONE       0xFFFF
#define MESH_NO_ROUTE   0xFFFF   /* cost */
#define MESH_NEIGHBOURS 12
#define MESH_QUEUE      8
#define MESH_SEEN       24
#define MESH_DATA       32       /* largest report */
#define MESH_BEACON_MS  15000u
#define MESH_EXPIRE_MS  50000u   /* three missed beacons */
#define MESH_TRIES      5
#define MESH_MAX_HOPS   12
#define MESH_COMMAND    8        /* largest command */
#define MESH_PACKET     40       /* largest payload in the queue */
#define MESH_DAY_MS     86400000u

typedef struct {
    uint16_t id, round, cost, parent, link;
    int16_t rssi;                /* dBm x 8, averaged */
    uint8_t hops, flags;
    uint32_t heard;
    bool used;
} neighbour_t;

typedef struct {
    uint8_t data[MESH_PACKET], size, type;
    uint16_t dst;                              /* MESH_NONE: the parent */
} packet_t;

typedef struct mesh {
    uint16_t id;
    uint16_t parent, round, cost;
    uint8_t hops;
    uint8_t flags;               /* sent along with every beacon, for the application */
    /* best route ever advertised */
    uint16_t best_round, best_cost;
    bool best_valid;
    uint32_t lost_at;

    neighbour_t neighbours[MESH_NEIGHBOURS];
    uint32_t beacon_at;
    bool beacon_due;

    packet_t queue[MESH_QUEUE];
    uint8_t queued, tries, seq, sent_seq, report_seq;
    uint32_t next_try;

    struct { uint16_t origin; uint8_t seq; bool used; } seen[MESH_SEEN];
    uint8_t seen_next;

    uint32_t clock_offset;
    bool clock_valid;
    uint16_t clock_round;
} mesh_t;

void mesh_init(mesh_t *m, uint16_t id, uint32_t now);
void mesh_tick(mesh_t *m, uint32_t now);
void mesh_receive(mesh_t *m, uint32_t now, const uint8_t *data, uint8_t size, int8_t rssi);
/* Queues a report for the gateway. False when the queue is full. */
bool mesh_report(mesh_t *m, const uint8_t *data, uint8_t size);

/* Gateway only: queues a command along a path that ends at the target. */
bool mesh_command(mesh_t *m, const uint16_t *path, uint8_t hops, const uint8_t *data, uint8_t size);
/* Time of day in ms. */
void mesh_set_clock(mesh_t *m, uint32_t now, uint32_t day_ms);
uint32_t mesh_clock(const mesh_t *m, uint32_t now);

/* Provided by the application: a command for this node. */
void node_command(mesh_t *m, const uint8_t *data, uint8_t size);

/* Provided by the board. */
void hal_send(uint16_t id, const uint8_t *data, uint8_t size);
uint32_t hal_random(void);
/* Called on the gateway only. */
void hal_deliver(uint16_t origin, uint8_t hops, const uint8_t *data, uint8_t size);
#endif
