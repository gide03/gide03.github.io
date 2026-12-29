// The phone's motion sensors: permission, axes and timing.
//
// What this file assumes about DeviceMotionEvent, since browsers differ:
//  - Device frame: x to the right of the screen, y to its top, z out of the screen, for a phone
//    in its natural (portrait) position. The frame stays with the device when the page rotates,
//    so the samples are turned by screen.orientation.angle to follow the page.
//  - accelerationIncludingGravity: Android browsers report +9.81 on the axis that points up.
//    iOS reports -9.81 there. The engine wants the Android sign, so iOS samples are negated.
//    iOS is recognised by its user agent; the "invert" switch in the page is there if that fails.
//  - rotationRate is in degrees per second. Chrome and Safari put the rate about x, y, z into
//    alpha, beta, gamma. Older texts say alpha is about z, beta about x and gamma about y. The
//    page starts with x, y, z and then checks: when the phone turns, gravity must move in the
//    accelerometer the way the gyro says. If another order or sign fits better, it switches once.
//  - Time between samples comes from event.timeStamp. event.interval is not used: Android gives
//    it in milliseconds and iOS in seconds.

export interface ImuSample { dt: number; ax: number; ay: number; az: number; gx: number; gy: number; gz: number }
export type SensorProblem = 'insecure' | 'unsupported' | 'denied' | 'silent';

const DEG = Math.PI / 180;
/** Candidate meanings of (alpha, beta, gamma): index into [alpha, beta, gamma] for x, y, z, and a sign. */
const GYRO_MAPS = [
  { name: 'xyz', order: [0, 1, 2], sign: 1 },
  { name: 'zxy', order: [1, 2, 0], sign: 1 },
  { name: '-xyz', order: [0, 1, 2], sign: -1 },
  { name: '-zxy', order: [1, 2, 0], sign: -1 }
] as const;

export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

function screenAngle(): number {
  const a = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  return ((a % 360) + 360) % 360;
}

interface PermissionApi { requestPermission?: () => Promise<'granted' | 'denied'> }

export class PhoneSensor {
  /** Samples in the page frame, ready for the engine. The frame loop empties this. */
  readonly queue: ImuSample[] = [];
  invert = false;
  /** Called when the gyro axes turn out to be different from the first guess. */
  onRemap: () => void = () => {};
  /** For the diagnostics line. */
  info = { accelSign: 1, gyroMap: 'xyz', gyroChecked: false, rate: 0, angle: 0 };

  private lastStamp = -1;
  private map = 0;
  private locked = false;
  private score = [0, 0, 0, 0];
  private energy = 0;
  private prev: [number, number, number] | null = null;
  private seen = 0;
  private count = 0;
  private rateSince = 0;
  private listening = false;

  /** Must be called from a tap: iOS shows its permission prompt only then. Resolves to null when samples arrive. */
  async start(): Promise<SensorProblem | null> {
    if (!window.isSecureContext) return 'insecure';
    if (typeof DeviceMotionEvent === 'undefined') return 'unsupported';
    const api = DeviceMotionEvent as unknown as PermissionApi;
    if (typeof api.requestPermission === 'function') {
      try {
        if (await api.requestPermission() !== 'granted') return 'denied';
      } catch {
        return 'denied';
      }
    }
    this.listen();
    // A laptop has the event type but never fires it, or fires it with empty values.
    const got = await new Promise<boolean>(resolve => {
      const t0 = performance.now();
      const check = () => {
        if (this.seen > 2) resolve(true);
        else if (performance.now() - t0 > 1500) resolve(false);
        else setTimeout(check, 50);
      };
      check();
    });
    if (!got) { this.stop(); return 'silent'; }
    return null;
  }

  stop() {
    if (this.listening) window.removeEventListener('devicemotion', this.onMotion);
    this.listening = false;
    this.queue.length = 0;
    this.lastStamp = -1;
    this.prev = null;
  }

  private listen() {
    if (this.listening) return;
    this.listening = true;
    this.seen = this.count = 0;
    this.rateSince = performance.now();
    window.addEventListener('devicemotion', this.onMotion);
  }

  private onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity, r = e.rotationRate;
    if (!a || !r || a.x == null || a.y == null || a.z == null || r.alpha == null || r.beta == null || r.gamma == null) return;

    const stamp = e.timeStamp;
    let dt = this.lastStamp < 0 ? 1 / 60 : (stamp - this.lastStamp) / 1000;
    this.lastStamp = stamp;
    if (!(dt > 0.002)) return;      // two events for one sample
    if (dt > 0.1) dt = 1 / 60;      // the page was in the background

    const sign = (isIOS() ? -1 : 1) * (this.invert ? -1 : 1);
    const acc: [number, number, number] = [sign * a.x, sign * a.y, sign * a.z];
    const raw = [r.alpha * DEG, r.beta * DEG, r.gamma * DEG];
    if (!this.locked) this.checkGyro(acc, raw, dt);
    const m = GYRO_MAPS[this.map];
    const gyro = [m.sign * raw[m.order[0]], m.sign * raw[m.order[1]], m.sign * raw[m.order[2]]];

    // Turn x and y from the device to the page.
    const angle = screenAngle(), c = Math.cos(angle * DEG), s = Math.sin(angle * DEG);
    this.queue.push({
      dt,
      ax: acc[0] * c - acc[1] * s, ay: acc[0] * s + acc[1] * c, az: acc[2],
      gx: gyro[0] * c - gyro[1] * s, gy: gyro[0] * s + gyro[1] * c, gz: gyro[2]
    });
    if (this.queue.length > 120) this.queue.splice(0, this.queue.length - 120);

    this.seen++;
    this.count++;
    const now = performance.now();
    if (now - this.rateSince > 1000) {
      this.info = { accelSign: sign, gyroMap: m.name, gyroChecked: this.locked, rate: Math.round(this.count * 1000 / (now - this.rateSince)), angle };
      this.count = 0;
      this.rateSince = now;
    }
  };

  /** Finds out what alpha, beta and gamma mean. For a turning phone the direction of gravity u
   *  in the device frame changes by -(w x u) dt. Each candidate predicts that change from the
   *  gyro; the one that agrees with the accelerometer wins. */
  private checkGyro(acc: [number, number, number], raw: number[], dt: number) {
    const n = Math.hypot(acc[0], acc[1], acc[2]);
    if (n < 5 || n > 15) { this.prev = null; return; }
    const u: [number, number, number] = [acc[0] / n, acc[1] / n, acc[2] / n];
    const p = this.prev;
    this.prev = u;
    if (!p) return;
    const speed = Math.hypot(raw[0], raw[1], raw[2]);
    if (speed < 0.3) return;
    const d = [u[0] - p[0], u[1] - p[1], u[2] - p[2]];
    GYRO_MAPS.forEach((m, i) => {
      const w = [m.sign * raw[m.order[0]], m.sign * raw[m.order[1]], m.sign * raw[m.order[2]]];
      const pred = [-(w[1] * p[2] - w[2] * p[1]) * dt, -(w[2] * p[0] - w[0] * p[2]) * dt, -(w[0] * p[1] - w[1] * p[0]) * dt];
      this.score[i] += pred[0] * d[0] + pred[1] * d[1] + pred[2] * d[2];
    });
    this.energy += speed * speed * dt * dt;
    if (this.energy < 0.008) return;
    let best = 0;
    for (let i = 1; i < 4; i++) if (this.score[i] > this.score[best]) best = i;
    const second = Math.max(...this.score.filter((_, i) => i !== best));
    if (this.score[best] > 0.25 * this.energy && this.score[best] > 2 * second) {
      const changed = best !== this.map;
      this.map = best;
      this.locked = true;
      if (changed) this.onRemap();
    } else if (this.energy > 0.1) {
      // No clear answer (the phone only turned about the vertical). Start again.
      this.score = [0, 0, 0, 0];
      this.energy = 0;
    }
  }
}
