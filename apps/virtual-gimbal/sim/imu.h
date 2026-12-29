/* The simulator's side of the inertial sensor.
 *  - With a known handle motion (drag, recorded motion) it produces the samples a sensor on the
 *    handle would give: gravity, the acceleration of the hand, noise and gyro bias.
 *  - With a real phone it keeps its own estimate of where the handle is, because the simulator
 *    has to draw the handle and move the plant, and a phone has no ground truth. */
#ifndef IMU_H
#define IMU_H

#include <stdint.h>

typedef struct {
    uint32_t rng;
    float accel_noise;  /* m/s^2, one sigma */
    float gyro_noise;   /* rad/s, one sigma */
    float gyro_bias[3]; /* rad/s */
    float lever;        /* distance from the wrist to the sensor, m */
    float prev_rate[2];
} imu_model_t;

void imu_model_init(imu_model_t *m, uint32_t seed);
/* from, to: roll and pitch at the previous and at this sample; dt: seconds between them. */
void imu_model_sample(imu_model_t *m, const float from[2], const float to[2], float dt,
                      float accel[3], float gyro[3]);

typedef struct {
    float angle[2];
    float mount_cos, mount_sin;
    int seeded;
} imu_reference_t;

void imu_reference_init(imu_reference_t *r);
void imu_reference_update(imu_reference_t *r, const float accel[3], const float gyro[3], float dt);

#endif
