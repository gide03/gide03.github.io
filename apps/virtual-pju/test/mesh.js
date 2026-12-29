// Runs the firmware without a page, against the engine the page uses. Usage: npm test -w virtual-pju, or node test/mesh.js
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// engine.js is a classic script for the page. Here it runs the way Node runs a CommonJS module.
const file = fileURLToPath(new URL('../public/engine.js', import.meta.url));
const loaded = { exports:{} };
new Function('module', 'exports', 'require', '__filename', '__dirname', readFileSync(file, 'utf8'))(loaded, loaded.exports, createRequire(file), file, dirname(file));
const createEngine = loaded.exports;
const V = { powered:0, lamp:1, parent:2, cost:3, hops:4, valid:7, age:8, flags:10, lux:13, watt:16, wh:17, minutes:18, fault:20, command:22, tries:23, state:24, clock:26 };
let fails = 0;
const ok = (name, good, info = '') => { if (!good) fails++; console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : JSON.stringify(info)); };

(async () => {
  let frames = 0;
  const M = await createEngine({ onFrame:() => frames++ }), N = M._sim_nodes();
  const view = i => { const p = M._sim_view(i) >> 2, a = M.HEAP32.subarray(p, p + 28); return Object.fromEntries(Object.entries(V).map(([k, n]) => [k, a[n]])); };
  const poles = [...Array(N - 1).keys()].map(i => i + 1);
  const route = i => { const r = []; for (; i > 0 && r.length <= N; i = view(i).parent) r.push(i); return i === 0 ? r : null; };
  const cut = () => poles.filter(i => view(i).powered && !route(i));
  // Runs until every powered pole has a route; checks each step for loops.
  let loops = 0;
  const settle = max => {
    for (let s = 0; s <= max; s++) {
      if (!cut().length) return s;
      M._sim_run(1000);
      for (const i of poles) { let n = 0, k = i; while (k > 0 && ++n <= N) k = view(k).parent; if (n > N) loops++; }
    }
    return Infinity;
  };
  const worst = { form:0, heal:0, back:0 };
  for (const seed of [7, 1, 2, 3, 4]) {
    M._sim_init(seed, 12);
    const form = settle(300);
    worst.form = Math.max(worst.form, form);
    M._sim_run(240000);
    const stale = poles.filter(i => !view(i).valid || view(i).age > 300000);
    ok(`seed ${seed}: network forms in ${form} s and everyone reports`, form < 90 && !stale.length, stale);
    for (const i of poles) {
      M._sim_power(i, 0); M._sim_run(60000);
      const heal = settle(200);
      if (heal === Infinity) ok(`seed ${seed}: heals without pole ${i}`, false, cut());
      worst.heal = Math.max(worst.heal, heal + 60);
      M._sim_power(i, 1); const back = settle(200); worst.back = Math.max(worst.back, back);
      if (back === Infinity) ok(`seed ${seed}: pole ${i} returns`, false);
    }
  }
  ok('any single pole can fail', worst.heal < 200 && worst.back < 60, worst); console.log(worst);
  ok('no routing loops', loops === 0, loops);

  M._sim_init(7, 12); M._sim_run(300000);
  ok('lamps off at noon', poles.every(i => !view(i).lamp && view(i).watt === 0));
  const before = poles.map(i => view(i));
  M._sim_hour(20); M._sim_run(50000); ok('the light delay holds', poles.every(i => !view(i).lamp));
  M._sim_run(100000); ok('lamps on at night', poles.every(i => view(i).lamp), poles.filter(i => !view(i).lamp));
  M._sim_run(3600000 - 150000);
  ok('metering: one hour is about 90 Wh and 58 minutes', poles.every((i, n) => { const v = view(i), e = v.wh - before[n].wh, t = v.minutes - before[n].minutes; return e > 78 && e < 95 && t >= 54 && t <= 59; }), poles.map((i, n) => [view(i).wh - before[n].wh, view(i).minutes - before[n].minutes]));
  let flips = 0, last = poles.map(i => view(i).lamp);
  for (let h = 0; h < 24 * 60; h++) { M._sim_run(60000); poles.forEach((i, n) => { const l = view(i).lamp; if (l !== last[n]) { flips++; last[n] = l; } }); }
  ok('one day: each lamp switches off once and on once', flips === 2 * poles.length, flips);
  const v = view(5); M._sim_power(5, 0); M._sim_run(1000); M._sim_power(5, 1); M._sim_run(240000);
  ok('counters survive a power cut', v.minutes - view(5).minutes <= 16 && view(5).minutes >= v.minutes - 16 && view(5).wh > v.wh - 30, [v, view(5)]);
  M._sim_power(5, 0); M._sim_run(600000); ok('the gateway notices silence', view(5).age > 300000, view(5).age);

  // Faults. Alarm bits follow the contactor bit in the flags.
  const OUT = 1, WEAK = 2, STUCK = 4, SENSOR = 8, OLD = 16, alarms = i => view(i).flags >> 1, HOUR = 3600000;
  const others = i => poles.filter(k => k !== i && alarms(k) & ~OLD);
  const start = h => { M._sim_init(7, h); M._sim_run(HOUR); };
  start(12);
  let wrong = 0; for (let m = 0; m < 48 * 60; m++) { M._sim_run(60000); if (others(0).length) wrong++; }
  ok('two days without a false alarm', wrong === 0, wrong);
  ok('the old lamp is reported', alarms(21) === OLD, alarms(21));
  M._sim_repair(21); M._sim_run(300000); ok('a new lamp starts at zero hours', alarms(21) === 0 && view(21).minutes < 10, view(21));
  const missed = { out:[], weak:[], stuck:[], dark:[], bright:[], spread:[], cleared:[] };
  let slow = 0, times = [];
  const wait = i => { let m = 5; for (; m < 80 && !(alarms(i) & SENSOR); m++) M._sim_run(60000); times.push(m); slow = Math.max(slow, m); M._sim_run(300000); };
  start(20);
  for (const i of poles) for (const [kind, bit, list] of [[1, OUT, 'out'], [2, WEAK, 'weak']]) {
    M._sim_fault(i, kind); M._sim_run(240000);
    if ((alarms(i) & ~OLD) !== bit) missed[list].push([i, alarms(i)]);
    M._sim_repair(i); M._sim_run(240000); if (alarms(i) & ~OLD) missed.cleared.push(i);
    M._sim_hour(20);
  }
  for (const seed of [7, 1, 2, 3]) for (const i of poles) {   // a covered sensor and a stuck contactor by day, a blinded sensor by night
    M._sim_init(seed, 11); M._sim_run(300000);
    M._sim_fault(i, 3); M._sim_run(240000); if (alarms(i) !== STUCK) missed.stuck.push([i, alarms(i)]);
    M._sim_repair(i); M._sim_run(240000);
    M._sim_fault(i, 4); M._sim_run(300000); const lit = view(i).lamp;
    wait(i); if (!lit || alarms(i) !== SENSOR || view(i).lamp) missed.dark.push([seed, i, lit, alarms(i), view(i).lamp]);
    if (others(i).length) missed.spread.push([i, others(i)]);
    M._sim_repair(i); M._sim_hour(20); M._sim_run(300000);
    M._sim_fault(i, 5); M._sim_run(300000); const off = !view(i).lamp;
    wait(i); if (!off || (alarms(i) & ~OLD) !== SENSOR || !view(i).lamp) missed.bright.push([seed, i, off, alarms(i), view(i).lamp]);
  }
  for (const [k, l] of Object.entries(missed)) ok('faults on every pole: ' + k, !l.length, l);
  console.log('minutes to find a broken light sensor: median', times.sort((a, b) => a - b)[times.length >> 1], 'worst', slow);
  start(11); M._sim_fault(8, 1); M._sim_run(HOUR); ok('a dead lamp cannot be seen at noon', alarms(8) === 0);
  M._sim_hour(19); M._sim_run(300000); ok('and is reported in the evening', alarms(8) === OUT);
  M._sim_hour(9); M._sim_run(600000); ok('the alarm stays during the day', alarms(8) === OUT, alarms(8));
  start(11); M._sim_fault(8, 4); let bad = 0;   // a covered sensor must stay an alarm, also at night
  M._sim_run(HOUR); for (let m = 0; m < 47 * 60; m++) { M._sim_run(60000); const h = M._sim_clock(); if (!(alarms(8) & SENSOR) || (view(8).lamp && h > 7 && h < 17) || (!view(8).lamp && (h > 19 || h < 5))) bad++; }
  ok('a pole with a covered sensor follows its neighbours for two days', bad === 0, bad);

  // Commands
  const AUTO = 0, ON = 1, OFF = 2, WAITING = 1, DONE = 2, FAILED = 3, LATER = 60000;
  let took = [], unconfirmed = [], wrongLamp = [];
  for (const seed of [7, 1, 2, 3]) {
    M._sim_init(seed, 21); M._sim_run(300000);
    for (const i of poles) for (const mode of [OFF, AUTO]) {
      M._sim_mode(i, mode, 60);
      let s = 0; while (view(i).command === WAITING && s < 300) { M._sim_run(1000); s++; }
      took.push(s); if (view(i).command !== DONE) unconfirmed.push([seed, i, mode]);
      M._sim_run(5000); if (view(i).lamp !== (mode === OFF ? 0 : 1)) wrongLamp.push([seed, i, mode]);
    }
  }
  took.sort((a, b) => a - b);
  ok('every pole obeys and confirms', !unconfirmed.length && !wrongLamp.length, [unconfirmed, wrongLamp]);
  console.log('seconds until a command is confirmed: median', took[took.length >> 1], '99%', took[Math.floor(took.length * .99)], 'worst', took.at(-1));
  M._sim_init(7, 12); M._sim_run(300000);
  poles.forEach(i => M._sim_mode(i, ON, 60)); M._sim_run(120000);
  ok('all lamps at once, by day', poles.every(i => view(i).lamp && view(i).command === DONE), poles.map(i => view(i).command));
  M._sim_run(50 * 60000); ok('still on after 52 minutes', poles.every(i => view(i).lamp));
  M._sim_run(12 * 60000); ok('back to automatic after 60 minutes', poles.every(i => !view(i).lamp && (view(i).state & 3) === AUTO));
  M._sim_mode(9, ON, 60); M._sim_run(300); M._sim_mode(9, OFF, 60); M._sim_run(LATER); ok('the last command wins', !view(9).lamp && (view(9).state & 3) === OFF && view(9).command === DONE);
  M._sim_mode(9, AUTO, 0); M._sim_run(LATER);
  // a relay on the way dies just before the command
  const relay = route(24)[1]; M._sim_power(relay, 0); M._sim_mode(24, ON, 60); let s = 0; while (view(24).command === WAITING && s < 400) { M._sim_run(1000); s++; }
  ok('a command finds a new way round a dead pole', view(24).command === DONE && view(24).lamp, [relay, s, view(24)]); console.log('  after', s, 's');
  M._sim_power(relay, 1); M._sim_mode(24, AUTO, 0);
  M._sim_power(5, 0); M._sim_saving(5, 0, 270); M._sim_mode(5, ON, 60); M._sim_run(240000); ok('no power: the command fails', view(5).command === FAILED, view(5));
  M._sim_power(5, 1); M._sim_run(120000); ok('back again: settings are sent, the old lamp command is not', view(5).command === DONE && !view(5).lamp, view(5));
  M._sim_power(5, 0); M._sim_run(1000); M._sim_power(5, 1);
  // night saving on the even poles
  poles.filter(i => i % 2 === 0).forEach(i => M._sim_saving(i, 0, 270)); M._sim_run(120000);
  const lamps = () => [0, 1].map(r => poles.filter(i => i % 2 === r && view(i).lamp).length).join('/');
  M._sim_hour(23.5); M._sim_run(300000); ok('before midnight all burn', lamps() === '12/12', lamps());
  M._sim_run(40 * 60000); ok('after midnight the even poles rest, and 5 kept its setting', lamps() === '0/11' && !view(5).lamp, lamps());
  M._sim_run(4.5 * HOUR); ok('at half past four they burn again', lamps() === '12/12', lamps());
  let off = 0, odd = 0; for (let m = 0; m < 48 * 60; m++) { M._sim_run(60000); if (others(0).length) odd++; for (const i of poles) off = Math.max(off, Math.abs(view(i).clock)); }
  ok('two days with saving, no false alarm', odd === 0, odd);
  ok('all clocks stay within a second', off < 1000, off); console.log('  worst clock error', off, 'ms');

  M._sim_init(7, 12); M._sim_run(300000);
  frames = 0; M._sim_run(3600000); console.log('frames per pole and minute:', (frames / 24 / 60).toFixed(1));
  console.log('FAILS', fails); process.exitCode = fails ? 1 : 0;
})();
