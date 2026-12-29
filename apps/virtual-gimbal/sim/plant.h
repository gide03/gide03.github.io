/* One gimbal axis as the simulator sees it: motor, camera and the joint to the handle.
 * Angles are absolute (against gravity), in rad. */
#ifndef PLANT_H
#define PLANT_H

#include <stdbool.h>

#define PLANT_DELAY_MAX 64   /* ticks */

typedef struct {
    /* parameters */
    float inertia;      /* camera about the axis, kg m^2 */
    float viscous;      /* joint friction, N m s/rad */
    float coulomb;      /* dry friction, N m */
    float cable;        /* stiffness of the camera cable, N m/rad */
    float imbalance;    /* torque of an off-centre camera when level, N m */
    float torque_max;   /* what the motor can give, N m */
    float motor_tau;    /* motor current rise time, s */
    float travel;       /* end stop of the joint, rad */
    int delay;          /* from command to torque, ticks */

    /* state */
    float angle, rate;  /* camera */
    float torque;       /* at the motor shaft */
    float line[PLANT_DELAY_MAX];
    int head;
} plant_t;

void plant_init(plant_t *p);

/* One step of h seconds. command: torque asked by the controller. handle, handle_rate: where
 * the handle is and how fast it turns. parked: motor off and the travel lock engaged. */
void plant_step(plant_t *p, float command, float handle, float handle_rate, bool parked, float h);

#endif
