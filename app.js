// SPDX-License-Identifier: GPL-2.0-only
'use strict';

let model, eng, relayObj, shown = null;

/* ---------- Load simulation: the analogue side of the meter ---------- */
const COLORS = ['--l1', '--l2', '--l3'];
const sim = { set:[0, 0, 0], pf:1, wh:0, v:[230, 230, 230], i:[0, 0, 0], f:50, p:0 };
const wob = a => (Math.random() - .5) * a;
const closed = () => !relayObj || relayObj.closed;
function sample() {
  sim.f = 50 + wob(.06);
  for (let n = 0; n < 3; n++) {
    sim.i[n] = closed() ? sim.set[n] * (1 + wob(.01)) : 0;
    sim.v[n] = 231 - sim.i[n] * .08 + wob(.6);
  }
  sim.p = sim.v.reduce((s, v, n) => s + v * sim.i[n] * sim.pf, 0);
  for (const o of model.objects) if (o.source) {
    const [size, signed] = INTS[o.data.type], max = 2 ** (8 * size - (signed ? 1 : 0)) - 1;
    o.data.value = Math.min(max, Math.round(live(o.source) / 10 ** o.scaler));
    if (eng) eng.push(o);
  }
}
function live(s) {
  const n = s.slice(-1) - 1;
  return s === 'energy' ? sim.wh : s === 'power' ? sim.p : s === 'frequency' ? sim.f : s === 'powerFactor' ? sim.pf : s[0] === 'v' ? sim.v[n] : sim.i[n];
}

// Energy runs 60 times faster. A background tab ticks once a minute at worst.
let ticked = Date.now();
function tick() {
  const s = Math.min(60, (Date.now() - ticked) / 1000);
  if (s < .5) return;
  ticked = Date.now();
  sim.wh += sim.p * s * 60 / 3600;
  sample(); render();
}

/* ---------- Gurux engine (engine.js, built from engine/meter.c) ---------- */
async function startEngine() {
  let frames = [];
  const M = await createEngine({ onFrame:(fromMeter, b) => frames.push([fromMeter, b]) });
  const bytes = (b, f) => { const p = M._malloc(b.length || 1); M.HEAPU8.set(b, p); try { return f(p, b.length); } finally { M._free(p); } };
  const text = (s, f) => { const p = M.stringToNewUTF8(s); try { return f(p); } finally { M._free(p); } };
  const ok = c => { if (c) throw Error(M.UTF8ToString(M._error_text(c))); };
  const run = f => { frames = []; const code = f(); return { frames, code, error:code ? M.UTF8ToString(M._error_text(code)) : '', data:code ? [] : Array.from(M.HEAPU8.subarray(M._result_data(), M._result_data() + M._result_size())) }; };
  const at = (o, f) => bytes(parseObis(o.obis), f);
  const push = o => at(o, ln => bytes(encode(o.data), (p, n) => ok(M._meter_set(o.class, ln, p, n))));
  return {
    push,
    load(m) {
      M._meter_reset(); this.wrapper = false;
      for (const a of m.associations) text(a.password || '', p => ok(M._meter_association(a.client, a.auth === 'low' ? 1 : 0, p)));
      for (const o of m.objects) at(o, ln => {
        ok(M._meter_add(o.class, ln, o.scaler || 0, UNITS[o.unit] ?? 255));
        if (o.data) push(o);
        if (o.class === 70) ok(M._meter_setRelay(ln, o.closed ? 1 : 0));
        if (o.class === 8) ok(M._meter_setTimeZone(ln, o.timeZone));
        for (const [c, v] of Object.entries(o.access)) {
          for (const [a, m] of Object.entries(v.attributes)) ok(M._meter_access(o.class, ln, +c, +a, MODES[m]));
          for (const m of v.methods) ok(M._meter_access(o.class, ln, +c, -m, 1));
        }
      });
      ok(M._meter_start());
    },
    wrapper:false,
    open(client, auth, password, wrapper) { this.wrapper = wrapper; text(password, p => M._client_open(client, auth === 'low' ? 1 : 0, p, wrapper ? 1 : 0)); },
    interface(wrapper) { this.wrapper = wrapper; M._meter_interface(wrapper ? 1 : 0); },
    link:() => run(() => M._client_link()),
    associate:() => run(() => M._client_associate()),
    release:() => run(() => M._client_release()),
    disconnect:() => run(() => M._client_disconnect()),
    info:n => M._client_info(n),
    get:(o, a) => run(() => at(o, ln => M._client_get(o.class, ln, a))),
    set:(o, a, b) => run(() => at(o, ln => bytes(b, (p, n) => M._client_set(o.class, ln, a, p, n)))),
    action:(o, m) => run(() => at(o, ln => M._client_action(o.class, ln, m))),
    frame:b => run(() => bytes(b, (p, n) => M._meter_frame(p, n))),
    unlink:() => M._meter_unlink(),
    value:(o, a) => { const x = run(() => at(o, ln => M._meter_get(o.class, ln, a))); return x.code ? null : x.data; },
    relay:o => at(o, ln => M._meter_relay(ln)) === 1
  };
}

/* ---------- LCD ---------- */
const SEG = { 0:'abcdef',1:'bc',2:'abged',3:'abgcd',4:'fgbc',5:'afgcd',6:'afgedc',7:'abc',8:'abcdefg',9:'abcdfg','-':'g',' ':'' };
const SHAPE = {
  a:'M4 1h14l-3 4H7z', g:'M5 20l2-2h8l2 2-2 2H7z', d:'M7 35h8l3 4H4z',
  f:'M2 3l4 4v9l-3 3-1-1z', b:'M20 3l-4 4v9l3 3 1-1z', e:'M3 21l3 3v9l-4 4V22z', c:'M19 21l-3 3v9l4 4V22z'
};
function lcdText(o) {
  if (!o) return ['--------', ''];
  const kilo = o.unit === 'Wh' || o.unit === 'W', v = Number(o.data.value) * 10 ** (o.scaler - (kilo ? 3 : 0));
  let dec = o.unit === 'Wh' ? 2 : kilo ? 3 : Math.max(0, -o.scaler), s = v.toFixed(dec);
  while (s.replace('.', '').length > 8 && dec > 0) s = v.toFixed(--dec);
  return [s.replace('.', '').length > 8 || /e/.test(s) ? '--------' : s, kilo ? 'k' + o.unit : o.unit];
}
function drawDigits(str) {
  const cells = [];
  for (const c of str) c === '.' ? cells[cells.length - 1].dot = true : cells.push({ c });
  while (cells.length < 8) cells.unshift({ c:' ' });
  $('#digits').innerHTML = '<svg viewBox="0 0 224 42" fill="currentColor">' + cells.map((d, x) =>
    `<g transform="translate(${x * 28} 1)">` + Object.keys(SHAPE).map(s =>
      `<path d="${SHAPE[s]}" opacity="${SEG[d.c].includes(s) ? 1 : .07}"/>`).join('') +
    `<rect x="22" y="35" width="4" height="4" opacity="${d.dot ? 1 : .07}"/></g>`).join('') + '</svg>';
}
function drawPhasor() {
  const phi = Math.acos(sim.pf) * 180 / Math.PI;
  const vec = (len, deg, col, w) => {
    const a = (deg - 90) * Math.PI / 180;
    return `<line x2="${(len * Math.cos(a)).toFixed(1)}" y2="${(len * Math.sin(a)).toFixed(1)}" stroke="var(${col})" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  $('#phasor').innerHTML = '<circle r="56" fill="none" stroke="var(--case-line)"/>' +
    [0, 120, 240].map((d, n) => vec(54, d, COLORS[n], 1.5) + (sim.i[n] > .05 ? vec(8 + sim.i[n] * .6, d + phi, COLORS[n], 5) : '')).join('');
}
function render() {
  const [val, unit] = lcdText(shown);
  drawDigits(val); drawPhasor();
  $('#lcdUnit').textContent = unit;
  $('#lcdObis').textContent = shown ? shown.obis : '';
  $('#lcdText').textContent = shown ? `${shown.name} ${val} ${unit}` : '';
  $('#lcdRelay').textContent = relayObj ? relayObj.closed ? t().isClosed : t().isOpen : '';
  $('#relay').hidden = !relayObj;
  $('#relay').textContent = !canSwitch() ? t().needLogin : closed() ? t().open : t().close;
}
function drawRegs() {
  const regs = model.objects.filter(o => o.class === 3), list = (regs.some(o => o.show) ? regs.filter(o => o.show) : regs).slice(0, 6);
  if (!list.includes(shown)) shown = list[0] || null;
  $('#regs').replaceChildren(...list.map(o => press(el('button', { type:'button', textContent:o.name, onclick() { shown = o; drawRegs(); render(); } }), o === shown)));
}

/* ---------- Loading a meter ---------- */
function exportText() {
  sample();
  const { format, version, name, associations } = model;
  const objects = model.objects.map(o => ({ ...o, access:Object.fromEntries(Object.entries(o.access).map(([c, v]) => [c, packAccess(o, v)])) }));
  return JSON.stringify({ format, version, name, associations, simulation:{ loads:[...sim.set], powerFactor:sim.pf }, objects }, null, 2);
}
// Checks and loads a model. Nothing changes when the model is rejected.
function useModel(raw) {
  const m = checkModel(raw), before = model, first = !before;
  if (eng) try { eng.load(m); } catch (e) { if (before) eng.load(before); throw e; }
  const was = shown && shown.obis;
  model = m;
  relayObj = m.objects.find(o => o.class === 70);
  const e = m.objects.find(o => o.source === 'energy');
  sim.wh = e ? Number(e.data.value) * 10 ** e.scaler : 0;
  const s = m.simulation || { loads:[10, 10, 10], powerFactor:.95 };
  sim.set = [...s.loads]; sim.pf = s.powerFactor;
  shown = m.objects.find(o => o.class === 3 && o.obis === was) || null;
  meterRestarted(first);
  drawLoads(); sample(); drawRegs(); render(); drawSetup();
}

/* ---------- Controls ---------- */
function drawLoads() {
  $('#loads').replaceChildren(...sim.set.map((a, n) => {
    const out = el('output', { textContent:a + ' A' });
    const input = el('input', { type:'range', min:0, max:60, value:a, oninput() { sim.set[n] = +input.value; out.textContent = input.value + ' A'; sample(); render(); } });
    input.setAttribute('aria-label', `L${n + 1} (A)`);
    const l = el('label', {}, el('span', {}, el('b', { textContent:'L' + (n + 1) }), out), input);
    l.style.setProperty('--p', `var(${COLORS[n]})`);
    return l;
  }));
  $('#pf').value = sim.pf * 100; $('#pfOut').textContent = sim.pf.toFixed(2);
}
$('#pf').oninput = e => { sim.pf = e.target.value / 100; $('#pfOut').textContent = sim.pf.toFixed(2); sample(); render(); };
$('#relay').onclick = () => {
  if (canSwitch()) execute(session.objects.find(o => o.class === 70 && o.obis === relayObj.obis), closed() ? 1 : 2);
  else { tab('Client'); $('#lab').scrollIntoView(); $('#doLogin').focus({ preventScroll:true }); }
};

function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  const page = l === 'id' ? PAGE_ID : PAGE_EN;
  document.querySelectorAll('[data-i]').forEach(e => e.textContent = page[e.dataset.i]);
  document.querySelectorAll('[data-lang]').forEach(b => press(b, b.dataset.lang === l));
  try { localStorage.setItem('lang', l); } catch {}
  drawRegs(); render(); drawClient(); drawFrames(); drawSetup(); drawOutside();
  for (const f of Object.values(notes)) f();
}
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));

/* ---------- Start ---------- */
useModel(EXAMPLES.three);
let saved; try { saved = localStorage.getItem('lang'); } catch {}
if (new URLSearchParams(location.search).get('lang') === 'id') saved = 'id';
setLang(saved === 'id' ? 'id' : 'en');
startEngine().then(e => { eng = e; useModel(model); }).catch(e => { console.error(e); eng = null; note('#loginStatus', () => t().engineFail, true); });

setInterval(tick, 1000);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let wait = 0;
setInterval(() => { // 1 pulse per Wh, in real time
  wait += sim.p * .1 / 3600;
  $('#led').classList.toggle('on', wait >= 1 && !calm.matches);
  if (wait >= 1) wait %= 1;
}, 100);
