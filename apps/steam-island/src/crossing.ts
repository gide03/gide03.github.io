// The level crossing, where the road from the rim of the island goes over the track. The deck, the post with the cross and the barrier are part of the island model.
// This closes the barrier when the train comes and opens it behind the train, and puts the two red lamps on the post.
import { CircleGeometry, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Group } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import type { Track } from './track';

const HALF = 0.9;                   // how far the deck reaches along the track from its middle, each way
const OPEN = 1.42;                  // how far the arm turns up, in radians
const WARN = 0.3, TURN = 1.15;      // seconds that the lamps flash before the arm moves, and that the arm needs
// The gate closes late, when the train is near, so that one who follows the train sees it close.
const AHEAD = 2.3, NEAR = 9;        // the lamps start this many seconds before the train arrives (more than WARN + TURN), and at least this far ahead of it: it can be speeding up
const LAMP = 0.00085;               // radius of a red lamp, in metres of the model

/** Where the train is: its front along the track, its length and its speed. */
export interface Passing { front: number; length: number; speed: number }

export function buildCrossing(group: Group, track: Track, island: Island) {
  // The arm lies across the road, from its machine to the post that it rests on. The middle of the deck is beside the middle of the arm.
  const from = island.at('crossing_gate_arm'), to = island.at('crossing_gate_post'), middle = track.nearest((from.x + to.x) / 2, (from.z + to.z) / 2).s;

  // The red lamps: the model draws them as dark red discs, two on each side of the post. A disc that can shine goes just in front of each.
  // They are the red corners of the post below its cross, left and right of the post; all this in the frame and the metres of the model.
  const post = island.node('crossing_signal'), back = post.matrixWorld.clone().invert(), red = island.corners('crossing_signal', 'signal_red').map(p => p.applyMatrix4(back));
  const lamps = [-1, 1].map(side => {
    const own = red.filter(p => p.x * side > 0.001 && p.y < 0.012), low = Math.min(...own.map(p => p.y)), high = Math.max(...own.map(p => p.y));
    const xs = own.map(p => p.x), zs = own.map(p => p.z), x = (Math.min(...xs) + Math.max(...xs)) / 2, y = (low + high) / 2;
    const light = new MeshStandardMaterial({ color: 0x5a1010, emissive: 0xff0800, emissiveIntensity: 0, roughness: 0.35 });
    const discs = [1, -1].map(face => new CircleGeometry(LAMP, 14).rotateY(face > 0 ? 0 : Math.PI).translate(x, y, (face > 0 ? Math.max(...zs) : Math.min(...zs)) + face * 0.00012));
    const mesh = new Mesh(mergeGeometries(discs), light);
    mesh.applyMatrix4(post.matrixWorld);
    group.add(mesh);
    return light;
  });

  const arm = island.take('crossing_gate_arm'), rest = arm.quaternion.clone(), lift = new Quaternion(), axis = new Vector3(0, 0, 1);
  group.add(arm);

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
      arm.quaternion.copy(rest).multiply(lift.setFromAxisAngle(axis, OPEN * (1 - shut * shut * (3 - 2 * shut))));
      const left = time * 1.6 % 1 < 0.5;
      lamps[0].emissiveIntensity = closing && left ? 2.2 : 0;
      lamps[1].emissiveIntensity = closing && !left ? 2.2 : 0;
    }
  };
}
