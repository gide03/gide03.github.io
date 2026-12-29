// The island: where the ground is, how high, and the mesh for its top and its rock underside.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { fbm, noise, smoothstep } from './noise';
import type { Track } from './track';

const DEG = Math.PI / 180;
export const TUNNEL_ANGLE = 250 * DEG;   // directions seen from the island centre
export const STREAM_ANGLE = 35 * DEG;
export const STATION_ANGLE = 110 * DEG;
export const TUNNEL_HALF = 3.3;          // half the tunnel length, along the track
export const WATER_Y = -0.35;
export const LAKE = { x: 3.5 * Math.cos(STREAM_ANGLE), z: 3.5 * Math.sin(STREAM_ANGLE), r: 2.7 };
const DEPTH = 13;                        // how far the rock hangs below the rim

/** Distance of the island edge from the centre in the direction theta. */
export function rim(theta: number) {
  return 13.2 + 0.6 * Math.sin(2 * theta + 0.5) + 0.35 * Math.sin(5 * theta + 2) + 0.2 * Math.sin(9 * theta);
}

export class Land {
  readonly tunnelS: number;
  readonly stationS: number;
  readonly bridgeS: number;
  private readonly tunnelAt = new Vector3();
  private readonly tunnelDir = new Vector3();

  constructor(private readonly track: Track) {
    this.tunnelS = track.atAngle(TUNNEL_ANGLE);
    this.stationS = track.atAngle(STATION_ANGLE);
    this.bridgeS = track.atAngle(STREAM_ANGLE);
    track.point(this.tunnelS, 0, 0, this.tunnelAt);
    track.tangent(this.tunnelS, this.tunnelDir);
  }

  /** How much of the lake or the stream is at (x, z): 0 is dry land, 1 is the deepest water. */
  water(x: number, z: number) {
    const lake = 1 - smoothstep(1.3, 2.6, Math.hypot(x - LAKE.x, z - LAKE.z));
    const ux = Math.cos(STREAM_ANGLE), uz = Math.sin(STREAM_ANGLE), dx = x - LAKE.x, dz = z - LAKE.z;
    const stream = dx * ux + dz * uz > 0 ? 1 - smoothstep(0.35, 0.95, Math.abs(dx * uz - dz * ux)) : 0;
    return Math.max(lake, stream);
  }

  /** Height of the ground at (x, z). */
  height(x: number, z: number) {
    const near = this.track.nearest(x, z), side = Math.abs(near.d);
    const fromTunnel = Math.abs(this.track.along(this.tunnelS, near.s)), fromStation = Math.abs(this.track.along(this.stationS, near.s));
    let h = 0.42 * fbm(x * 0.18, z * 0.18) + 0.12 * fbm(x * 0.6 + 40, z * 0.6);

    // The mountain, in a straight frame at the middle of the tunnel: a along the track, d away from the island centre.
    const mx = x - this.tunnelAt.x, mz = z - this.tunnelAt.z, t = this.tunnelDir;
    const a = mx * t.x + mz * t.z, d = mx * t.z - mz * t.x, u = -d;
    const across = Math.max(0, 1 - (a / 5.2) ** 4);
    const flank = d > 0 ? 1 - smoothstep(1.8, 3.9, d) : 1 - smoothstep(4.5, 8, u);
    const peak = d > 0 ? 0 : 0.75 * Math.exp(-(((u - 3.8) / 2.4) ** 2) - (a / 3) ** 2);
    let mountain = 5.2 * (across * flank + peak) * (0.82 + 0.36 * fbm(x * 0.35 + 9, z * 0.35));
    const inTunnel = fromTunnel < TUNNEL_HALF;
    if (inTunnel && side < 1.9) mountain = Math.max(mountain, 4.5);      // rock above the tunnel
    h += mountain;

    if (!inTunnel) h *= smoothstep(1.15, 2.9, side);                     // flat ground under the track
    if (near.d < 0) h *= 1 - 0.85 * (1 - smoothstep(3.8, 5.2, fromStation)) * (1 - smoothstep(3.4, 4.6, side));   // and at the station
    const wet = this.water(x, z);
    h = h * (1 - wet) - 0.9 * wet;
    return h - 0.5 * (1 - smoothstep(0, 1, rim(Math.atan2(z, x)) - Math.hypot(x, z)));   // a round edge
  }

  /** The island mesh: flat faces, each with its own colour. */
  build() {
    const RINGS = 60, SEGS = 220, UNDER = 22;
    const rows = RINGS + UNDER + 1, cols = SEGS + 1, p = new Float32Array(rows * cols * 3), under = new Uint8Array(rows);
    for (let j = 0; j <= SEGS; j++) {
      const th = (j % SEGS) / SEGS * Math.PI * 2, R = rim(th), cx = Math.cos(th), cz = Math.sin(th);
      let edge = 0;
      for (let i = 0; i <= RINGS; i++) {
        const r = i / RINGS * R, o = (i * cols + j) * 3;
        p[o] = r * cx; p[o + 2] = r * cz; edge = p[o + 1] = this.height(r * cx, r * cz);
      }
      const lump = 0.7 + 0.6 * noise(cx * 2.2 + 5, cz * 2.2 + 5);      // some parts hang deeper
      for (let k = 1; k <= UNDER; k++) {
        const s = k / UNDER, o = ((RINGS + k) * cols + j) * 3;
        const r = R * (1 - s) ** 0.55 * (1 + 0.16 * (noise(cx * 3 + s * 5, cz * 3 + s * 5) - 0.5) * Math.min(1, s * 6));
        p[o] = r * cx; p[o + 2] = r * cz;
        p[o + 1] = edge - 0.9 * Math.min(1, s * 12) - DEPTH * s ** 1.15 * lump;
        under[RINGS + k] = 1;
      }
    }

    const pos: number[] = [], col: number[] = [];
    const A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3(), e = new Vector3(), c = new Color();
    const GRASS = new Color(0x74b455), GRASS2 = new Color(0x8cc763), ALPINE = new Color(0x5f8f4e), ROCK = new Color(0x8f887d), ROCK2 = new Color(0x6f6a62),
      SNOW = new Color(0xf5f7fa), SAND = new Color(0xc2b083), SOIL = new Color(0x8a6646), DEEP = new Color(0x5d5650);
    const at = (i: number, j: number, out: Vector3) => out.fromArray(p, (i * cols + j) * 3);
    const face = (below: boolean, s: number) => {
      n.subVectors(B, A).cross(e.subVectors(C, A)).normalize();
      const x = (A.x + B.x + C.x) / 3, y = (A.y + B.y + C.y) / 3, z = (A.z + B.z + C.z) / 3, v = noise(x * 1.7, z * 1.7);
      if (below) {
        if (s < 0.09) c.copy(SOIL).lerp(ROCK2, v * 0.4);
        else c.copy(ROCK2).lerp(DEEP, Math.min(1, s * 1.2)).lerp(ROCK, noise(x * 0.9 + y, z * 0.9 - y) * 0.45);
      }
      else if (y < WATER_Y + 0.12) c.copy(SAND);
      else if (y > 7 && n.y > 0.5) c.copy(SNOW);
      else if (n.y < 0.74) c.copy(ROCK).lerp(ROCK2, v);
      else if (y > 3.2) c.copy(ALPINE).lerp(ROCK, smoothstep(3.2, 6.5, y));
      else c.copy(GRASS).lerp(GRASS2, v);
      for (const q of [A, B, C]) { pos.push(q.x, q.y, q.z); col.push(c.r, c.g, c.b); }
    };
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < SEGS; j++) {
      const below = under[i + 1] === 1, s = (i + 1 - RINGS) / UNDER;
      // (i, j) (i+1, j) (i+1, j+1) (i, j+1), wound so that the top faces up and the underside faces out
      if (i > 0) { at(i, j, A); at(i, j + 1, B); at(i + 1, j + 1, C); face(below, s); }
      if (i < rows - 2) { at(i, j, A); at(i + 1, j + 1, B); at(i + 1, j, C); face(below, s); }
    }

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.computeVertexNormals();
    const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
