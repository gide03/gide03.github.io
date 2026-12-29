// SPDX-License-Identifier: GPL-2.0-only
/* Load simulation, the display, and loading a meter file into the engine. */
import { startEngine } from '../engine';
import type { Lang } from '../i18n';
import { EXAMPLES, INTS, checkModel, packAccess, type MeterObject } from '../lib/model';
import { meterRestarted } from './client';
import { drawSetup } from './setup';
import { S, note, touch } from './state';

/* ---------- Load simulation: the analogue side of the meter ---------- */
const wob = (a: number) => (Math.random() - .5) * a;
export const closed = () => !S.relayObj || !!S.relayObj.closed;
export function sample() {
  const { sim } = S;
  sim.f = 50 + wob(.06);
  for (let n = 0; n < 3; n++) {
    sim.i[n] = closed() ? sim.set[n] * (1 + wob(.01)) : 0;
    sim.v[n] = 231 - sim.i[n] * .08 + wob(.6);
  }
  sim.p = sim.v.reduce((s, v, n) => s + v * sim.i[n] * sim.pf, 0);
  for (const o of S.model.objects) if (o.source && o.data) {
    const [size, signed] = INTS[o.data.type], max = 2 ** (8 * size - (signed ? 1 : 0)) - 1;
    o.data.value = Math.min(max, Math.round(live(o.source) / 10 ** o.scaler!));
    if (S.eng) S.eng.push(o);
  }
  touch();
}
function live(s: string) {
  const { sim } = S, n = Number(s.slice(-1)) - 1;
  return s === 'energy' ? sim.wh : s === 'power' ? sim.p : s === 'frequency' ? sim.f : s === 'powerFactor' ? sim.pf : s[0] === 'v' ? sim.v[n] : sim.i[n];
}

// Energy runs 60 times faster. A background tab ticks once a minute at worst.
let ticked = Date.now();
export function tick() {
  const s = Math.min(60, (Date.now() - ticked) / 1000);
  if (s < .5) return;
  ticked = Date.now();
  S.sim.wh += S.sim.p * s * 60 / 3600;
  sample();
}

/* ---------- Display ---------- */
// The digits and the unit for a register. Energy and power are shown in kilo.
export function lcdText(o: MeterObject | null): [string, string] {
  if (!o || !o.data) return ['--------', ''];
  const unit = o.unit || '', kilo = unit === 'Wh' || unit === 'W', v = Number(o.data.value) * 10 ** (o.scaler! - (kilo ? 3 : 0));
  let dec = unit === 'Wh' ? 2 : kilo ? 3 : Math.max(0, -o.scaler!), s = v.toFixed(dec);
  while (s.replace('.', '').length > 8 && dec > 0) s = v.toFixed(--dec);
  return [s.replace('.', '').length > 8 || /e/.test(s) ? '--------' : s, kilo ? 'k' + unit : unit];
}
// The registers on the buttons: those marked to show, or all of them, six at most.
export function buttons() {
  const regs = S.model.objects.filter(o => o.class === 3);
  return (regs.some(o => o.show) ? regs.filter(o => o.show) : regs).slice(0, 6);
}
function drawRegs() {
  const list = buttons();
  if (!S.shown || !list.includes(S.shown)) S.shown = list[0] || null;
  touch();
}
export function show(index: number) { S.shown = S.model.objects[index]; drawRegs(); }
// For the pulse lamp, which blinks too fast to redraw the page for it.
export const power = () => S.sim.p;
export function setLoad(n: number, a: number) { S.sim.set[n] = a; sample(); }
export function setPowerFactor(pf: number) { S.sim.pf = pf; sample(); }

/* ---------- Loading a meter ---------- */
export function exportText() {
  sample();
  const { format, version, name, associations } = S.model;
  const objects = S.model.objects.map(o => ({ ...o, access:Object.fromEntries(Object.entries(o.access).map(([c, v]) => [c, packAccess(o, v)])) }));
  return JSON.stringify({ format, version, name, associations, simulation:{ loads:[...S.sim.set], powerFactor:S.sim.pf }, objects }, null, 2);
}
// Checks and loads a model. Nothing changes when the model is rejected.
export function loadModel(raw: unknown) {
  const m = checkModel(raw), before = S.model, first = !before;
  if (S.eng) try { S.eng.load(m); } catch (e) { if (before) S.eng.load(before); throw e; }
  const was = S.shown && S.shown.obis;
  S.model = m;
  S.relayObj = m.objects.find(o => o.class === 70);
  const e = m.objects.find(o => o.source === 'energy');
  S.sim.wh = e ? Number(e.data!.value) * 10 ** e.scaler! : 0;
  const s = m.simulation || { loads:[10, 10, 10], powerFactor:.95 };
  S.sim.set = [...s.loads]; S.sim.pf = s.powerFactor;
  S.shown = m.objects.find(o => o.class === 3 && o.obis === was) || null;
  meterRestarted(first);
  sample(); drawRegs(); drawSetup();
}

export function setLang(l: Lang) {
  S.lang = l;
  document.documentElement.lang = l;
  try { localStorage.setItem('lang', l); } catch { /* the choice lasts for this visit only */ }
  touch();
}

/* ---------- Start ---------- */
let started = false;
export function start() {
  if (started) return;
  started = true;
  loadModel(EXAMPLES.three);
  let saved; try { saved = localStorage.getItem('lang'); } catch { /* no storage */ }
  if (new URLSearchParams(location.search).get('lang') === 'id') saved = 'id';
  setLang(saved === 'id' ? 'id' : 'en');
  startEngine().then(e => { S.eng = e; loadModel(S.model); }).catch(e => { console.error(e); S.eng = null; note('login', t => t.engineFail, true); });
  setInterval(tick, 1000);
}
