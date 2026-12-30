// The birds around the big tree. They fly in small groups with a leader who picks the next place to go; the others follow and keep their distance.
// At night they fly into the crown and stay there; in the morning they come out one after the other.
import { BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3, type Mesh } from 'three';

const COLOURS = [0xf4f1ea, 0xf4f1ea, 0xdfe7ee, 0xf0c987, 0x9cc4e4, 0xe88f74];
const SLOW = 3, FAST = 6.2, LOW = 6.8, HIGH = 21;

interface Bird {
  p: Vector3; v: Vector3; leader: Bird | null; offset: Vector3; goal: Vector3;
  way: number;      // around the tree: 1 or -1
  angle: number; bank: number; phase: number; beat: number; rest: number; size: number; flap: number;
  state: 'out' | 'home' | 'inside'; wait: number;
}

/** One bird, 1 from wing tip to wing tip, flying along +z. `wing` is how far a corner is out on the wing, with the side as its sign. */
function shape() {
  const position: number[] = [], colour: number[] = [], wing: number[] = [];
  const face = (tone: [number, number, number], ...corners: [number, number, number][]) => {
    for (const [x, y, z] of corners) { position.push(x, y, z); colour.push(...tone); wing.push(Math.abs(x) > 0.055 ? x : 0); }
  };
  const back: [number, number, number] = [0.8, 0.8, 0.8], belly: [number, number, number] = [1, 1, 1], tip: [number, number, number] = [0.42, 0.42, 0.46], beak: [number, number, number] = [1, 0.5, 0.12];
  const ring: [number, number, number][] = [[0, 0.055, 0.1], [0.055, 0, 0.08], [0, -0.055, 0.1], [-0.055, 0, 0.08]], nose: [number, number, number] = [0, 0.02, 0.3], end: [number, number, number] = [0, 0.012, -0.26];
  for (let i = 0; i < 4; i++) {
    const a = ring[i], b = ring[(i + 1) % 4], tone = i === 0 || i === 3 ? back : belly;
    face(tone, a, b, nose); face(tone, b, a, end);
  }
  face(beak, [0.014, 0.022, 0.275], [-0.014, 0.022, 0.275], [0, 0.008, 0.36]);
  face(back, [0, 0.014, -0.18], [0.075, 0.014, -0.37], [-0.075, 0.014, -0.37]);
  for (const side of [1, -1]) {
    const x = (d: number) => d * side;
    face(back, [x(0.03), 0.02, 0.13], [x(0.25), 0.02, 0.15], [x(0.03), 0.02, -0.08]);
    face(back, [x(0.25), 0.02, 0.15], [x(0.25), 0.02, -0.04], [x(0.03), 0.02, -0.08]);
    face(tip, [x(0.25), 0.02, 0.15], [x(0.5), 0.02, -0.03], [x(0.25), 0.02, -0.04]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('color', new Float32BufferAttribute(colour, 3));
  g.setAttribute('wing', new Float32BufferAttribute(wing, 1));
  g.computeVertexNormals();
  return g;
}

export class Birds {
  readonly mesh: InstancedMesh;
  private readonly birds: Bird[] = [];
  private readonly flap: InstancedBufferAttribute;
  private readonly crown = new Vector3();
  private readonly reach = new Vector3();
  private night = false;

  /** `tree`: the big tree. */
  constructor(tree: Mesh, count: number) {
    // The crown is the upper part of the tree: an egg around its corners.
    const at = tree.geometry.getAttribute('position'), low = new Vector3(1e9, 1e9, 1e9), high = new Vector3(-1e9, -1e9, -1e9), P = new Vector3();
    let top = 0;
    for (let i = 0; i < at.count; i++) top = Math.max(top, at.getY(i));
    for (let i = 0; i < at.count; i++) if (at.getY(i) > top * 0.55) { P.fromBufferAttribute(at, i); low.min(P); high.max(P); }
    this.crown.addVectors(low, high).multiplyScalar(0.5).add(tree.position);
    this.reach.subVectors(high, low).multiplyScalar(0.5);

    const g = shape();
    g.setAttribute('flap', this.flap = new InstancedBufferAttribute(new Float32Array(count), 1).setUsage(DynamicDrawUsage));
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: 2 });
    material.onBeforeCompile = shader => {
      // The inner wing turns at the shoulder; the outer wing turns further, so the wing bends.
      shader.vertexShader = 'attribute float wing, flap;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float far = abs(wing), inner = min(far, 0.25), outer = far - inner, bend = flap * 1.6 - 0.25;
        if (far > 0.0) { transformed.x = sign(wing) * (inner * cos(flap) + outer * cos(bend)); transformed.y += inner * sin(flap) + outer * sin(bend); }`);
    };
    this.mesh = new InstancedMesh(g, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);

    let leader: Bird | null = null, left = 0;
    for (let i = 0; i < count; i++) {
      if (left-- <= 0) { leader = null; left = Math.floor(Math.random() * 3.5); }      // groups of one to four
      const angle: number = leader ? leader.angle : Math.random() * Math.PI * 2;
      const bird: Bird = {
        p: new Vector3(), v: new Vector3(), leader, goal: new Vector3(), offset: new Vector3((Math.random() - 0.5) * 3.5, (Math.random() - 0.5) * 1.8, (Math.random() - 0.5) * 3.5),
        way: leader ? leader.way : Math.random() < 0.5 ? 1 : -1, angle, bank: 0, phase: Math.random() * 6, beat: 1, rest: Math.random() * 3,
        size: 1.6 + Math.random() * 0.5, flap: 0, state: 'out', wait: 0
      };
      this.choose(bird);
      if (leader) bird.p.copy(leader.p).add(bird.offset); else bird.p.copy(bird.goal);
      this.choose(bird);
      bird.v.subVectors(bird.goal, bird.p).setLength(4.5);
      leader ??= bird;
      this.birds.push(bird);
      this.mesh.setColorAt(i, new Color(COLOURS[Math.floor(Math.random() * COLOURS.length)]));
    }
    this.update(0);
  }

  /** The next place to fly to: further around the tree, higher or lower. Now and then a bird turns back. */
  private choose(b: Bird) {
    if (Math.random() < 0.14) b.way = -b.way;
    b.angle += b.way * (0.5 + Math.random() * 0.9);
    const y = Math.random() < 0.35 ? LOW + Math.random() * 2 : LOW + 2 + Math.random() * (HIGH - LOW - 2), far = Math.max(this.reach.x, this.reach.z) + 1.5 + Math.random() * 5;
    b.goal.set(this.crown.x + Math.cos(b.angle) * far, y, this.crown.z + Math.sin(b.angle) * far);
  }

  /** `now`: nobody is seen flying home, as when the page opens at night. */
  setNight(on: boolean, now = false) {
    if (on === this.night) return;
    this.night = on;
    for (const b of this.birds) {
      b.wait = Math.random() * (on ? 2.5 : 5);
      if (on && now) { b.state = 'inside'; b.p.copy(this.crown); }
    }
  }

  update(dt: number) {
    const { birds, crown, reach } = this, D = new Vector3(), N = new Vector3(), side = new Vector3(), up = new Vector3(), ahead = new Vector3(), m = new Matrix4();
    birds.forEach((b, i) => {
      if ((b.wait -= dt) < 0) {
        if (this.night && b.state === 'out') b.state = 'home';
        else if (!this.night && b.state === 'home') b.state = 'out';
        else if (!this.night && b.state === 'inside') {      // out of the leaves, on the side where it wants to go
          b.state = 'out';
          this.choose(b);
          D.subVectors(b.goal, crown).setY(0).normalize();
          b.p.copy(crown).addScaledVector(D, reach.x * 0.7);
          b.v.copy(D).multiplyScalar(4);
        }
      }
      if (b.state === 'inside') { this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0)); return; }

      // Where to: the goal, the place beside the leader, or the tree.
      const boss = b.leader?.state === 'out' ? b.leader : null;
      if (b.state === 'home') D.subVectors(crown, b.p);
      else if (boss) D.copy(boss.p).addScaledVector(boss.v, 0.5).add(b.offset).sub(b.p);
      else {
        D.subVectors(b.goal, b.p);
        if (D.lengthSq() < 9) this.choose(b);
      }
      const near = D.length();
      D.multiplyScalar((boss ? Math.min(FAST, 3.4 + near * 0.7) : 4.6) / (near || 1)).sub(b.v).multiplyScalar(boss ? 1.1 : 0.85);

      // Keep away from each other and from the crown, and stay above the garden.
      for (const o of birds) if (o !== b && o.state !== 'inside') {
        const d = N.subVectors(b.p, o.p).length();
        if (d < 1.7 && d > 0) D.addScaledVector(N, (1.7 - d) * 4 / d);
      }
      N.subVectors(b.p, crown).divide(reach);
      const depth = N.length();      // 1 is the edge of the crown
      if (b.state === 'home') { if (depth < 0.72) { b.state = 'inside'; } }
      else if (depth < 1.3) D.addScaledVector(N.divide(reach).normalize(), (1.3 - depth) * 26);
      const trunk = Math.hypot(N.x = b.p.x - crown.x, N.z = b.p.z - crown.z);
      if (b.state === 'out' && trunk < 6.5) D.addScaledVector(N.setY(0).normalize(), (6.5 - trunk) * 5);
      if (b.p.y < LOW) D.y += (LOW - b.p.y) * 4;
      // A little unrest, so no two birds draw the same line.
      b.phase += dt;
      D.x += Math.sin(b.phase * 1.3 + i * 2.1) * 0.9; D.y += Math.sin(b.phase * 0.9 + i * 4.7) * 0.8; D.z += Math.cos(b.phase * 1.1 + i * 3.3) * 0.9;
      D.clampLength(0, 9);

      ahead.copy(b.v).normalize();
      side.set(ahead.z, 0, -ahead.x).normalize();
      b.bank += (Math.max(-0.95, Math.min(0.95, D.dot(side) * 0.2)) - b.bank) * Math.min(1, dt * 3);
      b.v.addScaledVector(D, dt);
      b.v.y = Math.max(-2.2, Math.min(2.2, b.v.y));
      b.v.clampLength(SLOW, FAST);
      b.p.addScaledVector(b.v, dt);

      // It beats its wings to climb, and otherwise by turns beats and glides.
      if ((b.rest -= dt) < 0) { b.beat = b.beat ? 0 : 1; b.rest = b.beat ? 1 + Math.random() * 2.2 : 0.6 + Math.random() * 1.5; }
      const work = b.v.y > 0.7 || b.state === 'home' ? 1 : b.beat;
      b.angle = boss ? boss.angle : b.angle;
      b.flap += ((work ? 0.12 + 0.72 * Math.sin(b.phase * (16 - b.size * 3) + i) : 0.16) - b.flap) * Math.min(1, dt * 22);
      this.flap.setX(i, b.flap);

      ahead.copy(b.v).normalize();
      side.set(ahead.z, 0, -ahead.x).normalize();
      up.crossVectors(ahead, side);
      N.copy(side).multiplyScalar(Math.cos(b.bank)).addScaledVector(up, -Math.sin(b.bank));
      up.crossVectors(ahead, N);
      m.makeBasis(N, up, ahead).scale(side.setScalar(b.size)).setPosition(b.p);
      this.mesh.setMatrixAt(i, m);
    });
    this.flap.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
  }
}
