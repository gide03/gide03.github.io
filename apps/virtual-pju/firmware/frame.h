/* Radio frame, big endian:
 *   0     version (high nibble) and type (low nibble)
 *   1..2  destination, FFFF for everyone
 *   3..4  source
 *   5     sequence number; an ACK repeats the number it confirms
 *   6..   payload
 *   last 2 bytes: CRC-16/CCITT-FALSE over everything before them
 */
#ifndef FRAME_H
#define FRAME_H
#include <stdbool.h>
#include <stdint.h>

#define FRAME_VERSION   1
#define FRAME_HEADER    6
#define FRAME_MAX       64
#define FRAME_BROADCAST 0xFFFF

enum { FRAME_BEACON = 1, FRAME_REPORT = 2, FRAME_ACK = 3, FRAME_COMMAND = 4 };

typedef struct {
    uint8_t type, seq, size;
    uint16_t dst, src;
    const uint8_t *payload;
} frame_t;

/* Writes a frame and returns its size, or 0 when the payload is too large. */
uint8_t frame_build(uint8_t *out, uint8_t type, uint16_t dst, uint16_t src, uint8_t seq,
                    const uint8_t *payload, uint8_t size);
/* False when the frame is too short, damaged or of another version. */
bool frame_parse(frame_t *f, const uint8_t *data, uint8_t size);

void put16(uint8_t *p, uint16_t v);
void put32(uint8_t *p, uint32_t v);
uint16_t get16(const uint8_t *p);
uint32_t get32(const uint8_t *p);
#endif
