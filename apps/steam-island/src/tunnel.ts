// The tunnel. tools/cut-tunnel.py bored it through the rock of the island; this lines the bore with stone, and where the train comes out
// it adds a mound of rock and grass with an arch of blocks. The other end is the arch of the model.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Mesh, MeshStandardMaterial, Path, Shape, ShapeGeometry, Vector3, type Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TUNNEL } from './island';
import { rng } from './noise';
import { flat } from './parts';
import { sweep, type Track } from './track';

const WIDE = 1.22, SPRING = 2.15;       // half the width of the way through, and the height where its round roof begins; the bore is a little wider
const ROCK = new Color(0x9a8469), GRASS = new Color(0xa1a94a);
const MOUND: [number, number][] = [[-2.15, -0.3], [-2.05, 1.1], [-1.9, 2.4], [-1.35, 3.6], [-0.45, 4.1], [0.5, 4.05], [1.35, 3.55], [1.85, 2.4], [2, 1.1], [2.1, -0.3]];     // its outline: [sideways, height]

export function buildTunnel(group: Group, track: Track, onTrack: (s: number) => Group) {
  const random = rng(5), into = track.atModel(TUNNEL.to), out = track.atModel(TUNNEL.from), start = into + 0.75;
  const add = (g: BufferGeometry, material: MeshStandardMaterial, parent: Group = group, casts = true) => {
    const m = new Mesh(g, material);
    m.castShadow = casts; m.receiveShadow = true;
    parent.add(m);
  };
  /** The outline of the way through, `more` wider on all sides. */
  const arch = (more: number, low = -0.05) => {
    const r = WIDE + more, line: [number, number][] = [[-r, low]];
    for (let i = 0; i <= 12; i++) line.push([-r * Math.cos(i / 12 * Math.PI), SPRING + r * Math.sin(i / 12 * Math.PI)]);
    line.push([r, low]);
    return line;
  };
  const outline = <T extends Path>(path: T, line: [number, number][]) => { line.forEach(([x, y], i) => { if (i) path.lineTo(x, y); else path.moveTo(x, y); }); path.closePath(); return path; };

  // The lining, with a rib now and then. A collar closes the gap between the lining and the rock at the end of the model's arch.
  const lining = flat(0x4d4136, { side: DoubleSide }), rib = flat(0x6b5b49, { side: DoubleSide });
  add(sweep(track, start, out, 26, arch(0)), lining);
  add(sweep(track, start - 0.2, out - 0.1, 26, [[-1.5, -0.04], [1.5, -0.04]]), lining, group, false);
  const ribs: BufferGeometry[] = [];
  for (let s = start + 0.9; s < out - 0.6; s += 1.25) for (const [a, b] of [[s, s + 0.22]]) {
    const inner = arch(-0.09), outer = arch(0.02);
    ribs.push(sweep(track, a, b, 1, inner));
    for (const at of [a, b]) for (let i = 1; i < inner.length; i++) ribs.push(plate(track, at, inner[i - 1], inner[i], outer[i], outer[i - 1]));
  }
  add(mergeGeometries(ribs), rib);
  const collar = outline(new Shape(), arch(1.2)), hole = outline(new Path(), arch(0));
  collar.holes.push(hole);
  add(new ShapeGeometry(collar), rib, onTrack(start));

  // The mound: rings of the outline along the track, each corner moved a little; what looks up is grass.
  const rings = 7, from = out - 5.4, corner = (i: number, j: number) => corners[i * MOUND.length + j];
  const corners: Vector3[] = [];
  for (let i = 0; i <= rings; i++) for (const [x, y] of MOUND) {
    const loose = i === rings ? 0 : 1, wide = 1 + 0.05 * (rings - i) + loose * (random() - 0.4) * 0.12;
    corners.push(track.point(from + (out - 0.12 - from) * i / rings + loose * (random() - 0.5) * 0.3, x * wide, y + (y > 0 ? loose * (random() - 0.35) * 0.35 : 0)));
  }
  const at: number[] = [], colours: number[] = [], n = new Vector3(), e = new Vector3(), shade = new Color();
  for (let i = 0; i < rings; i++) for (let j = 1; j < MOUND.length; j++) {
    const a = corner(i, j - 1), b = corner(i + 1, j - 1), c = corner(i + 1, j), d = corner(i, j);
    for (const [p, q, r] of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      n.subVectors(q, p).cross(e.subVectors(r, p)).normalize();
      shade.copy(Math.abs(n.y) > 0.6 ? GRASS : ROCK).multiplyScalar(0.9 + random() * 0.2);
      for (const v of [p, q, r]) { at.push(v.x, v.y, v.z); colours.push(shade.r, shade.g, shade.b); }
    }
  }
  const mound = new BufferGeometry();
  mound.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  mound.setAttribute('color', new BufferAttribute(new Float32Array(colours), 3));
  mound.computeVertexNormals();
  add(mound, flat(0xffffff, { vertexColors: true, side: DoubleSide }));

  // Its front, and the blocks of the arch on it.
  const front = onTrack(out), wall = outline(new Shape(), MOUND);
  wall.holes.push(outline(new Path(), arch(0, -0.2)));
  add(new ShapeGeometry(wall).translate(0, 0, -0.12), flat(ROCK.getHex()), front);
  const blocks: BufferGeometry[] = [], inside = WIDE - 0.04, thick = 0.5;
  const block = (...points: [number, number][]) => {
    const deep = 0.42 + random() * 0.1, g = new ExtrudeGeometry(outline(new Shape(), points), { depth: deep, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }).translate(0, 0, -0.3);
    shade.set(0xb09b7c).multiplyScalar(0.88 + random() * 0.24);
    const many = g.getAttribute('position').count;
    g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: many * 3 }, (_, i) => shade.toArray()[i % 3]), 3));
    blocks.push(g);
  };
  for (const side of [-1, 1]) for (let i = 0, y = -0.1; i < 4; i++, y += 0.5625) {
    const far = side * (inside + thick + (i % 2) * 0.1), near = side * (inside + 0.03);
    block([near, y + 0.04], [far, y + 0.04], [far, y + 0.52], [near, y + 0.52]);
  }
  const count = 9, gap = 0.022;
  for (let i = 0; i < count; i++) {
    const a = Math.PI * i / count + gap, b = Math.PI * (i + 1) / count - gap, far = inside + thick + (i === (count - 1) / 2 ? 0.14 : 0), near = inside + 0.03;
    block(...[[near, a], [far, a], [far, b], [near, b]].map(([r, t]): [number, number] => [r * Math.cos(t), SPRING + r * Math.sin(t)]));
  }
  add(mergeGeometries(blocks), flat(0xffffff, { vertexColors: true }), front);
}

/** A flat piece across the track at s; its corners are [sideways, height]. */
function plate(track: Track, s: number, ...[a, b, c, d]: [number, number][]) {
  const g = new BufferGeometry(), p = [a, b, c, a, c, d].flatMap(([x, y]) => track.point(s, x, y).toArray());
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  g.computeVertexNormals();
  return g;
}
