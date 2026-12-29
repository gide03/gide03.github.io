/* PID controller with output limit and anti-windup. No heap, no OS calls. */
#ifndef PID_H
#define PID_H

#include <stdbool.h>

typedef struct {
    float kp, ki, kd;
    float out_min, out_max;
    float integ;        /* integrator state, already multiplied by ki */
    bool anti_windup;   /* false only for tests and demonstrations */
} pid_ctl_t;

void pid_reset(pid_ctl_t *p);

/* error:      setpoint minus measurement
 * d_meas:     rate of change of the measurement. The D term acts on this, not on the
 *             error, so a step in the setpoint gives no kick.
 * downstream: +1 or -1 when the stage after this one is saturated in that direction, else 0.
 * h:          time step in seconds
 * Returns the output, limited to out_min..out_max. */
float pid_update(pid_ctl_t *p, float error, float d_meas, int downstream, float h);

#endif
