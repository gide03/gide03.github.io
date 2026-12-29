#include "pid.h"

void pid_reset(pid_ctl_t *p)
{
    p->integ = 0.0f;
}

static float clampf(float v, float lo, float hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

float pid_update(pid_ctl_t *p, float error, float d_meas, int downstream, float h)
{
    float pd = p->kp * error - p->kd * d_meas;
    float integ = p->integ + p->ki * error * h;

    if (p->anti_windup) {
        /* Conditional integration: do not integrate further into a limit, whether the limit
         * is this controller's own output or the stage after it. */
        float u = pd + integ;
        bool high = u > p->out_max || downstream > 0;
        bool low = u < p->out_min || downstream < 0;
        if ((high && error > 0.0f) || (low && error < 0.0f))
            integ = p->integ;
        integ = clampf(integ, p->out_min, p->out_max);
    }
    p->integ = integ;
    return clampf(pd + integ, p->out_min, p->out_max);
}
