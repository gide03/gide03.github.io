/* Finds faults by comparing what the node wants with what it measures. */
#ifndef DIAGNOSE_H
#define DIAGNOSE_H
#include <stdbool.h>
#include <stdint.h>

#define LAMP_WATT        90.0f      /* rated power of the lamp */
#define LAMP_MIN_WATT    5.0f       /* below this the lamp does not burn */
#define LAMP_WEAK        0.75f      /* part of the rated power */
#define LAMP_LIFE_H      50000u
#define CHECK_POWER_MS   60000u     /* longer than the lamp needs to warm up */
#define CHECK_SENSOR_MS  1200000u   /* dusk does not reach every pole at the same minute */

enum { ALARM_LAMP_OUT = 1, ALARM_LAMP_WEAK = 2, ALARM_CONTACTOR = 4, ALARM_SENSOR = 8, ALARM_LAMP_LIFE = 16 };

typedef struct {
    bool contactor;          /* output of the node */
    float watt;
    uint64_t burn_ms;
    bool dark;               /* what our own light sensor says */
    uint8_t votes, votes_dark;   /* neighbours with a healthy sensor, and how many of them say dark */
} observation_t;

typedef struct {
    uint8_t alarms;
    uint32_t held_ms[4];
    bool dark, moved;
} diagnose_t;

/* Returns the active alarms. */
uint8_t diagnose_update(diagnose_t *d, const observation_t *o, uint32_t dt_ms);
#endif
