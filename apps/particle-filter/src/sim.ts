// The robot, its encoders and the field. The camera is in vision.ts, because it looks at the drawn picture.
import { ParticleFilter, random, wrap, type Estimate, type Pose, type Sighting } from './filter.ts';

export const FIELD = { w: 9, h: 6 };
/** Four posts in the corners, each with its own colour (hue in degrees). */
export const POSTS = [
  { x: -4.5, y: -3, hue: 0, colour: '#ff0000' },
  { x: 4.5, y: -3, hue: 55, colour: '#ffea00' },
  { x: 4.5, y: 3, hue: 220, colour: '#0055ff' },
  { x: -4.5, y: 3, hue: 305, colour: '#ff00ea' }
];
export const POST_HEIGHT = 0.8;
export const DT = 0.02;            // 50 encoder readings per second
export const LOOK = 5;             // one camera picture per 5 encoder readings
const WHEEL_BASE = 0.3, SPEED = 0.8, TICK = 0.002;    // one encoder tick is 2 mm of travel
const ROUTE = [[3.2, 1.6], [0, 0], [-3.2, -1.6], [-3.4, 1.2], [-1.6, 1.9], [0, 0], [1.6, -1.9], [3.4, -1.2]];
const KEEP = 600;                  // error samples: 60 s at 10 per second

export interface Settings { particles: number; encoder: number; camera: number; vision: boolean }
export const DEFAULTS: Settings = { particles: 1000, encoder: 0.03, camera: 0.08, vision: true };

export class Sim {
  set: Settings = { ...DEFAULTS };
  time = 0;
  truth: Pose = { x: -3.2, y: -1.6, a: 2 };
  odometry: Pose = { ...this.truth };
  best: Estimate;
  readonly filter: ParticleFilter;
  readonly errors: { filter: number; odometry: number }[] = [];
  private target = 3;
  private ticks = 0;
  private restLeft = 0;
  private restRight = 0;
  private readonly rnd;

  constructor(seed = 1) {
    this.rnd = random(seed);
    this.filter = new ParticleFilter(this.set.particles, FIELD, POSTS, WHEEL_BASE, this.rnd);
    this.best = this.filter.estimate();
    this.apply({});
  }

  apply(change: Partial<Settings>) {
    this.set = { ...this.set, ...change };
    const f = this.filter;
    // The filter knows how good its sensors are. On a real robot these numbers come from measurements.
    f.wheelNoise = 0.006 + 0.5 * this.set.encoder;
    f.rangeNoise = 0.06 + this.set.camera;
    f.bearingNoise = 0.03 + 0.3 * this.set.camera;
    if (f.n !== this.set.particles) f.resample(this.set.particles);
  }

  /** One encoder reading. Returns true when the camera should look. */
  step(): boolean {
    // The robot follows its route by itself: it steers with its true place, not with the estimate.
    const p = this.truth, [tx, ty] = ROUTE[this.target];
    if (Math.hypot(tx - p.x, ty - p.y) < 0.35) this.target = (this.target + 1) % ROUTE.length;
    const off = wrap(Math.atan2(ty - p.y, tx - p.x) - p.a);
    const v = SPEED * Math.max(0.15, Math.cos(off)), turn = Math.max(-1.8, Math.min(1.8, 2.5 * off));
    move(p, v * DT, turn * DT);

    // Encoders: one wheel reads a little too much and the other too little, each slips at random, and only whole ticks count.
    const e = this.set.encoder, left = (v - turn * WHEEL_BASE / 2) * DT, right = (v + turn * WHEEL_BASE / 2) * DT;
    this.restLeft += left * (1 - e / 2) + 0.3 * e * Math.sqrt(Math.abs(left)) * this.rnd.gauss();
    this.restRight += right * (1 + e / 2) + 0.3 * e * Math.sqrt(Math.abs(right)) * this.rnd.gauss();
    const l = Math.round(this.restLeft / TICK) * TICK, r = Math.round(this.restRight / TICK) * TICK;
    this.restLeft -= l; this.restRight -= r;

    move(this.odometry, (l + r) / 2, (r - l) / WHEEL_BASE);
    this.filter.predict(l, r);
    this.time += DT;
    if (++this.ticks % LOOK) return false;
    this.measure();
    return this.set.vision;
  }

  /** Adds the error of the camera setting to what the picture gave, and hands it to the filter. */
  see(seen: Sighting[]): Sighting[] {
    const c = this.set.camera, noisy = seen.map(s => ({
      id: s.id, range: Math.max(0.1, s.range * (1 + c * this.rnd.gauss())), bearing: s.bearing + 0.3 * c * this.rnd.gauss()
    }));
    this.filter.update(noisy);
    return noisy;
  }

  /** Picks the robot up and puts it down elsewhere. No sensor reports this. */
  kidnap() {
    const from = { ...this.truth }, { uniform } = this.rnd;
    do this.truth = { x: (uniform() - 0.5) * 7, y: (uniform() - 0.5) * 4, a: (uniform() - 0.5) * 2 * Math.PI };
    while (Math.hypot(this.truth.x - from.x, this.truth.y - from.y) < 3);
  }

  private measure() {
    this.best = this.filter.estimate();
    const far = (p: Pose) => Math.hypot(p.x - this.truth.x, p.y - this.truth.y);
    this.errors.push({ filter: far(this.best), odometry: far(this.odometry) });
    if (this.errors.length > KEEP) this.errors.shift();
  }
}

function move(p: Pose, d: number, turn: number) {
  p.x += d * Math.cos(p.a + turn / 2);
  p.y += d * Math.sin(p.a + turn / 2);
  p.a = wrap(p.a + turn);
}
