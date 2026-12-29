#include "gimbal.h"

/* Low-pass on the encoder rate, corner at about 100 Hz. */
#define JOINT_RATE_ALPHA 0.386f

void gimbal_init(gimbal_t *g)
{
    fusion_init(&g->fusion);
    g->enabled = true;
    for (int i = 0; i < 2; i++) {
        g->angle_pid[i] = (pid_ctl_t){ .anti_windup = true };
        g->rate_pid[i] = (pid_ctl_t){ .anti_windup = true };
        g->target[i] = 0.0f;
        g->joint_prev[i] = g->joint_rate[i] = 0.0f;
        g->saturated[i] = 0;
        g->camera_angle[i] = g->camera_rate[i] = g->rate_setpoint[i] = g->torque[i] = 0.0f;
    }
    gimbal_set_angle_gains(g, 20.0f, 30.0f, 0.1f);
    gimbal_set_rate_gain(g, 0.12f);
    gimbal_set_limits(g, 0.3f, 12.0f);
}

void gimbal_enable(gimbal_t *g, bool on)
{
    if (on && !g->enabled)
        for (int i = 0; i < 2; i++) {
            pid_reset(&g->angle_pid[i]);
            pid_reset(&g->rate_pid[i]);
        }
    g->enabled = on;
}

void gimbal_set_angle_gains(gimbal_t *g, float kp, float ki, float kd)
{
    for (int i = 0; i < 2; i++) {
        g->angle_pid[i].kp = kp;
        g->angle_pid[i].ki = ki;
        g->angle_pid[i].kd = kd;
    }
}

void gimbal_set_rate_gain(gimbal_t *g, float kp)
{
    for (int i = 0; i < 2; i++) g->rate_pid[i].kp = kp;
}

void gimbal_set_limits(gimbal_t *g, float torque, float rate)
{
    g->torque_limit = torque;
    g->rate_limit = rate;
    for (int i = 0; i < 2; i++) {
        g->angle_pid[i].out_min = -rate;
        g->angle_pid[i].out_max = rate;
        g->rate_pid[i].out_min = -torque;
        g->rate_pid[i].out_max = torque;
    }
}

void gimbal_set_anti_windup(gimbal_t *g, bool on)
{
    for (int i = 0; i < 2; i++) g->angle_pid[i].anti_windup = g->rate_pid[i].anti_windup = on;
}

void gimbal_imu(gimbal_t *g, const float accel[3], const float gyro[3], float dt)
{
    fusion_correct(&g->fusion, accel, gyro, dt);
}

void gimbal_tick(gimbal_t *g, const float joint[2], float torque[2])
{
    const float h = GIMBAL_TICK_S;
    fusion_predict(&g->fusion, h);

    for (int i = 0; i < 2; i++) {
        float raw = (joint[i] - g->joint_prev[i]) / h;
        g->joint_prev[i] = joint[i];
        g->joint_rate[i] += JOINT_RATE_ALPHA * (raw - g->joint_rate[i]);

        g->camera_angle[i] = g->fusion.angle[i] + joint[i];
        g->camera_rate[i] = g->fusion.rate[i] + g->joint_rate[i];

        if (!g->enabled || !g->fusion.seeded) {
            g->rate_setpoint[i] = g->torque[i] = torque[i] = 0.0f;
            g->saturated[i] = 0;
            continue;
        }

        float error = g->target[i] - g->camera_angle[i];
        g->rate_setpoint[i] = pid_update(&g->angle_pid[i], error, g->camera_rate[i], g->saturated[i], h);

        float rate_error = g->rate_setpoint[i] - g->camera_rate[i];
        float u = pid_update(&g->rate_pid[i], rate_error, 0.0f, 0, h);
        g->saturated[i] = u >= g->torque_limit ? 1 : (u <= -g->torque_limit ? -1 : 0);
        g->torque[i] = torque[i] = u;
    }
}
