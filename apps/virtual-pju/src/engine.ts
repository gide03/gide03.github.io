// The firmware and the simulator, compiled to WebAssembly in public/engine.js (see build.sh).
// engine.js is a classic script that defines the global createEngine, so it is loaded with a script tag.

export type FrameHandler = (src: number, dst: number, type: number, bytes: Uint8Array) => void;

/** The functions that sim/sim.c exports. */
export interface Engine {
  HEAP32: Int32Array;
  _sim_init(seed: number, startHour: number): void;
  _sim_run(ms: number): void;
  _sim_hour(hour: number): void;
  _sim_clock(): number;
  _sim_lux(): number;
  _sim_nodes(): number;
  _sim_x(i: number): number;
  _sim_y(i: number): number;
  _sim_power(i: number, on: number): void;
  _sim_fault(i: number, kind: number): void;
  _sim_repair(i: number): void;
  _sim_mode(i: number, mode: number, minutes: number): void;
  _sim_saving(i: number, from: number, to: number): void;
  _sim_view(i: number): number;
  _sim_signal(i: number, other: number): number;
}

type CreateEngine = (options: { onFrame: FrameHandler }) => Promise<Engine>;
declare global {
  var createEngine: CreateEngine | undefined;
}

function loadScript(src: string) {
  return new Promise<void>((done, fail) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => done();
    s.onerror = () => fail(new Error('Could not load ' + src));
    document.head.append(s);
  });
}

export async function loadEngine(onFrame: FrameHandler): Promise<Engine> {
  if (!globalThis.createEngine) await loadScript(import.meta.env.BASE_URL + 'engine.js');   // relative to the page
  if (!globalThis.createEngine) throw new Error('engine.js did not define createEngine');
  return globalThis.createEngine({ onFrame });
}

/** One pole. Fields up to `burning` are the pole itself, the rest is what the gateway last heard or sent. */
export interface View {
  powered: number; lamp: number; parent: number; cost: number; hops: number;
  fault: number; burning: number;
  heard: number; age: number; closed: number; alarms: number; rssi: number;
  lux: number; volt: number; amp: number; watt: number; wh: number; minutes: number;
  command: number; tries: number; mode: number; saving: number; wanted: number;
}

const VIEW = 28;
export function look(M: Engine, i: number): View {
  const p = M._sim_view(i) >> 2, a = M.HEAP32.subarray(p, p + VIEW);
  return { powered:a[0], lamp:a[1], parent:a[2], cost:a[3], hops:a[4], heard:a[7], age:a[8], closed:a[10] & 1, alarms:a[10] >> 1, fault:a[20], burning:a[21], rssi:a[12],
    lux:a[13], volt:a[14] / 10, amp:a[15] / 1000, watt:a[16] / 10, wh:a[17], minutes:a[18],
    command:a[22], tries:a[23], mode:a[24] & 3, saving:a[24] & 4, wanted:a[25] };
}
