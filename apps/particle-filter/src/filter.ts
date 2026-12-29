// A particle filter for the pose of a robot on a field with coloured posts at known places. It knows nothing of the page or the simulator.
// Units: metres and radians. x to the right, y up, heading counter-clockwise from x.

export interface Pose { x: number; y: number; a: number }
export interface Landmark { x: number; y: number }
/** What the camera says about one post: which one, how far, and in which direction seen from the robot. */
export interface Sighting { id: number; range: number; bearing: number }
export interface Estimate extends Pose { share: number }   // share: the part of the particles that agrees with the estimate

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Random numbers with a seed, so that a test gives the same result every time. */
export function random(seed: number) {
  let s = seed >>> 0;
  const uniform = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, gauss };
}
export type Random = ReturnType<typeof random>;

const CELL = 0.5, NEAR = 0.8;   // the estimate: size of a vote cell, and the radius around the winner

export class ParticleFilter {
  n: number;
  x: Float64Array;
  y: Float64Array;
  a: Float64Array;
  w: Float64Array;
  /** Set these to what is known about the sensors. */
  wheelNoise = 0.03;     // spread of a wheel's distance after one metre, in metres
  rangeNoise = 0.1;      // as a part of the range
  bearingNoise = 0.05;
  /** How much one picture counts. Pictures shortly after each other repeat the same error, so they are not independent measurements. */
  trust = 0.1;
  private slow = 0;
  private fast = 0;
  private readonly field: { w: number; h: number };
  private readonly marks: Landmark[];
  private readonly wheelBase: number;
  private readonly rnd: Random;

  constructor(n: number, field: { w: number; h: number }, marks: Landmark[], wheelBase: number, rnd: Random) {
    this.n = n;
    this.field = field;
    this.marks = marks;
    this.wheelBase = wheelBase;
    this.rnd = rnd;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.a = new Float64Array(n);
    this.w = new Float64Array(n);
    this.scatter();
  }

  /** The robot can be anywhere. */
  scatter() {
    const { uniform } = this.rnd;
    for (let i = 0; i < this.n; i++) {
      this.x[i] = (uniform() - 0.5) * this.field.w;
      this.y[i] = (uniform() - 0.5) * this.field.h;
      this.a[i] = (uniform() - 0.5) * 2 * Math.PI;
    }
    this.w.fill(1 / this.n);
    this.slow = this.fast = 0;
  }

  /** 1. Predict: move every particle as the encoders say, each with its own random error. */
  predict(left: number, right: number) {
    const sl = this.wheelNoise * Math.sqrt(Math.abs(left)), sr = this.wheelNoise * Math.sqrt(Math.abs(right));
    for (let i = 0; i < this.n; i++) {
      const l = left + sl * this.rnd.gauss(), r = right + sr * this.rnd.gauss();
      const d = (l + r) / 2, turn = (r - l) / this.wheelBase, mid = this.a[i] + turn / 2;
      this.x[i] += d * Math.cos(mid);
      this.y[i] += d * Math.sin(mid);
      this.a[i] = wrap(this.a[i] + turn);
    }
  }

  /** 2. Weigh: a particle that explains what the camera saw gets a high weight. 3. Resample when few particles carry the weight. */
  update(seen: Sighting[]) {
    if (!seen.length) return;
    let sum = 0, mean = 0;
    for (let i = 0; i < this.n; i++) {
      let e = 0;
      for (const s of seen) {
        const dx = this.marks[s.id].x - this.x[i], dy = this.marks[s.id].y - this.y[i];
        const er = (s.range - Math.hypot(dx, dy)) / (0.05 + this.rangeNoise * s.range);
        const eb = wrap(s.bearing - wrap(Math.atan2(dy, dx) - this.a[i])) / this.bearingNoise;
        e += er * er + eb * eb;
      }
      const outside = Math.abs(this.x[i]) > this.field.w / 2 || Math.abs(this.y[i]) > this.field.h / 2;
      const fit = outside ? 0 : Math.exp(-0.5 * this.trust * e);
      mean += this.w[i] * (outside ? 0 : Math.exp(-0.5 * e / seen.length));
      this.w[i] *= fit + 1e-9;      // the small part keeps one wrong sighting from killing every particle
      sum += this.w[i];
    }
    for (let i = 0; i < this.n; i++) this.w[i] /= sum;

    // When the fit is suddenly much worse than it used to be, the robot is not where the particles are: try new places.
    this.slow += (this.slow ? 0.02 : 1) * (mean - this.slow);
    this.fast += (this.fast ? 0.2 : 1) * (mean - this.fast);
    const lost = this.slow > 0 ? Math.max(0, 1 - 2 * this.fast / this.slow) : 0;

    let squares = 0;
    for (let i = 0; i < this.n; i++) squares += this.w[i] * this.w[i];
    if (1 / squares < this.n / 2 || lost > 0) this.resample(this.n, 0.3 * lost, seen);
  }

  /** Draws n new particles: a heavy one several times, a light one hardly ever. A part of them is placed where the camera's sighting fits. */
  resample(n: number, fresh = 0, seen: Sighting[] = []) {
    const { uniform } = this.rnd;
    const x = new Float64Array(n), y = new Float64Array(n), a = new Float64Array(n);
    let k = 0, total = this.w[0];
    const start = uniform();
    for (let i = 0; i < n; i++) {
      const at = (i + start) / n;
      while (at > total && k < this.n - 1) total += this.w[++k];
      x[i] = this.x[k]; y[i] = this.y[k]; a[i] = this.a[k];
      if (seen.length && uniform() < fresh) {
        const s = seen[Math.floor(uniform() * seen.length)], from = uniform() * 2 * Math.PI, m = this.marks[s.id];
        const range = s.range * (1 + this.rangeNoise * this.rnd.gauss());
        x[i] = m.x + range * Math.cos(from);
        y[i] = m.y + range * Math.sin(from);
        a[i] = wrap(from + Math.PI - s.bearing);
      }
    }
    this.n = n; this.x = x; this.y = y; this.a = a;
    this.w = new Float64Array(n).fill(1 / n);
  }

  /** The place where most of the weight is. A plain mean of all particles would lie between two groups, where no particle is. */
  estimate(): Estimate {
    const cols = Math.ceil(this.field.w / CELL) + 2, rows = Math.ceil(this.field.h / CELL) + 2;
    const votes = new Float64Array(cols * rows);
    const cell = (i: number) => {
      const c = Math.floor((this.x[i] + this.field.w / 2) / CELL) + 1, r = Math.floor((this.y[i] + this.field.h / 2) / CELL) + 1;
      return Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c));
    };
    for (let i = 0; i < this.n; i++) votes[cell(i)] += this.w[i];
    let best = 0;
    for (let i = 1; i < votes.length; i++) if (votes[i] > votes[best]) best = i;
    const cx = ((best % cols) - 0.5) * CELL - this.field.w / 2, cy = (Math.floor(best / cols) - 0.5) * CELL - this.field.h / 2;
    let x = 0, y = 0, c = 0, s = 0, share = 0;
    for (let i = 0; i < this.n; i++) {
      if (Math.hypot(this.x[i] - cx, this.y[i] - cy) > NEAR) continue;
      const w = this.w[i];
      share += w;
      x += w * this.x[i]; y += w * this.y[i];
      c += w * Math.cos(this.a[i]); s += w * Math.sin(this.a[i]);
    }
    return share > 0 ? { x: x / share, y: y / share, a: Math.atan2(s, c), share } : { x: cx, y: cy, a: 0, share: 0 };
  }
}
