// The running simulation: the engine, the clock loop and everything the page derives from it.
// Fast things (map, clock, packets) go to painters that write to the DOM themselves.
// Slow things (selection, alerts, the selected pole, its radio frames) are stores that React follows.
import { useEffect, useEffectEvent } from 'react';
import { loadEngine, look, type Engine, type View } from './engine';
import type { AlertKind, PoleState } from './i18n';
import { createStore } from './store';

export const SPEEDS = [0, 1, 60, 600];
const SEED = 7, START = 17 + 50 / 60, KEEP = 6;
export const BEACON = 1, REPORT = 2, COMMAND = 4, NO_ROUTE = 0xFFFF;
export const FAULT_ALARM = [0, 1, 2, 4, 8];   // which alarm bit reports each fault
export const WAITING = 1, CONFIRMED = 2, FAILED = 3, KEEP_MODE = 3;
const MANUAL_MINUTES = 60, SAVING = [0, 270] as const, savers = (i: number) => i % 2 === 0;
export const SILENT_MS = 300000;   // two missed reports and a margin
const ALARM_BITS = [1, 2, 4, 8, 16] as const;

export interface Point { x: number; y: number }
export interface Alert { pole: number; kind: AlertKind; at: number }
export interface RadioFrame { id: number; at: number; dst: number; type: number; bytes: Uint8Array }
export interface Packet { src: number; dst: number; type: number; at: number }
export interface Detail { pole: number; view: View; route: number[] | null }
export interface Saving { on: boolean; sent: boolean; confirmed: number; poles: number }
/** One drawing of the network, for the painters. */
export interface Scene {
  nodes: Point[]; views: View[]; picked: number; hot: Set<number>; near: number[]; alerts: Alert[];
  routes: number; on: number; watts: number;
  /** 0 by day, 1 by night */
  night: number;
  minute: number;
}
type Painter = (scene: Scene) => void;
type Ticker = (now: number, packets: Packet[], nodes: Point[]) => void;

const GATEWAY: View = { powered:1, lamp:0, parent:-1, cost:0, hops:0, fault:0, burning:0, heard:0, age:0, closed:0, alarms:0, rssi:0,
  lux:0, volt:0, amp:0, watt:0, wh:0, minutes:0, command:0, tries:0, mode:0, saving:0, wanted:0 };

export const stateOf = (v: View): PoleState => !v.powered ? 'dead' : v.parent < 0 ? 'lost' : v.lamp ? 'on' : 'off';

function route(views: View[], i: number): number[] | null {
  const r = [i];
  while (r[r.length - 1] > 0 && r.length <= views.length) {
    const p = views[r[r.length - 1]].parent;
    if (p < 0) return null;
    r.push(p);
  }
  return r[r.length - 1] === 0 ? r : null;
}

// The age is shown rounded, so the selected pole is only drawn again when that text changes.
const ageStep = (ms: number) => ms < 90000 ? Math.round(ms / 1000) : ms < 5400000 ? 'm' + Math.round(ms / 60000) : 'h' + Math.round(ms / 360000);

class Simulation {
  readonly status = createStore<'loading' | 'ready' | 'failed'>('loading');
  readonly nodes = createStore<Point[]>([]);
  readonly picked = createStore(6);
  readonly speed = createStore(60);
  readonly saving = createStore<Saving>({ on:false, sent:false, confirmed:0, poles:0 });
  readonly alerts = createStore<Alert[]>([]);
  readonly frames = createStore<RadioFrame[]>([]);
  readonly detail = createStore<Detail | null>(null);

  private M: Engine | null = null;
  private loading: Promise<void> | null = null;
  private log: RadioFrame[] = [];
  private packets: Packet[] = [];
  private alertList: Alert[] = [];
  private painters = new Set<Painter>();
  private tickers = new Set<Ticker>();
  private keys = { alerts:'', frames:'', detail:'' };
  private frameId = 0;
  private raf = 0;
  private running = false;
  private last = 0;
  private debt = 0;
  private drawn = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)');

  /** Loads the engine on the first call and runs the clock. */
  start() {
    this.running = true;
    if (this.M) this.resume();
    else this.loading ??= loadEngine(this.onFrame).then(M => {
      this.M = M;
      M._sim_init(SEED, START);
      this.nodes.set(Array.from({ length:M._sim_nodes() }, (_, i) => ({ x:M._sim_x(i), y:M._sim_y(i) })));
      this.status.set('ready');
      this.draw();
      if (this.running) this.resume();
    }).catch(e => { console.error(e); this.status.set('failed'); });
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  private resume() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (now: number) => {
    const M = this.M!, speed = this.speed.get();
    this.debt += Math.max(0, Math.min(100, now - this.last)) * speed;   // a hidden tab stands still; the first frame can predate last
    this.last = now;
    const ms = Math.floor(this.debt / 100) * 100;
    this.debt -= ms;
    if (ms) M._sim_run(ms);
    this.movePackets(now);
    if (now - this.drawn > 100 && ms) { this.drawn = now; this.draw(); }
    this.raf = requestAnimationFrame(this.loop);
  };

  private onFrame = (src: number, dst: number, type: number, bytes: Uint8Array) => {
    const M = this.M, speed = this.speed.get();
    if (!M) return;
    if (src === this.picked.get()) {
      this.log.unshift({ id:++this.frameId, at:M._sim_clock(), dst, type, bytes });
      this.log.length = Math.min(this.log.length, KEEP);
    }
    if ((type === COMMAND || type === REPORT && this.packets.length < 40) && speed && speed <= 60 && !this.calm.matches)
      this.packets.push({ src, dst, type, at:performance.now() });
  };

  private movePackets(now: number) {
    if (!this.packets.length && !this.tickers.size) return;
    this.packets = this.packets.filter(p => now - p.at < packetLife(p));
    const nodes = this.nodes.get();
    for (const tick of this.tickers) tick(now, this.packets, nodes);
  }

  /** Called on every drawing, about ten times a second while the clock runs. Returns the function that removes it. */
  onDraw(painter: Painter) {
    this.painters.add(painter);
    return () => { this.painters.delete(painter); };
  }
  /** Called on every animation frame with the packets in the air. */
  onTick(ticker: Ticker) {
    this.tickers.add(ticker);
    return () => { this.tickers.delete(ticker); };
  }
  redraw() { this.draw(); }

  private draw() {
    const M = this.M;
    if (!M) return;
    const nodes = this.nodes.get(), picked = this.picked.get();
    const views = nodes.map((_, i) => i ? look(M, i) : GATEWAY);
    const path = route(views, picked);
    this.trackAlerts(M, views);
    let routes = 0, on = 0, watts = 0;
    views.forEach((v, i) => {
      if (!i) return;
      if (route(views, i)) routes++;
      if (v.lamp) { on++; watts += v.burning; }
    });
    const near: number[] = [];
    nodes.forEach((_, i) => { if (i !== picked && M._sim_signal(picked, i)) near.push(i); });
    const scene: Scene = { nodes, views, picked, hot:new Set(path ?? []), near, alerts:this.alertList, routes, on, watts,
      night:Math.min(1, Math.max(0, (3.6 - Math.log10(M._sim_lux())) / 3)), minute:Math.floor(M._sim_clock() * 60) % 1440 };
    for (const paint of this.painters) paint(scene);

    const s = this.saving.get(), chosen = views.filter((_, i) => i && savers(i));
    const confirmed = chosen.filter(v => v.command === CONFIRMED).length;
    if (s.confirmed !== confirmed || s.poles !== chosen.length) this.saving.set({ ...s, confirmed, poles:chosen.length });

    const v = views[picked];
    this.publish('detail', [picked, path, Object.values({ ...v, age:ageStep(v.age), late:v.age > SILENT_MS })].join(), () => this.detail.set({ pole:picked, view:v, route:path }));
    this.publish('alerts', this.alertList.map(a => a.pole + '.' + a.kind + '.' + a.at).join(), () => this.alerts.set([...this.alertList]));
    this.publish('frames', picked + this.log.map(f => f.id).join(), () => this.frames.set([...this.log]));
  }
  private publish(what: keyof Simulation['keys'], key: string, set: () => void) {
    if (this.keys[what] === key) return;
    this.keys[what] = key;
    set();
  }

  /** Alerts, from what the gateway received */
  private trackAlerts(M: Engine, views: View[]) {
    const active: [number, AlertKind][] = [];
    views.forEach((v, i) => {
      if (!i) return;
      if (v.command === FAILED) active.push([i, 'command']);
      if (!v.heard) return;
      for (const bit of ALARM_BITS) if (v.alarms & bit) active.push([i, bit]);
      if (v.age > SILENT_MS) active.push([i, 'silent']);
    });
    this.alertList = this.alertList.filter(a => active.some(([i, k]) => i === a.pole && k === a.kind));
    for (const [pole, kind] of active)
      if (!this.alertList.some(a => a.pole === pole && a.kind === kind)) this.alertList.unshift({ pole, kind, at:M._sim_clock() });
  }

  /* ---------- What the visitor can do ---------- */
  pick(i: number) {
    this.picked.set(i);
    this.log = [];
    this.draw();
  }
  setSpeed(speed: number) { this.speed.set(speed); }
  /** Minute of the day, 0 to 1439 */
  setTime(minute: number) {
    if (!this.M) return;
    this.M._sim_hour(minute / 60);
    this.draw();
  }
  setSaving(on: boolean) {
    const M = this.M;
    if (!M) return;
    this.saving.set({ ...this.saving.get(), on, sent:true });
    this.nodes.get().forEach((_, i) => { if (i && savers(i)) M._sim_saving(i, on ? SAVING[0] : 0, on ? SAVING[1] : 0); });
    this.draw();
  }
  restart() {
    const M = this.M;
    if (!M) return;
    this.log = []; this.packets = []; this.alertList = [];
    this.saving.set({ ...this.saving.get(), on:false, sent:false });
    M._sim_init(SEED, M._sim_clock());
    this.draw();
  }
  /** Command from the gateway to the selected pole: 0 automatic, 1 on, 2 off */
  command(mode: number) { this.act((M, i) => M._sim_mode(i, mode, mode ? MANUAL_MINUTES : 0)); }
  /** Sets a fault on the selected pole, or clears it when it is already set. */
  toggleFault(kind: number) { this.act((M, i) => M._sim_fault(i, look(M, i).fault === kind ? 0 : kind)); }
  togglePower() { this.act((M, i) => M._sim_power(i, look(M, i).powered ? 0 : 1)); }
  repair() { this.act((M, i) => M._sim_repair(i)); }
  private act(what: (M: Engine, picked: number) => void) {
    if (!this.M) return;
    what(this.M, this.picked.get());
    this.draw();
  }
}

export const packetLife = (p: Packet) => p.type === COMMAND ? 1000 : 400;

export const sim = new Simulation();

/** Runs `paint` on every drawing of the network. It may read the latest props and write to refs. */
export function usePaint(paint: Painter) {
  const run = useEffectEvent(paint);
  useEffect(() => sim.onDraw(scene => run(scene)), []);
}
export function useTick(tick: Ticker) {
  const run = useEffectEvent(tick);
  useEffect(() => sim.onTick((now, packets, nodes) => run(now, packets, nodes)), []);
}
