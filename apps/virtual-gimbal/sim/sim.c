/* Everything around the firmware: the plant, the sensor model, the fixed time step and the
 * measurements the page shows. The firmware in ../firmware knows nothing of this file.
 *
 * Time. The control loop and the plant run at GIMBAL_TICK_HZ. Sensor samples come at about
 * 60 Hz with jitter, each with the time since the one before. A sample closes an interval: the
 * simulator then runs every tick that falls into it. During the interval the firmware holds the
 * sample from its start, and the handle moves in a straight line from one sample to the next.
 * The result depends on the samples and their times only, not on when the page delivers them. */
#include <emscripten/emscripten.h>
#include <math.h>
#include <stdint.h>

#include "gimbal.h"
#include "imu.h"
#include "plant.h"

#define H GIMBAL_TICK_S
#define ENCODER_STEP (6.2831853f / 65536.0f)    /* 16-bit encoder */

enum {  /* sim_set / sim_get */
    P_KP, P_KI, P_KD, P_RATE_KP, P_TORQUE_LIMIT, P_DELAY_MS, P_ENABLED, P_FILTER, P_CF_TAU,
    P_ANTI_WINDUP, P_MOUNT_PITCH, P_NOISE, P_COUNT
};

enum {  /* sim_state */
    S_TIME, S_HANDLE_ROLL, S_HANDLE_PITCH, S_CAM_ROLL, S_CAM_PITCH, S_EST_ROLL, S_EST_PITCH,
    S_ACC_ROLL, S_ACC_PITCH, S_GYRO_ROLL, S_GYRO_PITCH, S_JOINT_ROLL, S_JOINT_PITCH,
    S_TORQUE_ROLL, S_TORQUE_PITCH, S_TARGET_ROLL, S_TARGET_PITCH,
    S_SCOPE_STATE, S_SCOPE_N, S_OVERSHOOT, S_SETTLE, S_RISE, S_SSE, S_STEP,
    S_BIAS_ROLL, S_BIAS_PITCH, S_SATURATED, S_HAS_TRUTH, S_PEAK_TORQUE, S_COUNT
};

#define SCOPE_N 400
#define SCOPE_DIV 5             /* one point every 5 ticks: 200 Hz, 2 s */
#define SCOPE_BAND 0.05f        /* settled = inside 5 % of the step */

static gimbal_t g;
static plant_t plant[2];
static imu_model_t model;
static imu_reference_t reference;

static float param[P_COUNT];
static float state[S_COUNT];
static float scope[SCOPE_N];

static double t_sample, t_tick;     /* time of the last sample and of the last tick, s */
static float truth[2];              /* handle at the last sample */
static float held_accel[3], held_gyro[3];
static int have_sample;
static float gyro_only[2];
static double gyro_only_since;
static float peak_torque;

static int scope_state, scope_n, scope_div;
static float scope_from, scope_step;

static void scope_measure(void)
{
    float peak = 0.0f;
    int last_out = -1, t10 = -1, t90 = -1;
    for (int i = 0; i < scope_n; i++) {
        float y = scope[i];
        if (y > peak) peak = y;
        if (fabsf(y - 1.0f) > SCOPE_BAND) last_out = i;
        if (t10 < 0 && y >= 0.1f) t10 = i;
        if (t90 < 0 && y >= 0.9f) t90 = i;
    }
    const float dt = SCOPE_DIV * H;
    float tail = 0.0f;
    int n = 0;
    for (int i = scope_n - 50; i < scope_n; i++) if (i >= 0) { tail += scope[i]; n++; }
    state[S_OVERSHOOT] = peak > 1.0f ? (peak - 1.0f) * 100.0f : 0.0f;
    /* Not settled when the response is still outside the band in the last 0.1 s. */
    state[S_SETTLE] = last_out >= scope_n - 20 ? -1.0f : (float)(last_out + 1) * dt;
    state[S_RISE] = t10 >= 0 && t90 >= 0 ? (float)(t90 - t10) * dt : -1.0f;
    state[S_SSE] = n ? fabsf((tail / (float)n - 1.0f) * scope_step) : 0.0f;
}

static void apply_params(void)
{
    gimbal_set_angle_gains(&g, param[P_KP], param[P_KI], param[P_KD]);
    gimbal_set_rate_gain(&g, param[P_RATE_KP]);
    gimbal_set_limits(&g, param[P_TORQUE_LIMIT], g.rate_limit);
    gimbal_set_anti_windup(&g, param[P_ANTI_WINDUP] != 0.0f);
    gimbal_enable(&g, param[P_ENABLED] != 0.0f);
    fusion_set_mode(&g.fusion, param[P_FILTER] != 0.0f ? FUSION_KALMAN : FUSION_COMPLEMENTARY);
    g.fusion.tau = param[P_CF_TAU];
    int ticks = (int)(param[P_DELAY_MS] * 1e-3f * GIMBAL_TICK_HZ + 0.5f);
    plant[0].delay = plant[1].delay = ticks;
}

EMSCRIPTEN_KEEPALIVE void sim_init(uint32_t seed)
{
    gimbal_init(&g);
    plant_init(&plant[0]);
    plant_init(&plant[1]);
    imu_model_init(&model, seed);
    imu_reference_init(&reference);

    param[P_KP] = g.angle_pid[0].kp;
    param[P_KI] = g.angle_pid[0].ki;
    param[P_KD] = g.angle_pid[0].kd;
    param[P_RATE_KP] = g.rate_pid[0].kp;
    param[P_TORQUE_LIMIT] = g.torque_limit;
    param[P_DELAY_MS] = (float)plant[0].delay * 1e3f / GIMBAL_TICK_HZ;
    param[P_ENABLED] = 1.0f;
    param[P_FILTER] = 0.0f;
    param[P_CF_TAU] = g.fusion.tau;
    param[P_ANTI_WINDUP] = 1.0f;
    param[P_MOUNT_PITCH] = 0.0f;
    param[P_NOISE] = 1.0f;

    for (int i = 0; i < S_COUNT; i++) state[i] = 0.0f;
    for (int i = 0; i < SCOPE_N; i++) scope[i] = 0.0f;
    t_sample = t_tick = 0.0;
    truth[0] = truth[1] = 0.0f;
    have_sample = 0;
    gyro_only[0] = gyro_only[1] = 0.0f;
    gyro_only_since = 0.0;
    peak_torque = 0.0f;
    scope_state = scope_n = scope_div = 0;
    scope_from = scope_step = 0.0f;
}

EMSCRIPTEN_KEEPALIVE void sim_set(int id, float value)
{
    if (id < 0 || id >= P_COUNT) return;
    param[id] = value;
    if (id == P_MOUNT_PITCH) {
        fusion_set_mount_pitch(&g.fusion, value);
        reference.mount_cos = cosf(value);
        reference.mount_sin = sinf(value);
        reference.seeded = 0;
        have_sample = 0;
    }
    apply_params();
}

EMSCRIPTEN_KEEPALIVE float sim_get(int id)
{
    return id >= 0 && id < P_COUNT ? param[id] : 0.0f;
}

/* Commands a step of the roll target and records the response. */
EMSCRIPTEN_KEEPALIVE void sim_step(float target)
{
    /* Measured against the change of the target, so a constant error of the angle estimate does
     * not count as an error of the control loop. */
    scope_from = plant[ROLL].angle;
    scope_step = target - g.target[ROLL];
    g.target[ROLL] = target;
    if (fabsf(scope_step) < 1e-4f) return;
    scope_state = 1;
    scope_n = scope_div = 0;
    state[S_OVERSHOOT] = state[S_SSE] = 0.0f;
    state[S_SETTLE] = state[S_RISE] = -1.0f;
}

/* Moves the roll target without recording. */
EMSCRIPTEN_KEEPALIVE void sim_target(float target)
{
    g.target[ROLL] = target;
}

static void tick(const float handle[2], const float handle_rate[2])
{
    float joint[2], torque[2];
    for (int i = 0; i < 2; i++)
        joint[i] = roundf((plant[i].angle - handle[i]) / ENCODER_STEP) * ENCODER_STEP;
    gimbal_tick(&g, joint, torque);
    for (int i = 0; i < 2; i++) {
        plant_step(&plant[i], torque[i], handle[i], handle_rate[i], !g.enabled, H);
        if (fabsf(torque[i]) > peak_torque) peak_torque = fabsf(torque[i]);
        gyro_only[i] += g.fusion.rate_raw[i] * H;
    }
    if (scope_state == 1 && ++scope_div >= SCOPE_DIV) {
        scope_div = 0;
        scope[scope_n++] = (plant[ROLL].angle - scope_from) / scope_step;
        if (scope_n >= SCOPE_N) {
            scope_state = 2;
            scope_measure();
        }
    }
}

static void publish(const float handle[2], int has_truth)
{
    state[S_TIME] = (float)t_tick;
    for (int i = 0; i < 2; i++) {
        state[S_HANDLE_ROLL + i] = handle[i];
        state[S_CAM_ROLL + i] = plant[i].angle;
        state[S_EST_ROLL + i] = g.fusion.angle[i];
        state[S_ACC_ROLL + i] = g.fusion.accel_angle[i];
        state[S_GYRO_ROLL + i] = gyro_only[i];
        state[S_JOINT_ROLL + i] = plant[i].angle - handle[i];
        state[S_TORQUE_ROLL + i] = plant[i].torque;
        state[S_TARGET_ROLL + i] = g.target[i];
        state[S_BIAS_ROLL + i] = g.fusion.kf[i].bias;
    }
    state[S_SCOPE_STATE] = (float)scope_state;
    state[S_SCOPE_N] = (float)scope_n;
    state[S_STEP] = scope_step;
    state[S_SATURATED] = (float)(g.saturated[0] != 0 || g.saturated[1] != 0);
    state[S_HAS_TRUTH] = (float)has_truth;
    state[S_PEAK_TORQUE] = peak_torque;
    peak_torque = 0.0f;
}

/* Runs the ticks of the interval that this sample closes, then hands the sample to the firmware. */
static void advance(float dt, const float to[2], const float accel[3], const float gyro[3], int has_truth)
{
    if (!(dt > 1e-4f)) dt = 1e-4f;
    if (dt > 0.1f) dt = 0.1f;
    double t_end = t_sample + (double)dt;
    float rate[2] = { 0.0f, 0.0f };
    if (have_sample) {
        rate[0] = (to[0] - truth[0]) / dt;
        rate[1] = (to[1] - truth[1]) / dt;
        while (t_tick + (double)H <= t_end) {
            t_tick += (double)H;
            float s = (float)(t_tick - t_sample) / dt;
            float handle[2] = { truth[0] + s * (to[0] - truth[0]), truth[1] + s * (to[1] - truth[1]) };
            tick(handle, rate);
        }
    } else {
        /* First sample: put the camera where the handle is and start the clock here. */
        t_tick = t_end;
        for (int i = 0; i < 2; i++) {
            plant[i].angle = to[i];
            plant[i].rate = 0.0f;
        }
    }
    t_sample = t_end;
    truth[0] = to[0];
    truth[1] = to[1];
    for (int i = 0; i < 3; i++) {
        held_accel[i] = accel[i];
        held_gyro[i] = gyro[i];
    }
    gimbal_imu(&g, accel, gyro, dt);
    /* The gyro-only trace drifts away for good, so it starts again from the estimate now and then. */
    if (!have_sample || t_sample - gyro_only_since > 10.0) {
        gyro_only[0] = g.fusion.angle[0];
        gyro_only[1] = g.fusion.angle[1];
        gyro_only_since = t_sample;
    }
    have_sample = 1;
    publish(to, has_truth);
}

/* A sample from a real sensor. accel in m/s^2 with +g on the axis that points up, gyro in rad/s. */
EMSCRIPTEN_KEEPALIVE void sim_push_imu(float dt, float ax, float ay, float az, float gx, float gy, float gz)
{
    float accel[3] = { ax, ay, az }, gyro[3] = { gx, gy, gz };
    imu_reference_update(&reference, accel, gyro, dt);
    advance(dt, reference.angle, accel, gyro, 0);
}

/* A known handle angle. The simulator makes the sensor sample that belongs to it. */
EMSCRIPTEN_KEEPALIVE void sim_push_truth(float dt, float roll, float pitch)
{
    float to[2] = { roll, pitch }, accel[3], gyro[3];
    if (!(dt > 1e-4f)) dt = 1e-4f;
    if (dt > 0.1f) dt = 0.1f;
    float noise = param[P_NOISE];
    imu_model_t quiet = model;
    imu_model_sample(&model, have_sample ? truth : to, to, dt, accel, gyro);
    if (noise != 1.0f) {
        /* Same motion without noise and bias, then mix: P_NOISE 0 gives a perfect sensor. */
        float a0[3], g0[3];
        quiet.accel_noise = quiet.gyro_noise = 0.0f;
        quiet.gyro_bias[0] = quiet.gyro_bias[1] = quiet.gyro_bias[2] = 0.0f;
        imu_model_sample(&quiet, have_sample ? truth : to, to, dt, a0, g0);
        for (int i = 0; i < 3; i++) {
            accel[i] = a0[i] + noise * (accel[i] - a0[i]);
            gyro[i] = g0[i] + noise * (gyro[i] - g0[i]);
        }
    }
    advance(dt, to, accel, gyro, 1);
}

EMSCRIPTEN_KEEPALIVE float *sim_state(void) { return state; }
EMSCRIPTEN_KEEPALIVE float *sim_scope(void) { return scope; }
EMSCRIPTEN_KEEPALIVE int sim_scope_size(void) { return SCOPE_N; }
EMSCRIPTEN_KEEPALIVE float sim_scope_dt(void) { return SCOPE_DIV * H; }
EMSCRIPTEN_KEEPALIVE float sim_last_gyro(int i) { return i >= 0 && i < 3 ? held_gyro[i] : 0.0f; }
EMSCRIPTEN_KEEPALIVE float sim_last_accel(int i) { return i >= 0 && i < 3 ? held_accel[i] : 0.0f; }
