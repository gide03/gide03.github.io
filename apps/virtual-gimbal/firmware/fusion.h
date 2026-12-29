/* Roll and pitch of the handle from a 3-axis accelerometer and a 3-axis gyroscope.
 *
 * Frame of the handle: x to the right, y up along the grip, z towards the user.
 *   roll  = rotation about z, positive counter-clockwise as the user sees it
 *   pitch = rotation about x, positive when the top tilts towards the user
 * The accelerometer reads +g on the axis that points up when the handle is at rest.
 * There is no yaw: gravity says nothing about the heading, so gyro drift there cannot be corrected.
 */
#ifndef FUSION_H
#define FUSION_H

#include <stdbool.h>

#define ROLL 0
#define PITCH 1

typedef enum { FUSION_COMPLEMENTARY = 0, FUSION_KALMAN = 1 } fusion_mode_t;

/* One axis of the Kalman filter. State: angle and gyro bias. */
typedef struct {
    float bias;
    float p00, p01, p10, p11;
} kalman_axis_t;

typedef struct {
    /* settings */
    fusion_mode_t mode;
    float tau;          /* complementary filter time constant, s */
    float q_angle;      /* Kalman: angle random walk, rad^2/s */
    float q_bias;       /* Kalman: bias random walk, (rad/s)^2/s */
    float r_accel;      /* Kalman: accelerometer angle noise, rad^2 */
    float mount_cos, mount_sin; /* the sensor is mounted pitched by this angle on the handle */

    /* outputs */
    float angle[2];     /* estimate, rad */
    float rate[2];      /* rate of change of roll and pitch, bias removed when known, rad/s */
    float rate_raw[2];  /* the same without bias correction */
    float accel_angle[2]; /* angles from the last accelerometer sample alone */
    float trust;        /* 0..1: how close the last accelerometer sample was to 1 g */

    /* state */
    float gyro[3];      /* last gyro sample in the handle frame */
    float gyro_slope[3];/* its change per second since the sample before */
    float since_sample; /* s */
    kalman_axis_t kf[2];
    bool seeded;
} fusion_t;

void fusion_init(fusion_t *f);
void fusion_set_mode(fusion_t *f, fusion_mode_t mode);
void fusion_set_mount_pitch(fusion_t *f, float pitch);

/* Call on every control tick: integrates the held gyro sample over h seconds. */
void fusion_predict(fusion_t *f, float h);

/* Call when the sensor delivers a sample: accel in m/s^2, gyro in rad/s, both in the sensor
 * frame, dt = time since the previous sample in seconds. */
void fusion_correct(fusion_t *f, const float accel[3], const float gyro[3], float dt);

#endif
