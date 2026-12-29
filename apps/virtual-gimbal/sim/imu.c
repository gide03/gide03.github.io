#include "imu.h"

#include <math.h>

#define G 9.80665f

static uint32_t xorshift(uint32_t *s)
{
    uint32_t x = *s;
    x ^= x << 13; x ^= x >> 17; x ^= x << 5;
    return *s = x;
}

/* Close to a normal distribution: the sum of four uniform numbers, scaled to sigma 1. */
static float gauss(uint32_t *s)
{
    float sum = 0.0f;
    for (int i = 0; i < 4; i++) sum += (float)(xorshift(s) >> 8) * (1.0f / 16777216.0f);
    return (sum - 2.0f) * 1.7320508f;
}

void imu_model_init(imu_model_t *m, uint32_t seed)
{
    m->rng = seed ? seed : 1u;
    m->accel_noise = 0.12f;
    m->gyro_noise = 0.004f;
    m->gyro_bias[0] = -0.008f;  /* up to 0.7 degrees per second, as a MEMS gyro without calibration has */
    m->gyro_bias[1] = 0.004f;
    m->gyro_bias[2] = 0.012f;
    m->lever = 0.06f;
    m->prev_rate[0] = m->prev_rate[1] = 0.0f;
}

void imu_model_sample(imu_model_t *m, const float from[2], const float to[2], float dt,
                      float accel[3], float gyro[3])
{
    float roll = to[0], pitch = to[1];
    float roll_rate = (to[0] - from[0]) / dt, pitch_rate = (to[1] - from[1]) / dt;
    float roll_acc = (roll_rate - m->prev_rate[0]) / dt, pitch_acc = (pitch_rate - m->prev_rate[1]) / dt;
    m->prev_rate[0] = roll_rate;
    m->prev_rate[1] = pitch_rate;
    /* These are mean rates over the last interval. A gyro reports the rate at the sample time,
     * half an interval later, so carry them on by half a step. */
    roll_rate += 0.5f * roll_acc * dt;
    pitch_rate += 0.5f * pitch_acc * dt;

    /* Body rates for a motion without yaw. */
    float sr = sinf(roll), cr = cosf(roll), sp = sinf(pitch), cp = cosf(pitch);
    gyro[0] = pitch_rate * cr;
    gyro[1] = -pitch_rate * sr;
    gyro[2] = roll_rate;

    /* Gravity as the sensor sees it, plus the acceleration of a sensor that sits above the
     * wrist: a hand that turns the handle also moves it sideways. */
    accel[0] = G * sr * cp - m->lever * roll_acc;
    accel[1] = G * cr * cp;
    accel[2] = -G * sp + m->lever * pitch_acc;

    for (int i = 0; i < 3; i++) {
        accel[i] += m->accel_noise * gauss(&m->rng);
        gyro[i] += m->gyro_bias[i] + m->gyro_noise * gauss(&m->rng);
    }
}

void imu_reference_init(imu_reference_t *r)
{
    r->angle[0] = r->angle[1] = 0.0f;
    r->mount_cos = 1.0f;
    r->mount_sin = 0.0f;
    r->seeded = 0;
}

void imu_reference_update(imu_reference_t *r, const float accel[3], const float gyro[3], float dt)
{
    float a[3] = { accel[0], r->mount_cos * accel[1] - r->mount_sin * accel[2], r->mount_sin * accel[1] + r->mount_cos * accel[2] };
    float w[3] = { gyro[0], r->mount_cos * gyro[1] - r->mount_sin * gyro[2], r->mount_sin * gyro[1] + r->mount_cos * gyro[2] };
    float norm = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
    if (norm < 0.1f * G) return;
    float roll = atan2f(a[0], a[1]);
    float pitch = atan2f(-a[2], sqrtf(a[0] * a[0] + a[1] * a[1]));
    if (!r->seeded) {
        r->angle[0] = roll;
        r->angle[1] = pitch;
        r->seeded = 1;
        return;
    }
    float p = r->angle[1] > 1.3f ? 1.3f : (r->angle[1] < -1.3f ? -1.3f : r->angle[1]);
    float sr = sinf(r->angle[0]), cr = cosf(r->angle[0]);
    r->angle[0] += dt * (w[2] + tanf(p) * (w[1] * cr + w[0] * sr));
    r->angle[1] += dt * (w[0] * cr - w[1] * sr);
    float dev = (norm - G) / (0.08f * G);
    float k = dt / (0.4f + dt) / (1.0f + dev * dev);
    float d = roll - r->angle[0];
    while (d > 3.14159265f) d -= 6.2831853f;
    while (d < -3.14159265f) d += 6.2831853f;
    r->angle[0] += k * d;
    r->angle[1] += k * (pitch - r->angle[1]);
}
