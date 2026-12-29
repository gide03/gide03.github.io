// The track: one closed loop that follows the track bed of the island model, and a helper that pulls a cross-section along it.
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

export const HALF_GAUGE = 0.46;   // the wheels of the models touch the rail 0.41 to 0.51 from the centre
export const RAIL_TOP = 0.3;       // above the track bed, which is y = 0

const N = 1024;

// The centre line of the track bed in the model (the same numbers as in tools/build-island.py): its distance from the middle of the island
// as a Fourier series in the model's own angle (counter-clockwise from +x, seen from above), in model units.
const FIT = [0.38412, 0.00224, -0.00168, -0.00477, -0.00226, 0.00109, -0.00064, 0.00141, 0.00079, -0.00033, -0.00029, 0.00013, -0.00004];
export const SCALE = 40;          // page units for one model unit (tools/build-island.py)

/** Distance of the track from the island centre in the direction theta. The model's y axis is -z here, so its angle is -theta. */
function radius(theta: number) {
  let r = FIT[0];
  for (let k = 1; 2 * k < FIT.length; k++) r += FIT[2 * k - 1] * Math.cos(k * theta) - FIT[2 * k] * Math.sin(k * theta);
  return r * SCALE;
}

export interface Near { /** Distance to the track; positive is away from the island centre. */ d: number; /** Where along the track. */ s: number }

export class Track {
  readonly length: number;
  // N points at equal distances along the track, and the direction of travel at each.
  private readonly px = new Float32Array(N);
  private readonly pz = new Float32Array(N);
  private readonly tx = new Float32Array(N);
  private readonly tz = new Float32Array(N);
  private readonly angle = new Float32Array(N);

  constructor() {
    const M = 8192, xs = new Float64Array(M + 1), zs = new Float64Array(M + 1), run = new Float64Array(M + 1);
    for (let i = 0; i <= M; i++) {
      const th = i / M * Math.PI * 2, r = radius(th);
      xs[i] = r * Math.cos(th); zs[i] = r * Math.sin(th);
      if (i) run[i] = run[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    }
    this.length = run[M];
    for (let k = 0, i = 0; k < N; k++) {
      const want = k / N * this.length;
      while (run[i + 1] < want) i++;
      const f = (want - run[i]) / (run[i + 1] - run[i]);
      this.px[k] = xs[i] + (xs[i + 1] - xs[i]) * f;
      this.pz[k] = zs[i] + (zs[i + 1] - zs[i]) * f;
      this.angle[k] = (i + f) / M * Math.PI * 2;
    }
    for (let k = 0; k < N; k++) {
      const a = (k + N - 1) % N, b = (k + 1) % N, dx = this.px[b] - this.px[a], dz = this.pz[b] - this.pz[a], l = Math.hypot(dx, dz);
      this.tx[k] = dx / l; this.tz[k] = dz / l;
    }
  }

  /** The point at distance s along the track, moved sideways by `lateral` (positive is away from the island centre). */
  point(s: number, lateral = 0, y = 0, out = new Vector3()) {
    const f = ((s / this.length) % 1 + 1) % 1 * N, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    const tx = this.tx[i] + (this.tx[j] - this.tx[i]) * u, tz = this.tz[i] + (this.tz[j] - this.tz[i]) * u, l = Math.hypot(tx, tz);
    return out.set(this.px[i] + (this.px[j] - this.px[i]) * u + tz / l * lateral, y, this.pz[i] + (this.pz[j] - this.pz[i]) * u - tx / l * lateral);
  }

  /** The direction of travel at distance s. */
  tangent(s: number, out = new Vector3()) {
    const f = ((s / this.length) % 1 + 1) % 1 * N, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f);
    return out.set(this.tx[i] + (this.tx[j] - this.tx[i]) * u, 0, this.tz[i] + (this.tz[j] - this.tz[i]) * u).normalize();
  }

  /** The track point closest to (x, z). */
  nearest(x: number, z: number): Near {
    let best = Infinity, k = 0;
    for (let i = 0; i < N; i++) {
      const dx = x - this.px[i], dz = z - this.pz[i], q = dx * dx + dz * dz;
      if (q < best) { best = q; k = i; }
    }
    const dx = x - this.px[k], dz = z - this.pz[k];
    return { d: dx * this.tz[k] - dz * this.tx[k], s: k / N * this.length + dx * this.tx[k] + dz * this.tz[k] };
  }

  /** Where along the track it passes the direction theta, seen from the island centre. */
  atAngle(theta: number) {
    theta = (theta % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    let k = 0;
    while (k < N - 1 && this.angle[k + 1] <= theta) k++;
    return k / N * this.length;
  }

  /** Where along the track it passes the model's angle `degrees` (counter-clockwise from +x, seen from above). */
  atModel(degrees: number) {
    return this.atAngle(-degrees * Math.PI / 180);
  }

  /** The shortest way along the track from s0 to s1, with a sign. */
  along(s0: number, s1: number) {
    const L = this.length;
    return (((s1 - s0) % L) + L + L / 2) % L - L / 2;
  }
}

/**
 * Pulls a cross-section along the track from s0 to s1. Each profile point is [sideways, height].
 * The faces are flat. `closed` joins the last profile point to the first, `caps` closes both ends (convex profiles only).
 */
export function sweep(track: Track, s0: number, s1: number, segments: number, profile: [number, number][], closed = false, caps = false) {
  const pos: number[] = [], a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
  const quad = (p: Vector3, q: Vector3, r: Vector3, t: Vector3) => pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z, p.x, p.y, p.z, r.x, r.y, r.z, t.x, t.y, t.z);
  const edges = closed ? profile.length : profile.length - 1;
  for (let i = 0; i < segments; i++) {
    const u = s0 + (s1 - s0) * i / segments, v = s0 + (s1 - s0) * (i + 1) / segments;
    for (let j = 0; j < edges; j++) {
      const [l0, y0] = profile[j], [l1, y1] = profile[(j + 1) % profile.length];
      quad(track.point(u, l0, y0, a), track.point(v, l0, y0, b), track.point(v, l1, y1, c), track.point(u, l1, y1, d));
    }
  }
  if (caps) for (const s of [s0, s1]) for (let j = 1; j < profile.length - 1; j++) {
    track.point(s, profile[0][0], profile[0][1], a); track.point(s, profile[j][0], profile[j][1], b); track.point(s, profile[j + 1][0], profile[j + 1][1], c);
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}
