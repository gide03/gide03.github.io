// Everything that runs at frame rate: sensor samples into the engine, the 3D view and the plots.
// One requestAnimationFrame loop drives it all. React only sets options here.
import { P, S, type Engine } from './engine';
import { drawFilter, drawMotion, drawStep, History, type Colours, type PlotLabels, type Tab } from './plots';
import { createScene, type GimbalScene } from './scene';
import { PhoneSensor } from './sensors';
import { DragHandle, recordedHand } from './synth';

export type Mode = 'phone' | 'drag' | 'demo';
export interface StepResult { overshoot: number; settle: number; rise: number; error: number }
export interface RigElements { stage: HTMLCanvasElement; inset: HTMLElement; plot: HTMLCanvasElement; handleOut: HTMLElement; cameraOut: HTMLElement }

const DEG = 180 / Math.PI;
const STEP = 10 / DEG;
const CALIBRATION_SAMPLES = 20;
const angle = (v: number) => (v < 0 ? '−' : '+') + Math.abs(v * DEG).toFixed(1).padStart(4, '\u2007') + '°';

export class Rig {
  readonly sensor = new PhoneSensor();
  readonly history = new History();
  onStep: (r: StepResult) => void = () => {};
  /** Frames per second, smoothed. */
  fps = 60;

  private scene: GimbalScene;
  private ctx: CanvasRenderingContext2D;
  private colours: Colours = { ink: '#000', mute: '#666', line: '#ccc', accent: '#00f', second: '#f80', faint: '#999' };
  private labels: PlotLabels = { roll: 'roll', pitch: 'pitch', noStep: '', seconds: 's' };
  private tab: Tab = 'motion';
  private mode: Mode = 'drag';
  private drag = new DragHandle();
  private raf = 0;
  private last = 0;
  private owed = 0;           // time not yet turned into samples, s
  private demoTime = 0;
  private demoGain = 0;
  private jitter = 1;
  private calibration: number[] | null = null;
  private scopeWas = 0;
  private holdDemo = false;
  private stepDue = false;
  private plotW = 0;
  private plotH = 0;
  private textAt = 0;
  private observer: ResizeObserver;
  private dark = window.matchMedia('(prefers-color-scheme: dark)');
  private pointer: { id: number; x: number; y: number } | null = null;

  constructor(private engine: Engine, private el: RigElements) {
    this.scene = createScene(el.stage, el.inset);
    this.ctx = el.plot.getContext('2d')!;
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(el.stage);
    this.observer.observe(el.inset);
    this.observer.observe(el.plot);
    this.dark.addEventListener('change', this.theme);
    el.stage.addEventListener('pointerdown', this.onDown);
    el.stage.addEventListener('pointermove', this.onMove);
    el.stage.addEventListener('pointerup', this.onUp);
    el.stage.addEventListener('pointercancel', this.onUp);
    el.stage.addEventListener('keydown', this.onKey);
    // Samples read with the wrong axes have misled the filter: start again from the accelerometer.
    this.sensor.onRemap = () => this.centre();
    this.theme();
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.observer.disconnect();
    this.dark.removeEventListener('change', this.theme);
    const s = this.el.stage;
    s.removeEventListener('pointerdown', this.onDown);
    s.removeEventListener('pointermove', this.onMove);
    s.removeEventListener('pointerup', this.onUp);
    s.removeEventListener('pointercancel', this.onUp);
    s.removeEventListener('keydown', this.onKey);
    this.sensor.stop();
    this.scene.dispose();
  }

  setTab(tab: Tab) { this.tab = tab; }
  setLabels(labels: PlotLabels) { this.labels = labels; }
  set(id: number, value: number) { this.engine.set(id, value); }

  /** The phone sensor must already be started (see PhoneSensor.start) before mode 'phone'. */
  setMode(mode: Mode) {
    if (mode === this.mode) return;
    if (this.mode === 'phone') {
      this.sensor.stop();
      this.engine.set(P.mountPitch, 0);
    }
    this.mode = mode;
    this.owed = 0;
    if (mode === 'phone') this.calibration = [0, 0, 0, 0];
  }

  /** Phone: takes the way the phone is held now as "upright". Otherwise: handle back to the middle. */
  centre() {
    if (this.mode === 'phone') this.calibration = [0, 0, 0, 0];
    else this.drag.centre();
  }

  /** Steps the roll target by 10 degrees and records the response. The target goes back afterwards.
   *  The recorded hand holds still meanwhile, so the numbers show the loop and not the hand. */
  step() {
    this.holdDemo = true;
    this.stepDue = true;
  }

  /** For tests and the diagnostics line. */
  snapshot() {
    const s = this.engine.state();
    return {
      time: s[S.time], handleRoll: s[S.handleRoll] * DEG, handlePitch: s[S.handlePitch] * DEG, camRoll: s[S.camRoll] * DEG, camPitch: s[S.camPitch] * DEG,
      estRoll: s[S.estRoll] * DEG, estPitch: s[S.estPitch] * DEG, torqueRoll: s[S.torqueRoll], targetRoll: s[S.targetRoll] * DEG,
      overshoot: s[S.overshoot], settle: s[S.settle], scope: s[S.scopeState], fps: this.fps, mode: this.mode, sensor: this.sensor.info
    };
  }

  private theme = () => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    this.colours = { ink: v('--ink'), mute: v('--mute'), line: v('--line'), accent: v('--accent'), second: v('--second'), faint: v('--faint') };
    this.scene.setTheme(this.dark.matches);
  };

  private resize = () => {
    this.scene.resize();
    const r = this.el.plot.getBoundingClientRect(), ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.plotW = Math.max(1, Math.round(r.width));
    this.plotH = Math.max(1, Math.round(r.height));
    this.el.plot.width = Math.round(this.plotW * ratio);
    this.el.plot.height = Math.round(this.plotH * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.ctx.font = '11px ui-monospace, Consolas, Menlo, monospace';
  };

  private onDown = (e: PointerEvent) => {
    if (this.mode === 'phone') return;
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    this.el.stage.setPointerCapture(e.pointerId);
  };
  private onMove = (e: PointerEvent) => {
    const p = this.pointer;
    if (!p || p.id !== e.pointerId) return;
    // Right moves the top of the handle to the right; down tips it towards the viewer.
    this.drag.moveBy(-(e.clientX - p.x) * 0.4 / DEG, (e.clientY - p.y) * 0.4 / DEG);
    p.x = e.clientX;
    p.y = e.clientY;
  };
  private onUp = (e: PointerEvent) => {
    if (this.pointer?.id === e.pointerId) this.pointer = null;
  };
  private onKey = (e: KeyboardEvent) => {
    if (this.mode === 'phone') return;
    const d = 5 / DEG;
    if (e.key === 'ArrowLeft') this.drag.moveBy(d, 0);
    else if (e.key === 'ArrowRight') this.drag.moveBy(-d, 0);
    else if (e.key === 'ArrowUp') this.drag.moveBy(0, -d);
    else if (e.key === 'ArrowDown') this.drag.moveBy(0, d);
    else if (e.key === 'Home') this.drag.centre();
    else return;
    e.preventDefault();
  };

  /** Feeds the engine with every sample that is due. The engine runs its own 1 kHz steps inside. */
  private feed(elapsed: number) {
    const { engine, history } = this;
    if (this.mode === 'phone') {
      for (const m of this.sensor.queue) {
        const c = this.calibration;
        if (c) {
          // The way the phone is held at the start counts as an upright handle.
          c[0] += m.ax; c[1] += m.ay; c[2] += m.az;
          if (++c[3] >= CALIBRATION_SAMPLES) {
            engine.set(P.mountPitch, Math.atan2(-c[2], Math.hypot(c[0], c[1])));
            this.calibration = null;
          }
          continue;
        }
        engine.pushImu(m.dt, m.ax, m.ay, m.az, m.gx, m.gy, m.gz);
        history.push(engine.state());
      }
      this.sensor.queue.length = 0;
      return;
    }
    // No phone: make samples at about 60 per second with jitter, as a phone would.
    // A slow frame makes several samples, so the result does not depend on the frame rate.
    this.owed = Math.min(this.owed + elapsed, 0.25);
    for (;;) {
      this.jitter = (this.jitter * 1664525 + 1013904223) >>> 0;
      const dt = 1 / 60 + (this.jitter / 4294967296 - 0.5) * 0.004;
      if (this.owed < dt) break;
      this.owed -= dt;
      const want = this.mode === 'demo' && !this.holdDemo ? 1 : 0;
      this.demoGain += Math.max(-3 * dt, Math.min(dt, want - this.demoGain));
      if (this.demoGain > 0) this.demoTime += dt;
      const [roll, pitch] = this.drag.advance(dt), [r, p] = recordedHand(this.demoTime);
      engine.pushTruth(dt, roll + this.demoGain * r, pitch + this.demoGain * p);
      history.push(engine.state());
    }
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = this.last ? Math.min((now - this.last) / 1000, 0.25) : 0;
    this.last = now;
    if (elapsed > 0) this.fps += 0.05 * (1 / elapsed - this.fps);
    this.feed(elapsed);
    if (this.stepDue && (this.mode !== 'demo' || this.demoGain <= 0)) {
      this.stepDue = false;
      this.engine.target(0);
      this.engine.step(STEP);
      this.scopeWas = 1;
    }

    const s = this.engine.state();
    this.scene.render({ handleRoll: s[S.handleRoll], handlePitch: s[S.handlePitch], jointRoll: s[S.jointRoll], jointPitch: s[S.jointPitch] });

    const { ctx, plotW: w, plotH: h, colours, labels } = this;
    if (this.tab === 'motion') drawMotion(ctx, w, h, this.history, colours, labels);
    else if (this.tab === 'filter') drawFilter(ctx, w, h, this.history, colours, labels);
    else drawStep(ctx, w, h, this.engine.scope(), s[S.scopeN], this.engine.scopeDt, colours, labels);

    if (this.scopeWas === 1 && s[S.scopeState] === 2) {
      this.scopeWas = 2;
      this.holdDemo = false;
      this.engine.target(0);
      this.onStep({ overshoot: s[S.overshoot], settle: s[S.settle], rise: s[S.rise], error: s[S.sse] * DEG });
    }
    if (now - this.textAt > 120) {
      this.textAt = now;
      this.el.handleOut.textContent = `${angle(s[S.handleRoll])} ${angle(s[S.handlePitch])}`;
      this.el.cameraOut.textContent = `${angle(s[S.camRoll])} ${angle(s[S.camPitch])}`;
    }
  };
}
