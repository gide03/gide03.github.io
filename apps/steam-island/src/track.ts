// The track: one closed loop along the rails of the island model, and the point and direction at any distance along it.
import { CatmullRomCurve3, Vector3 } from 'three';

export const RAIL_TOP = 0.24;     // above the ground, which is y = 0

const N = 1024;

export interface Near { /** Distance to the track; positive is away from the island centre. */ d: number; /** Where along the track. */ s: number }

export class Track {
  readonly length: number;
  // N points at equal distances along the track, and the direction of travel at each.
  private readonly px = new Float32Array(N);
  private readonly pz = new Float32Array(N);
  private readonly tx = new Float32Array(N);
  private readonly tz = new Float32Array(N);

  /** `line`: points of the centre line as [x, z, x, z, ...] in page units, in the direction of travel. Distance 0 is the first point. */
  constructor(line: number[]) {
    const corners: Vector3[] = [];
    for (let i = 0; i < line.length; i += 2) corners.push(new Vector3(line[i], 0, line[i + 1]));
    const curve = new CatmullRomCurve3(corners, true, 'centripetal'), P = new Vector3();
    const M = 8192, xs = new Float64Array(M + 1), zs = new Float64Array(M + 1), run = new Float64Array(M + 1);
    for (let i = 0; i <= M; i++) {
      curve.getPoint(i / M, P);
      xs[i] = P.x; zs[i] = P.z;
      if (i) run[i] = run[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    }
    this.length = run[M];
    for (let k = 0, i = 0; k < N; k++) {
      const want = k / N * this.length;
      while (run[i + 1] < want) i++;
      const f = (want - run[i]) / (run[i + 1] - run[i]);
      this.px[k] = xs[i] + (xs[i + 1] - xs[i]) * f;
      this.pz[k] = zs[i] + (zs[i + 1] - zs[i]) * f;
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

  /** The shortest way along the track from s0 to s1, with a sign. */
  along(s0: number, s1: number) {
    const L = this.length;
    return (((s1 - s0) % L) + L + L / 2) % L - L / 2;
  }
}
