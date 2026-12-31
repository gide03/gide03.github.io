// The two level crossings, where the road from the rim of the island and the footpath go over the track. The decks are part of the island model, and so are
// the post with the cross and the barrier of the road; the footpath gets a copy of them.
// This closes each barrier when the train comes and opens it behind the train, and puts the two red lamps on each post.
import { CircleGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import type { Track } from './track';

const HALF = 0.9;                   // how far the deck reaches along the track from its middle, each way
const OPEN = 1.42;                  // how far the arm turns up, in radians
const WARN = 0.3, TURN = 1.15;      // seconds that the lamps flash before the arm moves, and that the arm needs
// The gate closes late, when the train is near, so that one who follows the train sees it close.
const AHEAD = 2.3, NEAR = 9;        // the lamps start this many seconds before the train arrives (more than WARN + TURN), and at least this far ahead of it: it can be speeding up
const LAMP = 0.00085;               // radius of a red lamp, in metres of the model

const CLEAR = 0.3;                 // how far the post moves off the track when it is turned to the road, so that its cross is not in the way of the arm

/** Where the train is: its front along the track, its length and its speed. */
export interface Passing { front: number; length: number; speed: number }

export function buildCrossing(group: Group, track: Track, island: Island) {
  // The arm lies across the road, from its machine to the post that it rests on. The middle of the deck is beside the middle of the arm.
  const from = island.at('crossing_gate_arm'), to = island.at('crossing_gate_post'), middle = track.nearest((from.x + to.x) / 2, (from.z + to.z) / 2).s;
  // The model has a second deck, where the footpath goes over the track, and no barrier there. That one gets a copy of this barrier, at the same place beside its deck.
  const decks = island.corners('road_crossing').map(p => track.nearest(p.x, p.z).s).filter(s => Math.abs(track.along(middle, s)) > 3 * HALF);
  const second = middle + decks.reduce((sum, s) => sum + track.along(middle, s), 0) / decks.length;
  /** The place and the directions of the track at s, as a matrix: x is away from the island centre, z the direction of travel. */
  const frame = (s: number) => {
    const p = track.point(s), t = track.tangent(s);
    return new Matrix4().set(t.z, 0, t.x, p.x, 0, 1, 0, 0, -t.x, 0, t.z, p.z, 0, 0, 0, 1);
  };
  const move = frame(second).multiply(frame(middle).invert());

  // The red lamps: the model draws them as dark red discs, two on each side of the post. A disc that can shine goes just in front of each.
  // They are the red corners of the post below its cross, left and right of the post; all this in the frame and the metres of the model.
  const post = island.node('crossing_signal'), back = post.matrixWorld.clone().invert(), red = island.corners('crossing_signal', 'signal_red').map(p => p.applyMatrix4(back));
  // In the model the post faces along the track. Here it faces along the road, so that one who comes from outside sees the cross and the lamps.
  const foot = post.getWorldPosition(new Vector3()), front = new Vector3(0, 0, 1).transformDirection(post.matrixWorld);
  const out = new Vector3().setFromMatrixColumn(frame(track.nearest(foot.x, foot.z).s), 0);
  const turned = new Matrix4().makeTranslation(foot.clone().addScaledVector(out, CLEAR))
    .multiply(new Matrix4().makeRotationY(Math.atan2(out.x, out.z) - Math.atan2(front.x, front.z)))
    .multiply(new Matrix4().makeTranslation(foot.clone().negate()));
  const posts = [turned, move.clone().multiply(turned)].map(to => island.copy('crossing_signal', to));
  island.drop('crossing_signal');
  island.copy('crossing_gate_post', move);
  const lamps = posts.map(at => [-1, 1].map(side => {
    const own = red.filter(p => p.x * side > 0.001 && p.y < 0.012), low = Math.min(...own.map(p => p.y)), high = Math.max(...own.map(p => p.y));
    const xs = own.map(p => p.x), zs = own.map(p => p.z), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (low + high) / 2;
    const light = new MeshStandardMaterial({ color: 0x5a1010, emissive: 0xff0800, emissiveIntensity: 0, roughness: 0.35 });
    const discs = [1, -1].map(face => new CircleGeometry(LAMP, 14).rotateY(face > 0 ? 0 : Math.PI).translate(x, y, (face > 0 ? Math.max(...zs) : Math.min(...zs)) + face * 0.00012));
    const mesh = new Mesh(mergeGeometries(discs), light);
    mesh.applyMatrix4(at.matrixWorld);
    group.add(mesh);
    return light;
  }));

  const arm = island.take('crossing_gate_arm'), other = arm.clone(), lift = new Quaternion(), axis = new Vector3(0, 0, 1);
  other.applyMatrix4(move);
  group.add(arm, other);

  // `shut` is 0 with the arm up and 1 with the arm down. A gate stays shut for a train that stops on its way to its crossing.
  const gates = [{ arm, middle, lamps: lamps[0] }, { arm: other, middle: second, lamps: lamps[1] }].map(gate => ({ ...gate, rest: gate.arm.quaternion.clone(), shut: -1, closing: false, warned: 0, reach: 0 }));
  return {
    update(time: number, dt: number, train: Passing) {
      const L = track.length, over = 2 * HALF + train.length + 0.8, notice = Math.min(L - over - 5, Math.max(NEAR, train.speed * AHEAD)), left = time * 1.6 % 1 < 0.5;
      for (const g of gates) {
        const ahead = (((g.middle - HALF - train.front) % L) + L) % L;               // how far the train still has to go to the deck
        if (ahead < notice || ahead > L - over) { if (!g.closing) g.reach = notice; g.closing = true; }
        else if (ahead > g.reach) g.closing = false;
        if (g.shut < 0) { g.shut = g.closing ? 1 : 0; g.warned = WARN; }               // the first frame
        g.warned = g.closing ? g.warned + dt : 0;
        if (g.closing && g.warned >= WARN) g.shut = Math.min(1, g.shut + dt / TURN);
        if (!g.closing) g.shut = Math.max(0, g.shut - dt / TURN);
        g.arm.quaternion.copy(g.rest).multiply(lift.setFromAxisAngle(axis, OPEN * (1 - g.shut * g.shut * (3 - 2 * g.shut))));
        g.lamps[0].emissiveIntensity = g.closing && left ? 2.2 : 0;
        g.lamps[1].emissiveIntensity = g.closing && !left ? 2.2 : 0;
      }
    }
  };
}
