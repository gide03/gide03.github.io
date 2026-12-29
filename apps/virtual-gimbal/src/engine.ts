// The control core and the plant, compiled from C. This file only names its numbers.
import createEngine from '../engine.js';

/** Settings, in the order of the enum in sim/sim.c. */
export const P = { kp: 0, ki: 1, kd: 2, rateKp: 3, torqueLimit: 4, delayMs: 5, enabled: 6, filter: 7, cfTau: 8, antiWindup: 9, mountPitch: 10, noise: 11 } as const;

/** State, in the order of the enum in sim/sim.c. Angles in rad. */
export const S = {
  time: 0, handleRoll: 1, handlePitch: 2, camRoll: 3, camPitch: 4, estRoll: 5, estPitch: 6, accRoll: 7, accPitch: 8, gyroRoll: 9, gyroPitch: 10,
  jointRoll: 11, jointPitch: 12, torqueRoll: 13, torquePitch: 14, targetRoll: 15, targetPitch: 16,
  scopeState: 17, scopeN: 18, overshoot: 19, settle: 20, rise: 21, sse: 22, step: 23, biasRoll: 24, biasPitch: 25, saturated: 26, hasTruth: 27, peakTorque: 28
} as const;
const STATE_SIZE = 29;

export interface Engine {
  /** Live view of the state; valid until the next call into the engine. Index with S. */
  state(): Float32Array;
  /** The recorded step response, as a fraction of the step. */
  scope(): Float32Array;
  scopeDt: number;
  set(id: number, value: number): void;
  get(id: number): number;
  /** Steps the roll target and records the response. */
  step(target: number): void;
  /** Moves the roll target without recording. */
  target(target: number): void;
  pushImu(dt: number, ax: number, ay: number, az: number, gx: number, gy: number, gz: number): void;
  pushTruth(dt: number, roll: number, pitch: number): void;
  reset(seed: number): void;
}

export async function loadEngine(): Promise<Engine> {
  const m = await createEngine();
  m._sim_init(7);
  const size = m._sim_scope_size();
  return {
    // The views are made on every call because the WebAssembly memory may move when it grows.
    state: () => { const p = m._sim_state() >> 2; return m.HEAPF32.subarray(p, p + STATE_SIZE); },
    scope: () => { const p = m._sim_scope() >> 2; return m.HEAPF32.subarray(p, p + size); },
    scopeDt: m._sim_scope_dt(),
    set: (id, value) => m._sim_set(id, value),
    get: id => m._sim_get(id),
    step: target => m._sim_step(target),
    target: target => m._sim_target(target),
    pushImu: (dt, ax, ay, az, gx, gy, gz) => m._sim_push_imu(dt, ax, ay, az, gx, gy, gz),
    pushTruth: (dt, roll, pitch) => m._sim_push_truth(dt, roll, pitch),
    reset: seed => m._sim_init(seed)
  };
}
