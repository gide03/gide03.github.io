// Plots on a 2D canvas, drawn from the frame loop. No chart library.
import { S } from './engine';

const DEG = 180 / Math.PI;
const SPAN = 8;             // seconds shown
const SIZE = 1024;          // samples kept: more than SPAN at 120 samples per second

export type Tab = 'motion' | 'filter' | 'step';
export interface Colours { ink: string; mute: string; line: string; accent: string; second: string; faint: string }
export interface PlotLabels { roll: string; pitch: string; noStep: string; seconds: string }

/** The last seconds of the signals, one entry per sensor sample. Angles in degrees. */
export class History {
  readonly t = new Float32Array(SIZE);
  readonly handleRoll = new Float32Array(SIZE);
  readonly handlePitch = new Float32Array(SIZE);
  readonly camRoll = new Float32Array(SIZE);
  readonly camPitch = new Float32Array(SIZE);
  readonly accRoll = new Float32Array(SIZE);
  readonly gyroRoll = new Float32Array(SIZE);
  readonly estRoll = new Float32Array(SIZE);
  head = 0;
  count = 0;
  hasTruth = false;

  push(s: Float32Array) {
    const i = this.head;
    this.t[i] = s[S.time];
    this.handleRoll[i] = s[S.handleRoll] * DEG;
    this.handlePitch[i] = s[S.handlePitch] * DEG;
    this.camRoll[i] = s[S.camRoll] * DEG;
    this.camPitch[i] = s[S.camPitch] * DEG;
    this.accRoll[i] = s[S.accRoll] * DEG;
    this.gyroRoll[i] = s[S.gyroRoll] * DEG;
    this.estRoll[i] = s[S.estRoll] * DEG;
    this.hasTruth = s[S.hasTruth] > 0;
    this.head = (i + 1) % SIZE;
    if (this.count < SIZE) this.count++;
  }
  clear() { this.head = this.count = 0; }
  get now() { return this.count ? this.t[(this.head + SIZE - 1) % SIZE] : 0; }
}

const NICE = [5, 10, 20, 30, 45, 60, 90, 180];
const nice = (v: number) => NICE.find(n => n >= v) ?? 180;

/** Largest absolute value of the series within the shown span. */
function peak(h: History, series: Float32Array[]): number {
  const from = h.now - SPAN;
  let max = 0;
  for (let k = 0; k < h.count; k++) {
    const i = (h.head + SIZE - 1 - k) % SIZE;
    if (h.t[i] < from) break;
    for (const s of series) { const v = Math.abs(s[i]); if (v > max) max = v; }
  }
  return max;
}

function trace(ctx: CanvasRenderingContext2D, h: History, y: Float32Array, x0: number, w: number, mid: number, scale: number, top: number, bottom: number) {
  const now = h.now, from = now - SPAN;
  ctx.beginPath();
  let first = true;
  for (let k = h.count - 1; k >= 0; k--) {
    const i = (h.head + SIZE - 1 - k) % SIZE;
    if (h.t[i] < from) continue;
    const px = x0 + w * (h.t[i] - from) / SPAN;
    const py = Math.max(top, Math.min(bottom, mid - y[i] * scale));
    if (first) { ctx.moveTo(px, py); first = false; } else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function lane(ctx: CanvasRenderingContext2D, c: Colours, x: number, y: number, w: number, h: number, range: number, label: string) {
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x, y + h / 2 + 0.5);
  ctx.lineTo(x + w, y + h / 2 + 0.5);
  ctx.stroke();
  ctx.fillStyle = c.mute;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 4, y + 3);
  ctx.textAlign = 'right';
  ctx.fillText(`±${range}°`, x + w - 4, y + 3);
}

/** Handle against camera, roll above pitch. */
export function drawMotion(ctx: CanvasRenderingContext2D, w: number, h: number, hist: History, c: Colours, l: PlotLabels) {
  ctx.clearRect(0, 0, w, h);
  const range = nice(Math.max(10, peak(hist, [hist.handleRoll, hist.handlePitch, hist.camRoll, hist.camPitch]) * 1.1));
  const half = h / 2;
  const rows: [string, Float32Array, Float32Array][] = [[l.roll, hist.handleRoll, hist.camRoll], [l.pitch, hist.handlePitch, hist.camPitch]];
  rows.forEach(([label, handle, cam], r) => {
    const y = r * half, scale = (half / 2 - 3) / range;
    lane(ctx, c, 0, y, w, half, range, label);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = c.second;
    ctx.lineWidth = 1.5;
    trace(ctx, hist, handle, 0, w, y + half / 2, scale, y + 1, y + half - 1);
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2.2;
    trace(ctx, hist, cam, 0, w, y + half / 2, scale, y + 1, y + half - 1);
  });
  ctx.strokeStyle = c.line;
  ctx.beginPath();
  ctx.moveTo(0, half + 0.5);
  ctx.lineTo(w, half + 0.5);
  ctx.stroke();
}

/** What each sensor says about the roll of the handle, and what the filter makes of it. */
export function drawFilter(ctx: CanvasRenderingContext2D, w: number, h: number, hist: History, c: Colours, l: PlotLabels) {
  ctx.clearRect(0, 0, w, h);
  const range = nice(Math.max(10, peak(hist, [hist.estRoll, hist.gyroRoll]) * 1.25));
  const scale = (h / 2 - 3) / range;
  lane(ctx, c, 0, 0, w, h, range, l.roll);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = c.faint;
  ctx.lineWidth = 1;
  trace(ctx, hist, hist.accRoll, 0, w, h / 2, scale, 1, h - 1);
  ctx.strokeStyle = c.second;
  ctx.lineWidth = 1.5;
  trace(ctx, hist, hist.gyroRoll, 0, w, h / 2, scale, 1, h - 1);
  if (hist.hasTruth) {
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    trace(ctx, hist, hist.handleRoll, 0, w, h / 2, scale, 1, h - 1);
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.2;
  trace(ctx, hist, hist.estRoll, 0, w, h / 2, scale, 1, h - 1);
}

/** The recorded step response: 0 = start, 1 = target. */
export function drawStep(ctx: CanvasRenderingContext2D, w: number, h: number, scope: Float32Array, n: number, dt: number, c: Colours, l: PlotLabels) {
  ctx.clearRect(0, 0, w, h);
  const total = scope.length * dt, lo = -0.25, hi = 1.75;
  const X = (t: number) => w * t / total, Y = (v: number) => h - 14 - (h - 18) * (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo);
  ctx.fillStyle = c.line;
  ctx.globalAlpha = 0.45;
  ctx.fillRect(0, Y(1.05), w, Y(0.95) - Y(1.05));
  ctx.globalAlpha = 1;
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  for (const v of [0, 1]) { ctx.moveTo(0, Math.round(Y(v)) + 0.5); ctx.lineTo(w, Math.round(Y(v)) + 0.5); }
  ctx.stroke();
  ctx.fillStyle = c.mute;
  ctx.textBaseline = 'bottom';
  for (let t = 0.5; t < total - 0.01; t += 0.5) {
    ctx.textAlign = 'center';
    ctx.fillText(`${t.toFixed(1)} ${l.seconds}`, X(t), h - 1);
    ctx.fillRect(Math.round(X(t)), h - 16, 1, 3);
  }
  ctx.textAlign = 'left';
  ctx.fillText('100 %', 4, Y(1.05) - 2);
  if (n < 2) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(l.noStep, w / 2, Y(0.5));
    return;
  }
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, Y(0));
  for (let i = 0; i < n; i++) ctx.lineTo(X((i + 1) * dt), Y(scope[i]));
  ctx.stroke();
}
