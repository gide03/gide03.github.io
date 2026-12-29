#include "diagnose.h"

/* An alarm changes only after the opposite was seen for `hold`. While the fault cannot be seen
 * (a dead lamp at noon, or too few neighbours in range), the alarm and the timer wait. */
static void check(diagnose_t *d, int slot, uint8_t alarm, bool visible, bool bad, uint32_t hold, uint32_t dt)
{
    if (!visible) return;
    if (bad == !!(d->alarms & alarm)) { d->held_ms[slot] = 0; return; }
    d->held_ms[slot] += dt;
    if (d->held_ms[slot] < hold) return;
    d->held_ms[slot] = 0;
    d->alarms ^= alarm;
}

uint8_t diagnose_update(diagnose_t *d, const observation_t *o, uint32_t dt_ms)
{
    bool burning = o->watt > LAMP_MIN_WATT;
    check(d, 0, ALARM_LAMP_OUT, o->contactor, !burning, CHECK_POWER_MS, dt_ms);
    check(d, 1, ALARM_LAMP_WEAK, o->contactor, burning && o->watt < LAMP_WATT * LAMP_WEAK, CHECK_POWER_MS, dt_ms);
    check(d, 2, ALARM_CONTACTOR, !o->contactor, burning, CHECK_POWER_MS, dt_ms);

    /* At least three out of four neighbours must disagree. A stuck sensor is right half of the day,
     * so agreeing again is not enough: it must also have changed since the alarm.
     * One neighbour alone may be the broken one. Then we wait three times longer: by that time
     * its other neighbours have made it mark its own sensor as broken. */
    if (o->dark != d->dark) { d->dark = o->dark; d->moved = true; }
    uint8_t against = o->dark ? (uint8_t)(o->votes - o->votes_dark) : o->votes_dark;
    bool wrong = against * 4 >= o->votes * 3, had = d->alarms & ALARM_SENSOR;
    check(d, 3, ALARM_SENSOR, o->votes && (!had || wrong || d->moved), wrong, CHECK_SENSOR_MS, o->votes > 1 ? dt_ms : dt_ms / 3);
    if (!had && d->alarms & ALARM_SENSOR) d->moved = false;

    if (o->burn_ms >= LAMP_LIFE_H * 3600000ull) d->alarms |= ALARM_LAMP_LIFE;
    return d->alarms;
}
