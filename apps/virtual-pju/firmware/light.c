#include "light.h"

bool light_update(light_t *l, float lux, uint32_t dt_ms)
{
    if (!l->started) { l->lux = lux; l->started = true; }
    l->lux += (lux - l->lux) * (float)dt_ms / (LIGHT_TAU_MS + (float)dt_ms);

    bool change = l->wanted ? l->lux > LIGHT_OFF_LUX : l->lux < LIGHT_ON_LUX;
    l->held_ms = change ? l->held_ms + dt_ms : 0;
    if (l->held_ms >= LIGHT_DELAY_MS) { l->wanted = !l->wanted; l->held_ms = 0; }
    return l->wanted;
}
