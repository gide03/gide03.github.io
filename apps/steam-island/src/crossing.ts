// The level crossing: a deck of boards over the rails, a post with a cross and two red lamps, and a barrier that closes when the train comes.
// It stands where the path leaves the island. Places are an angle of the model and a distance sideways from the track, as in stations.ts.
import {
  BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3,
  type BufferGeometry, type Material, type Object3D
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import { flat } from './parts';
import { sweep, type Track } from './track';

export const MIDDLE = 332.4;
const HALF = 1.72;                  // the deck: its middle, and how far it reaches along the track each way
const POST: [number, number] = [339.7, 2.6];
const PIVOT: [number, number] = [336.7, 2.45];      // the machine that turns the arm
const REST: [number, number] = [324.4, 2.45];       // the fork that the arm lies in
const AXLE = 1.0;                                   // height of the arm when it is closed
const OPEN = 1.42;                                  // how far the arm turns up, in radians
const WARN = 0.3, TURN = 1.15;                      // seconds that the lamps flash before the arm moves, and that the arm needs
// The gate closes late, when the train is near, so that one who follows the train sees it close.
const AHEAD = 2.3, NEAR = 9;                        // the lamps start this many seconds before the train arrives (more than WARN + TURN), and at least this far ahead of it: it can be speeding up

/** Where the train is: its front along the track, its length and its speed. */
export interface Passing { front: number; length: number; speed: number }

export function buildCrossing(group: Group, track: Track, island: Island) {
  const T = new Vector3(), P = new Vector3();
  const red = flat(0xc3272b), white = flat(0xf1eee6), iron = flat(0x2e353b), grey = flat(0x8a9097), concrete = flat(0xb9b2a4), boards = flat(0x7a5a3e, { side: DoubleSide });
  /** One mesh from all shapes of one material. */
  const part = (parent: Object3D, material: Material, ...shapes: BufferGeometry[]) => {
    const m = new Mesh(mergeGeometries(shapes), material);
    for (const g of shapes) g.dispose();
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => new BoxGeometry(w, h, d).translate(x, y, z);
  const ground = ([angle, side]: [number, number]) => {
    const p = track.point(track.atModel(angle), side, 0, new Vector3());
    return p.setY(island.height(p.x, p.z));
  };

  // The deck: boards beside and between the rails with a gap for the wheels, and a ramp on both sides.
  const middle = track.atModel(MIDDLE), top = 0.28;
  const strips: [number, number][][] = [[-1.42, -1.14], [-1.11, -0.83], [-0.8, -0.54], [-0.36, -0.13], [-0.11, 0.11], [0.13, 0.36], [0.54, 0.8], [0.83, 1.11], [1.14, 1.42]]
    .map(([a, b]) => [[a, 0.05], [a, top], [b, top], [b, 0.05]]);
  strips.push([[1.45, -0.1], [1.45, top], [2.22, -0.06], [2.22, -0.1]], [[-1.82, -0.1], [-1.82, 0.02], [-1.45, top], [-1.45, -0.1]]);
  part(group, boards, ...strips.map(profile => sweep(track, middle - HALF, middle + HALF, 8, profile, true, true)));

  // The post. Its x axis points away from the island centre, to whoever comes up the path; the cross and the lamps read from both sides.
  const post = new Group();
  post.position.copy(ground(POST));
  post.lookAt(P.copy(post.position).add(track.tangent(track.atModel(POST[0]), T)));
  group.add(post);
  part(post, concrete, new CylinderGeometry(0.34, 0.4, 0.3, 12).translate(0, 0.03, 0));
  part(post, grey, new CylinderGeometry(0.06, 0.075, 3.3, 10).translate(0, 1.7, 0), new CylinderGeometry(0.1, 0.12, 0.12, 10).translate(0, 0.22, 0));
  const blade = (turn: number, x: number, from: number, to: number) => box(0, (from + to) / 2, 0, 0.045, to - from, 0.2).rotateX(turn).translate(x, 2.88, 0);
  const turns = [[1, 0.1], [-1, 0.15]];
  part(post, white, ...turns.map(([a, x]) => blade(a, x, -0.5, 0.5)));
  part(post, red, ...turns.flatMap(([a, x]) => [blade(a, x, -0.78, -0.5), blade(a, x, 0.5, 0.78)]));
  const dark: BufferGeometry[] = [box(0, 2.12, 0, 0.07, 0.07, 0.72), new SphereGeometry(0.15, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 3.36, 0), new CylinderGeometry(0.15, 0.15, 0.03, 12).translate(0, 3.35, 0)];
  const lamps = [-0.34, 0.34].map(z => {
    dark.push(new CylinderGeometry(0.23, 0.23, 0.04, 16).rotateZ(Math.PI / 2).translate(0, 2.12, z), new CylinderGeometry(0.13, 0.13, 0.2, 12).rotateZ(Math.PI / 2).translate(0, 2.12, z));
    for (const x of [-0.17, 0.17]) dark.push(box(x, 2.27, z, 0.2, 0.025, 0.24));          // the hood over each lamp
    const light = new MeshStandardMaterial({ color: 0x5a1010, emissive: 0xff0800, emissiveIntensity: 0, roughness: 0.35 });
    part(post, light, ...[-0.11, 0.11].map(x => new SphereGeometry(0.105, 12, 8).scale(0.45, 1, 1).translate(x, 2.12, z)));
    return light;
  });
  part(post, iron, ...dark);

  // The barrier. The z axis of its group points at the fork.
  const at = ground(PIVOT), fork = ground(REST), gate = new Group(), reach = Math.hypot(fork.x - at.x, fork.z - at.z);
  gate.position.copy(at);
  gate.lookAt(P.copy(fork).setY(at.y));
  group.add(gate);
  const drop = fork.y - at.y;
  part(gate, concrete, box(0, 0.03, 0, 0.62, 0.22, 0.62), box(0, drop + 0.02, reach, 0.3, 0.2, 0.3));
  part(gate, iron, box(0, 0.52, 0, 0.34, 0.8, 0.36), box(0, 0.94, 0, 0.4, 0.05, 0.42), new CylinderGeometry(0.05, 0.05, 0.5, 10).rotateZ(Math.PI / 2).translate(0.1, AXLE + 0.06, 0));
  part(gate, grey, box(0, (drop + AXLE - 0.08) / 2, reach, 0.09, AXLE - 0.08 - drop, 0.09), box(0, AXLE - 0.06, reach, 0.24, 0.05, 0.1),
    ...[-0.1, 0.1].map(x => box(x, AXLE + 0.02, reach, 0.04, 0.18, 0.1)));
  const arm = new Group();
  arm.name = 'barrier';
  arm.position.set(0, AXLE + 0.06, 0);
  gate.add(arm);
  const stripes: BufferGeometry[][] = [[], []], count = 9, start = 0.24, long = reach + 0.16 - start;
  for (let i = 0; i < count; i++) stripes[i % 2].push(box(0, 0, start + long * (i + 0.5) / count, 0.07, 0.17 - 0.06 * i / count, long / count));
  part(arm, red, ...stripes[0]);
  part(arm, white, ...stripes[1]);
  part(arm, iron, box(0, 0, -0.08, 0.11, 0.13, 0.7), box(0, -0.03, -0.46, 0.3, 0.32, 0.22));    // the holder and the counterweight
  const tip = new MeshStandardMaterial({ color: 0x5a1010, emissive: 0xff0800, emissiveIntensity: 0, roughness: 0.35 });
  part(arm, tip, ...[0.45, 0.93].map(k => new SphereGeometry(0.06, 10, 6).translate(0, 0.095, reach * k)));

  // `shut` is 0 with the arm up and 1 with the arm down. The gate stays shut for a train that stops on its way to the crossing.
  let shut = -1, closing = false, warned = 0, reachNow = 0;
  return {
    update(time: number, dt: number, train: Passing) {
      const L = track.length, over = 2 * HALF + train.length + 0.8;
      const ahead = (((middle - HALF - train.front) % L) + L) % L;               // how far the train still has to go to the deck
      const notice = Math.min(L - over - 5, Math.max(NEAR, train.speed * AHEAD));
      if (ahead < notice || ahead > L - over) { if (!closing) reachNow = notice; closing = true; }
      else if (ahead > reachNow) closing = false;
      if (shut < 0) { shut = closing ? 1 : 0; warned = WARN; }                    // the first frame
      warned = closing ? warned + dt : 0;
      if (closing && warned >= WARN) shut = Math.min(1, shut + dt / TURN);
      if (!closing) shut = Math.max(0, shut - dt / TURN);
      arm.rotation.x = -OPEN * (1 - shut * shut * (3 - 2 * shut));
      const left = time * 1.6 % 1 < 0.5;
      lamps[0].emissiveIntensity = closing && left ? 1.7 : 0;
      lamps[1].emissiveIntensity = closing && !left ? 1.7 : 0;
      tip.emissiveIntensity = closing ? 1.5 : 0;
    }
  };
}
