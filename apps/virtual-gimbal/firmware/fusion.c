#include "fusion.h"

#include <math.h>

#define G 9.80665f
#define PI_F 3.14159265f
#define EXTRAPOLATE_MAX 0.04f  /* s: no sample for this long, then hold the rate */
#define PITCH_MAX 1.3f  /* past this tan(pitch) grows too fast for the gyro to help */

static float wrap(float a)
{
    while (a > PI_F) a -= 2.0f * PI_F;
    while (a < -PI_F) a += 2.0f * PI_F;
    return a;
}

static void kalman_reset(kalman_axis_t *k)
{
    k->bias = 0.0f;
    k->p00 = 0.02f;
    k->p01 = k->p10 = 0.0f;
    k->p11 = 0.003f;   /* allows a start bias of about 3 deg/s */
}

void fusion_init(fusion_t *f)
{
    f->mode = FUSION_COMPLEMENTARY;
    f->tau = 0.8f;
    f->q_angle = 1e-5f;
    f->q_bias = 2e-6f;
    f->r_accel = 4e-3f;
    f->mount_cos = 1.0f;
    f->mount_sin = 0.0f;
    f->trust = 0.0f;
    f->seeded = false;
    f->since_sample = 0.0f;
    for (int i = 0; i < 3; i++) f->gyro[i] = f->gyro_slope[i] = 0.0f;
    for (int i = 0; i < 2; i++) {
        f->angle[i] = f->rate[i] = f->rate_raw[i] = f->accel_angle[i] = 0.0f;
        kalman_reset(&f->kf[i]);
    }
}

void fusion_set_mode(fusion_t *f, fusion_mode_t mode)
{
    if (mode == f->mode) return;
    f->mode = mode;
    /* The angle carries over; the Kalman filter starts again with an unknown bias. */
    for (int i = 0; i < 2; i++) kalman_reset(&f->kf[i]);
}

void fusion_set_mount_pitch(fusion_t *f, float pitch)
{
    f->mount_cos = cosf(pitch);
    f->mount_sin = sinf(pitch);
    f->seeded = false;
}

/* Turns a vector from the sensor frame into the handle frame. */
static void to_handle(const fusion_t *f, const float in[3], float out[3])
{
    out[0] = in[0];
    out[1] = f->mount_cos * in[1] - f->mount_sin * in[2];
    out[2] = f->mount_sin * in[1] + f->mount_cos * in[2];
}

/* Body rates to roll and pitch rates. A turn about the grip (yaw) also changes the roll
 * when the handle is pitched, which is why the tan term is here. */
static void euler_rates(fusion_t *f)
{
    float pitch = f->angle[PITCH];
    if (pitch > PITCH_MAX) pitch = PITCH_MAX;
    if (pitch < -PITCH_MAX) pitch = -PITCH_MAX;
    float sr = sinf(f->angle[ROLL]), cr = cosf(f->angle[ROLL]);
    /* The sensor is much slower than the control loop. Between two samples the rate is carried
     * on along the line through the last two, which removes most of the lag of a plain hold. */
    float w[3];
    for (int i = 0; i < 3; i++) w[i] = f->gyro[i] + f->gyro_slope[i] * f->since_sample;
    f->rate_raw[ROLL] = w[2] + tanf(pitch) * (w[1] * cr + w[0] * sr);
    f->rate_raw[PITCH] = w[0] * cr - w[1] * sr;
    for (int i = 0; i < 2; i++)
        f->rate[i] = f->rate_raw[i] - (f->mode == FUSION_KALMAN ? f->kf[i].bias : 0.0f);
}

void fusion_predict(fusion_t *f, float h)
{
    if (!f->seeded) return;
    if (f->since_sample < EXTRAPOLATE_MAX) f->since_sample += h;
    euler_rates(f);
    for (int i = 0; i < 2; i++) {
        f->angle[i] += f->rate[i] * h;
        if (f->mode == FUSION_KALMAN) {
            kalman_axis_t *k = &f->kf[i];
            k->p00 += h * (h * k->p11 - k->p01 - k->p10 + f->q_angle);
            k->p01 -= h * k->p11;
            k->p10 -= h * k->p11;
            k->p11 += h * f->q_bias;
        }
    }
    f->angle[ROLL] = wrap(f->angle[ROLL]);
}

void fusion_correct(fusion_t *f, const float accel[3], const float gyro[3], float dt)
{
    float a[3];
    to_handle(f, accel, a);
    float w[3];
    to_handle(f, gyro, w);
    for (int i = 0; i < 3; i++) {
        f->gyro_slope[i] = f->seeded && dt > 1e-3f ? (w[i] - f->gyro[i]) / dt : 0.0f;
        f->gyro[i] = w[i];
    }
    f->since_sample = 0.0f;

    float norm = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (norm < 0.1f * G) return;    /* free fall or a dead sensor: the gyro carries on alone */
    f->accel_angle[ROLL] = atan2f(a[0], a[1]);
    f->accel_angle[PITCH] = atan2f(-a[2], sqrtf(a[0] * a[0] + a[1] * a[1]));

    /* The accelerometer shows gravity only while the hand does not accelerate.
     * The further the length is from 1 g, the less the sample counts. */
    float dev = (norm - G) / (0.08f * G);
    f->trust = 1.0f / (1.0f + dev * dev);

    if (!f->seeded) {
        f->angle[ROLL] = f->accel_angle[ROLL];
        f->angle[PITCH] = f->accel_angle[PITCH];
        f->seeded = true;
        euler_rates(f);
        return;
    }

    for (int i = 0; i < 2; i++) {
        float innov = f->accel_angle[i] - f->angle[i];
        if (i == ROLL) innov = wrap(innov);
        if (f->mode == FUSION_KALMAN) {
            kalman_axis_t *k = &f->kf[i];
            float r = f->r_accel / (f->trust > 1e-3f ? f->trust : 1e-3f);
            float s = k->p00 + r;
            float k0 = k->p00 / s, k1 = k->p10 / s;
            float p00 = k->p00, p01 = k->p01;
            f->angle[i] += k0 * innov;
            k->bias += k1 * innov;
            k->p00 -= k0 * p00;
            k->p01 -= k0 * p01;
            k->p10 -= k1 * p00;
            k->p11 -= k1 * p01;
        } else {
            f->angle[i] += f->trust * dt / (f->tau + dt) * innov;
        }
    }
    euler_rates(f);
}
