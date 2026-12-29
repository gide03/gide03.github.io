// Runs the control core without a page. Usage: node test/gimbal.mjs (or npm test -w virtual-gimbal)
import createEngine from '../engine.js';

const P = { kp: 0, ki: 1, kd: 2, rateKp: 3, torqueLimit: 4, delayMs: 5, enabled: 6, filter: 7, cfTau: 8, antiWindup: 9, mountPitch: 10, noise: 11 };
const S = { time: 0, handleRoll: 1, handlePitch: 2, camRoll: 3, camPitch: 4, estRoll: 5, estPitch: 6, accRoll: 7, accPitch: 8, gyroRoll: 9, gyroPitch: 10,
  torqueRoll: 13, overshoot: 19, settle: 20, rise: 21, sse: 22, biasRoll: 24, biasPitch: 25, peakTorque: 28 };
const RAD = Math.PI / 180, DEG = 180 / Math.PI;

const M = await createEngine();
const state = () => { const p = M._sim_state() >> 2; return M.HEAPF32.subarray(p, p + 29); };
let fails = 0;
const ok = (name, good, info = '') => { if (!good) fails++; console.log(good ? 'ok  ' : 'FAIL', name, info); };
const rms = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length);
const f = (v, n = 2) => v.toFixed(n);

function start(set = {}, seed = 7) {
  M._sim_init(seed);
  for (const [k, v] of Object.entries(set)) M._sim_set(P[k], v);
}
// A hand that carries the gimbal: slow sway, steps, and a little tremor.
const hand = t => [
  RAD * (12 * Math.sin(2 * Math.PI * 0.4 * t) + 4 * Math.sin(2 * Math.PI * 1.8 * t + 1) + 0.3 * Math.sin(2 * Math.PI * 7 * t)),
  RAD * (9 * Math.sin(2 * Math.PI * 0.3 * t + 2) + 3 * Math.sin(2 * Math.PI * 1.8 * t) + 0.3 * Math.sin(2 * Math.PI * 6 * t + 1))
];
// Pushes `seconds` of motion at `hz` samples per second; each() sees the state after every sample.
function run(seconds, motion = () => [0, 0], each = () => {}, hz = 60, t0 = 0) {
  const n = Math.round(seconds * hz);
  for (let i = 1; i <= n; i++) {
    const t = t0 + i / hz, [r, p] = motion(t);
    M._sim_push_truth(1 / hz, r, p);
    each(state(), t);
  }
  return t0 + seconds;
}
function step(set, size = 10, hz = 60) {
  start(set);
  run(2, undefined, undefined, hz);
  M._sim_step(size * RAD);
  let peak = 0;
  run(2.2, undefined, s => { peak = Math.max(peak, s[S.peakTorque]); }, hz);
  const s = state(), late = [];
  run(1, undefined, x => late.push(x[S.camRoll] * DEG), hz);
  return { overshoot: s[S.overshoot], settle: s[S.settle], rise: s[S.rise], sse: s[S.sse] * DEG, peak, swing: Math.max(...late) - Math.min(...late) };
}
const show = r => `overshoot ${f(r.overshoot, 1)} %, settling ${r.settle < 0 ? 'never' : f(r.settle * 1000, 0) + ' ms'}, rise ${f(r.rise * 1000, 0)} ms, error ${f(r.sse, 3)} deg`;

// 1. Step response with the default gains: 10 degrees on roll.
{
  const clean = step({ noise: 0 });
  ok('step, perfect sensor: overshoot < 10 %, settled (5 %) < 250 ms, error < 0.1 deg', clean.overshoot < 10 && clean.settle > 0 && clean.settle < 0.25 && clean.sse < 0.1, show(clean));
  const noisy = step({});
  ok('step, noisy sensor:   overshoot < 15 %, settled (5 %) < 800 ms, error < 0.5 deg', noisy.overshoot < 15 && noisy.settle > 0 && noisy.settle < 0.8 && noisy.sse < 0.5, show(noisy));
}

// 2. Stability with the default gains: a still handle for 20 s, both filters.
for (const filter of [0, 1]) {
  start({ filter });
  const early = [], late = [];
  run(20, undefined, (s, t) => { if (t > 2) (t < 11 ? early : late).push(s[S.camRoll] * DEG, s[S.camPitch] * DEG); });
  const swing = a => Math.max(...a) - Math.min(...a);
  ok(`stable at rest, ${filter ? 'Kalman' : 'complementary'}: camera within 1 deg, no growth`, Math.max(...late.map(Math.abs)) < 1 && swing(late) < 1.5 * swing(early) + 0.1,
    `max ${f(Math.max(...late.map(Math.abs)))} deg, swing ${f(swing(early))} then ${f(swing(late))} deg`);
}

// 3. Disturbance rejection: the hand moves, the camera should not.
{
  const result = {};
  for (const enabled of [1, 0]) {
    start({ enabled });
    const cam = [], handle = [], diff = [];
    run(12, hand, (s, t) => { if (t > 2) { cam.push(s[S.camRoll] * DEG, s[S.camPitch] * DEG); handle.push(s[S.handleRoll] * DEG, s[S.handlePitch] * DEG);
      diff.push((s[S.camRoll] - s[S.handleRoll]) * DEG, (s[S.camPitch] - s[S.handlePitch]) * DEG); } });
    result[enabled] = { cam: rms(cam), handle: rms(handle), diff: rms(diff) };
  }
  const on = result[1], off = result[0];
  ok('stabilisation on: camera moves less than 1/8 of the handle', on.cam < on.handle / 8, `handle ${f(on.handle)} deg rms, camera ${f(on.cam)} deg rms`);
  ok('stabilisation off: camera follows the handle within 1 deg rms', off.diff < 1 && off.cam > 0.8 * off.handle, `camera ${f(off.cam)} deg rms, camera minus handle ${f(off.diff)} deg rms`);
}

// 4. Too much gain or too much delay makes it oscillate.
{
  const kp = step({ noise: 0, kp: 120 }), delay = step({ noise: 0, delayMs: 25 });
  ok('Kp 120 oscillates (default 20)', kp.settle < 0 && kp.swing > 5, `swing ${f(kp.swing, 1)} deg after 2 s`);
  ok('delay 25 ms oscillates (default 8 ms)', delay.settle < 0 && delay.swing > 3, `swing ${f(delay.swing, 1)} deg after 2 s`);
}

// 5. Torque limit: the command never exceeds it, and a lower limit gives a slower response.
{
  const normal = step({ noise: 0 }, 40), weak = step({ noise: 0, torqueLimit: 0.05 }, 40);
  ok('torque stays within the limit', normal.peak <= 0.3001 && weak.peak <= 0.0501 && normal.peak > 0.29, `peak ${f(normal.peak, 3)} N m (limit 0.3), ${f(weak.peak, 3)} N m (limit 0.05)`);
  ok('a lower torque limit slows the rise', weak.rise > 1.5 * normal.rise, `rise ${f(normal.rise * 1000, 0)} ms, then ${f(weak.rise * 1000, 0)} ms`);
}

// 6. Anti-windup: a large step that keeps the motor at its limit.
{
  const set = { noise: 0, torqueLimit: 0.03, ki: 150 };
  const withAw = step(set, 45), without = step({ ...set, antiWindup: 0 }, 45);
  ok('anti-windup limits the overshoot after saturation', withAw.overshoot < 20 && without.overshoot > withAw.overshoot + 15, `with ${f(withAw.overshoot, 1)} %, without ${f(without.overshoot, 1)} %`);
}

// 7. Filter: tracks a known motion although the accelerometer is noisy and the gyro has a bias.
{
  const err = {};
  for (const filter of [0, 1]) {
    start({ filter });
    const est = [], acc = [];
    let gyroDrift = 0, bias = [0, 0];
    run(30, hand, (s, t) => {
      if (t < 15) return;   // let the Kalman filter find the bias
      est.push((s[S.estRoll] - s[S.handleRoll]) * DEG, (s[S.estPitch] - s[S.handlePitch]) * DEG);
      acc.push((s[S.accRoll] - s[S.handleRoll]) * DEG, (s[S.accPitch] - s[S.handlePitch]) * DEG);
      gyroDrift = Math.max(gyroDrift, Math.abs(s[S.gyroRoll] - s[S.handleRoll]) * DEG);
      bias = [s[S.biasRoll], s[S.biasPitch]];
    });
    err[filter] = { est: rms(est), acc: rms(acc), gyroDrift, bias };
  }
  const cf = err[0], kf = err[1];
  ok('complementary filter: error < 1 deg rms and under half of the accelerometer alone', cf.est < 1 && cf.est < cf.acc / 2, `filter ${f(cf.est)} deg rms, accelerometer ${f(cf.acc)} deg rms`);
  ok('Kalman filter: error < 0.6 deg rms and under half of the accelerometer alone', kf.est < 0.6 && kf.est < kf.acc / 2, `filter ${f(kf.est)} deg rms, accelerometer ${f(kf.acc)} deg rms`);
  ok('gyro alone drifts by more than 3 deg within 10 s', cf.gyroDrift > 3, `${f(cf.gyroDrift, 1)} deg`);
  ok('Kalman filter finds the gyro bias (true: roll 0.012, pitch -0.008 rad/s)', Math.abs(kf.bias[0] - 0.012) < 0.004 && Math.abs(kf.bias[1] + 0.008) < 0.004, `roll ${f(kf.bias[0], 4)}, pitch ${f(kf.bias[1], 4)} rad/s`);
}

// 8. Sample timing: the same motion, delivered at other rates and with jitter, gives the same result.
{
  const rates = {};
  for (const hz of [30, 60, 120]) rates[hz] = step({ noise: 0 }, 10, hz);
  const os = Object.values(rates).map(r => r.overshoot), st = Object.values(rates).map(r => r.settle);
  ok('step response equal at 30, 60 and 120 samples per second', Math.max(...os) - Math.min(...os) < 0.5 && Math.max(...st) - Math.min(...st) < 0.011,
    Object.entries(rates).map(([hz, r]) => `${hz} Hz: ${f(r.overshoot, 2)} %, ${f(r.settle * 1000, 0)} ms`).join('; '));

  // Jittered sample times, as a phone gives them. The page may hand over one sample per frame or
  // several at once; the engine must not care. Also checks that no time is lost between samples.
  let seed = 12345;
  const rand = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const samples = [];
  for (let t = 0; t < 8;) { const dt = 1 / 60 + (rand() - 0.5) * 0.012; t += dt; samples.push([dt, ...hand(t)]); }
  const total = samples.reduce((s, x) => s + x[0], 0);
  const play = group => {
    start({});
    const out = [];
    for (let i = 0; i < samples.length; i += group) {
      for (const [dt, r, p] of samples.slice(i, i + group)) M._sim_push_truth(dt, r, p);
      if (group === 1) state();   // a page that reads after every sample
    }
    const s = state();
    return [s[S.time], s[S.camRoll], s[S.camPitch], s[S.estRoll], s[S.torqueRoll]];
  };
  const a = play(1), b = play(3), c = play(7);
  ok('same result whether samples arrive one, three or seven per frame', a.every((v, i) => v === b[i] && v === c[i]), `camera roll ${f(a[1] * DEG, 4)} deg in all three`);
  ok('simulated time equals the sum of the sample intervals', Math.abs(a[0] - total) < 0.0011, `${f(a[0], 4)} s of ${f(total, 4)} s`);

  const rmsAt = hz => { start({}); const cam = []; run(10, hand, (s, t) => { if (t > 2) cam.push(s[S.camRoll] * DEG); }, hz); return rms(cam); };
  const r30 = rmsAt(30), r60 = rmsAt(60), r120 = rmsAt(120);
  console.log(`     camera roll with a moving hand: ${f(r30)} deg rms at 30 Hz, ${f(r60)} at 60 Hz, ${f(r120)} at 120 Hz`);
}

console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
