// The small rope bridge from the garden to the foot of the big tree: steps and a landing, boards that hang between two pairs of posts, and a
// platform against the trunk. tools/cut-tree.py takes the old one out of the island model.
import { BoxGeometry, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, TubeGeometry, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flat } from './parts';

const START = new Vector3(2.7, 0, 1.8), TURN = -21.8 * Math.PI / 180;   // where it meets the trunk; its x axis points away from the tree
const NEAR = 0.3, FAR = 3.4;                                            // the two pairs of posts, along the bridge
const SIDE = 0.66;                                                      // the posts and the ropes, sideways
const DECK = 0.74, SAG = 0.26;                                          // height of the deck at the posts, and how much lower it hangs in the middle
const RAIL = 0.72;                                                      // height of the hand rope above the deck
const GROUND = -0.45;                                                   // the legs end here, in the ground
const BOARDS = [0x8a6240, 0x7c5636, 0x966c47];

export function buildRopeBridge(group: Group) {
  const bridge = new Group();
  bridge.position.copy(START);
  bridge.rotation.y = TURN;
  group.add(bridge);
  const part = (material: Material, shapes: BufferGeometry[]) => {
    const m = new Mesh(mergeGeometries(shapes), material);
    for (const g of shapes) g.dispose();
    m.castShadow = m.receiveShadow = true;
    bridge.add(m);
  };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => new BoxGeometry(w, h, d).translate(x, y, z);

  // Boards, each in one of three tones of wood.
  const boards: BufferGeometry[] = [];
  const board = (g: BufferGeometry) => {
    const c = new Color(BOARDS[boards.length * 7 % 5 % 3]), n = g.getAttribute('position').count;
    g.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    boards.push(g);
  };
  /** Height of the hanging deck: 0 at the posts, -SAG halfway. */
  const hang = (x: number) => SAG * (((x - (NEAR + FAR) / 2) / ((FAR - NEAR) / 2)) ** 2 - 1);
  const count = 13, first = NEAR + 0.14, step = (FAR - NEAR - 0.28) / (count - 1);
  for (let i = 0; i < count; i++) {
    const x = first + i * step, slope = Math.atan2(hang(x + 0.05) - hang(x - 0.05), 0.1);
    board(new BoxGeometry(step - 0.035, 0.06, 1.24 + 0.05 * (i % 3 - 1)).rotateZ(slope).translate(x, DECK - 0.03 + hang(x), 0));
  }
  for (let x = -0.85; x < NEAR + 0.1; x += 0.23) board(box(x, DECK - 0.03, 0, 0.2, 0.06, 1.5));       // the platform; its inner end is in the trunk
  for (let x = FAR + 0.02; x < FAR + 0.6; x += 0.23) board(box(x, DECK - 0.03, 0, 0.2, 0.06, 1.5));   // the landing
  for (const [x, y] of [[4.1, 0.5], [4.38, 0.26], [4.66, 0.02]]) board(box(x, y, 0, 0.3, 0.07, 1.16));   // the steps
  part(flat(0xffffff, { vertexColors: true }), boards);

  // Beams, legs and posts.
  const beams: BufferGeometry[] = [box(-0.25, DECK - 0.13, 0.5, 1.2, 0.14, 0.12), box(-0.25, DECK - 0.13, -0.5, 1.2, 0.14, 0.12), box(FAR + 0.24, DECK - 0.13, 0.5, 0.66, 0.14, 0.12), box(FAR + 0.24, DECK - 0.13, -0.5, 0.66, 0.14, 0.12)];
  for (const z of [-0.5, 0.5]) {
    beams.push(new BoxGeometry(1.3, 0.16, 0.08).rotateZ(-0.71).translate(4.36, 0.16, z));             // the sides of the steps
    beams.push(new CylinderGeometry(0.055, 0.065, DECK - GROUND, 7).translate(FAR + 0.48, (DECK + GROUND) / 2 - 0.08, z));
  }
  for (const x of [NEAR, FAR]) for (const z of [-SIDE - 0.08, SIDE + 0.08]) {
    const top = DECK + RAIL + 0.16;
    beams.push(new CylinderGeometry(0.095, 0.115, top - GROUND, 8).translate(x, (top + GROUND) / 2, z), new ConeGeometry(0.125, 0.12, 8).translate(x, top + 0.06, z));
  }
  part(flat(0x5b4130), beams);

  // Ropes: a hand rope, a middle rope and a carrying rope on each side, thin ropes between them, and turns of rope round the posts.
  const ropes: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const z = side * SIDE;
    const line = (above: number, r: number) => ropes.push(new TubeGeometry(
      new CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const x = NEAR + (FAR - NEAR) * i / 8; return new Vector3(x, DECK + above + hang(x), z); })), 24, r, 6));
    line(RAIL, 0.034); line(RAIL / 2, 0.022); line(-0.06, 0.034);
    for (let i = 1; i < count - 1; i += 2) {
      const x = first + i * step;
      ropes.push(new CylinderGeometry(0.016, 0.016, RAIL + 0.06, 5).translate(x, DECK + hang(x) + RAIL / 2 - 0.03, z));
    }
    for (const x of [NEAR, FAR]) for (const y of [RAIL - 0.05, RAIL, RAIL + 0.05]) ropes.push(new CylinderGeometry(0.125, 0.125, 0.045, 9).translate(x, DECK + y, side * (SIDE + 0.08)));
  }
  part(flat(0xd2b480), ropes);
}
