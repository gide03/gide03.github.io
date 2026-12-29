#include "frame.h"
#include <string.h>

void put16(uint8_t *p, uint16_t v) { p[0] = (uint8_t)(v >> 8); p[1] = (uint8_t)v; }
void put32(uint8_t *p, uint32_t v) { put16(p, (uint16_t)(v >> 16)); put16(p + 2, (uint16_t)v); }
uint16_t get16(const uint8_t *p) { return (uint16_t)(p[0] << 8 | p[1]); }
uint32_t get32(const uint8_t *p) { return (uint32_t)get16(p) << 16 | get16(p + 2); }

static uint16_t crc16(const uint8_t *p, uint8_t n)
{
    uint16_t crc = 0xFFFF;
    while (n--) {
        crc ^= (uint16_t)(*p++ << 8);
        for (int i = 0; i < 8; i++) crc = (uint16_t)(crc & 0x8000 ? crc << 1 ^ 0x1021 : crc << 1);
    }
    return crc;
}

uint8_t frame_build(uint8_t *out, uint8_t type, uint16_t dst, uint16_t src, uint8_t seq,
                    const uint8_t *payload, uint8_t size)
{
    if (size > FRAME_MAX - FRAME_HEADER - 2) return 0;
    out[0] = (uint8_t)(FRAME_VERSION << 4 | type);
    put16(out + 1, dst);
    put16(out + 3, src);
    out[5] = seq;
    if (size) memcpy(out + FRAME_HEADER, payload, size);
    size = (uint8_t)(size + FRAME_HEADER);
    put16(out + size, crc16(out, size));
    return (uint8_t)(size + 2);
}

bool frame_parse(frame_t *f, const uint8_t *data, uint8_t size)
{
    if (size < FRAME_HEADER + 2 || size > FRAME_MAX || data[0] >> 4 != FRAME_VERSION) return false;
    if (crc16(data, (uint8_t)(size - 2)) != get16(data + size - 2)) return false;
    f->type = data[0] & 15;
    f->dst = get16(data + 1);
    f->src = get16(data + 3);
    f->seq = data[5];
    f->payload = data + FRAME_HEADER;
    f->size = (uint8_t)(size - FRAME_HEADER - 2);
    return true;
}
