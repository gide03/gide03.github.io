#include "plant.h"

#include <math.h>

void plant_init(plant_t *p)
{
    p->inertia = 2.0e-3f;       /* a 300 g camera with its mass about 8 cm from the axis */
    p->viscous = 2.0e-3f;
    p->coulomb = 4.0e-3f;
    p->cable = 1.0e-2f;
    p->imbalance = 8.0e-3f;
    p->torque_max = 0.5f;
    p->motor_tau = 1.0e-3f;
    p->travel = 1.05f;          /* 60 degrees each way */
    p->delay = 8;
    p->angle = p->rate = p->torque = 0.0f;
    p->head = 0;
    for (int i = 0; i < PLANT_DELAY_MAX; i++) p->line[i] = 0.0f;
}

void plant_step(plant_t *p, float command, float handle, float handle_rate, bool parked, float h)
{
    /* Actuator: the command reaches the motor late, the current needs time to rise, and the
     * motor has its own limit. */
    p->line[p->head] = command;
    int delay = p->delay < 0 ? 0 : (p->delay >= PLANT_DELAY_MAX ? PLANT_DELAY_MAX - 1 : p->delay);
    float late = p->line[(p->head + PLANT_DELAY_MAX - delay) % PLANT_DELAY_MAX];
    p->head = (p->head + 1) % PLANT_DELAY_MAX;
    if (late > p->torque_max) late = p->torque_max;
    if (late < -p->torque_max) late = -p->torque_max;
    p->torque += (late - p->torque) * h / (p->motor_tau + h);

    float joint = p->angle - handle;
    float joint_rate = p->rate - handle_rate;
    float sum;
    if (parked) {
        /* The lock pulls the camera in line with the handle: a stiff, well damped spring. */
        const float wn = 45.0f;
        sum = -p->inertia * (wn * wn * joint + 2.0f * wn * joint_rate);
    } else {
        /* Everything except the motor torque comes from the handle moving under the camera. */
        sum = p->torque
            - p->viscous * joint_rate
            - p->coulomb * tanhf(joint_rate / 0.05f)
            - p->cable * joint
            - p->imbalance * cosf(p->angle);
    }
    p->rate += h * sum / p->inertia;
    p->angle += h * p->rate;

    /* End stops: the camera cannot turn further than the joint allows. */
    joint = p->angle - handle;
    if (joint > p->travel) {
        p->angle = handle + p->travel;
        if (p->rate > handle_rate) p->rate = handle_rate;
    } else if (joint < -p->travel) {
        p->angle = handle - p->travel;
        if (p->rate < handle_rate) p->rate = handle_rate;
    }
}
