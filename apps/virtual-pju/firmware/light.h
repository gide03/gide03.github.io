/* Decides from the light sensor whether the lamp is needed. */
#ifndef LIGHT_H
#define LIGHT_H
#include <stdbool.h>
#include <stdint.h>

#define LIGHT_ON_LUX   15.0f   /* darker than this: lamp on */
#define LIGHT_OFF_LUX  45.0f   /* brighter than this: lamp off. The gap covers the lamp's own light. */
#define LIGHT_DELAY_MS 60000u  /* must hold this long, so headlights and clouds do not switch the lamp */
#define LIGHT_TAU_MS   5000.0f /* low-pass filter */

typedef struct {
    float lux;
    uint32_t held_ms;
    bool started, wanted;
} light_t;

bool light_update(light_t *l, float lux, uint32_t dt_ms);
#endif
