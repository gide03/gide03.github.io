// Types for engine.js, which build.sh makes from firmware/ and sim/.
export interface EngineModule {
  HEAPF32: Float32Array;
  _sim_init(seed: number): void;
  _sim_set(id: number, value: number): void;
  _sim_get(id: number): number;
  _sim_step(target: number): void;
  _sim_target(target: number): void;
  _sim_push_imu(dt: number, ax: number, ay: number, az: number, gx: number, gy: number, gz: number): void;
  _sim_push_truth(dt: number, roll: number, pitch: number): void;
  _sim_state(): number;
  _sim_scope(): number;
  _sim_scope_size(): number;
  _sim_scope_dt(): number;
}
export default function createEngine(): Promise<EngineModule>;
