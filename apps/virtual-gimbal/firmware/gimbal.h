/* Two-axis gimbal controller: roll and pitch.
 *
 * The inertial sensor sits on the handle, and each motor has an angle encoder. The camera angle
 * is the handle angle plus the joint angle. Each axis has two loops:
 *   angle loop (outside): camera angle error -> wanted camera rate   (PID)
 *   rate loop  (inside):  camera rate error  -> motor torque         (P, with torque limit)
 *
 * A board calls gimbal_imu() for every sensor sample and gimbal_tick() at GIMBAL_TICK_HZ from a
 * timer. The two rates do not need to match: the last sample is held between ticks.
 * Nothing here calls an operating system, allocates memory or touches hardware.
 */
#ifndef GIMBAL_H
#define GIMBAL_H

#include <stdbool.h>

#include "fusion.h"
#include "pid.h"

#define GIMBAL_TICK_HZ 1000
#define GIMBAL_TICK_S (1.0f / GIMBAL_TICK_HZ)

typedef struct {
    fusion_t fusion;
    pid_ctl_t angle_pid[2];
    pid_ctl_t rate_pid[2];
    float target[2];        /* wanted camera angle, rad */
    float torque_limit;     /* N m */
    float rate_limit;       /* rad/s */
    bool enabled;

    float joint_prev[2];
    float joint_rate[2];    /* filtered encoder rate, rad/s */
    int saturated[2];       /* -1, 0, +1: torque limit reached on the last tick */

    /* telemetry */
    float camera_angle[2];
    float camera_rate[2];
    float rate_setpoint[2];
    float torque[2];
} gimbal_t;

void gimbal_init(gimbal_t *g);
void gimbal_enable(gimbal_t *g, bool on);
void gimbal_set_angle_gains(gimbal_t *g, float kp, float ki, float kd);
void gimbal_set_rate_gain(gimbal_t *g, float kp);
void gimbal_set_limits(gimbal_t *g, float torque, float rate);
void gimbal_set_anti_windup(gimbal_t *g, bool on);

/* New sensor sample: accel in m/s^2, gyro in rad/s, dt = seconds since the previous sample. */
void gimbal_imu(gimbal_t *g, const float accel[3], const float gyro[3], float dt);

/* One control step. joint: encoder angles in rad (0 = camera in line with the handle).
 * torque: motor torque commands in N m. */
void gimbal_tick(gimbal_t *g, const float joint[2], float torque[2]);

#endif
