// The three stations of the island. Each stands for one kind of project in the portfolio and gets a name board and something of its trade:
// Robotics a model of its own with a robot arm that moves, Metering an electricity meter that counts, Personal Blog a notice board and a post box.
// The platform of Personal Blog is part of the island model; angles are the model's (degrees, counter-clockwise from +x, seen from above).
import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight, SphereGeometry, SRGBColorSpace, Vector3,
  type BufferGeometry, type Material, type Object3D
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import { flat } from './parts';
import type { Track } from './track';

export type StationId = 'robotics' | 'metering' | 'blog';
export interface Station { id: StationId; /** Where along the track. */ s: number; /** Where its name floats, in the frame of the island. */ anchor: Vector3 }

// Where each station is, where its name board stands and where its own thing stands: [angle, sideways from the track], positive is away from the island centre.
// `label` is how high the name floats. Robotics has no `thing`: its model has a place of its own, ROBOTICS.
const PLACES: { id: StationId; name: string; colour: string; at: number; label: number; board: [number, number]; thing?: [number, number] }[] = [
  { id: 'blog', name: 'PERSONAL BLOG', colour: '#2e7d4f', at: 278, label: 6.2, board: [259.5, 2.5], thing: [299, -2.4] },
  { id: 'metering', name: 'METERING', colour: '#1b569f', at: 220, label: 5.6, board: [231, 2.5], thing: [216, 2.5] },
  { id: 'robotics', name: 'ROBOTIKA', colour: '#c2571a', at: 176, label: 5.6, board: [196.5, 2.5] }
];
const ROBOTICS = 173.5;   // the origin of the robotics model; it reaches from 18.5 degrees before to 17 degrees after

/** A picture drawn by code. `draw` gets a pen for a canvas of w by h pixels. */
function picture(w: number, h: number, draw: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const pen = canvas.getContext('2d')!;
  draw(pen);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, pen };
}

export const loadRobotics = async () => (await new GLTFLoader().loadAsync('models/robot-station.glb')).scene;

/** Joins the meshes that share a material into one, for fewer draw calls. The groups in `apart` move, so each keeps its own meshes. */
function merge(model: Group, apart: Object3D[]) {
  const sets = new Map<Material, Mesh[]>();
  const collect = (o: Object3D) => {
    if (apart.includes(o)) return;
    if (o instanceof Mesh) sets.set(o.material, [...sets.get(o.material) ?? [], o]);
    o.children.forEach(collect);
  };
  collect(model);
  model.updateWorldMatrix(true, true);
  const back = model.matrixWorld.clone().invert();
  for (const [material, meshes] of sets) {
    if (meshes.length < 2) continue;
    const joined = mergeGeometries(meshes.map(m => m.geometry.applyMatrix4(m.matrixWorld.clone().premultiply(back))));
    for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); }
    model.add(new Mesh(joined, material));
  }
}

export function buildStations(group: Group, track: Track, island: Island, robotics: Group) {
  const list: Station[] = [], lit: MeshStandardMaterial[] = [], lamps: PointLight[] = [], moves: ((time: number, dt: number) => void)[] = [];
  const P = new Vector3(), T = new Vector3();
  const part = (g: BufferGeometry, material: Material | Material[], parent: Object3D, shadow = true) => {
    const m = new Mesh(g, material);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  /** A group standing on the ground beside the track: its z axis is the direction of travel, its x axis points away from the island centre. */
  const spot = ([angle, side]: [number, number]) => {
    const g = new Group(), s = track.atModel(angle);
    track.point(s, side, 0, g.position);
    g.position.y = island.height(g.position.x, g.position.z);
    g.lookAt(P.copy(g.position).add(track.tangent(s, T)));
    group.add(g);
    return g;
  };
  const wood = flat(0x5b4130), iron = flat(0x2e353b), concrete = flat(0xb9b2a4);

  for (const place of PLACES) {
    const s = track.atModel(place.at);
    list.push({ id: place.id, s, anchor: track.point(s, 0, place.label, new Vector3()) });

    // Name board: two posts, a board that reads from both sides, and a lamp over it.
    const board = spot(place.board);
    const name = picture(512, 144, pen => {
      pen.fillStyle = '#f4efe0'; pen.fillRect(0, 0, 512, 144);
      pen.fillStyle = place.colour; pen.fillRect(0, 0, 512, 22); pen.fillRect(0, 122, 512, 22);
      pen.fillStyle = '#1b222a'; pen.textAlign = 'center'; pen.textBaseline = 'middle';
      pen.font = '700 62px "Helvetica Neue", Helvetica, Arial, sans-serif';
      pen.fillText(place.name, 256, 75, 480);
    });
    const face = new MeshStandardMaterial({ map: name.texture, emissiveMap: name.texture, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
    lit.push(face);
    for (const z of [-0.95, 0.95]) part(new BoxGeometry(0.1, 3.3, 0.1).translate(0, 1.55, z), wood, board);
    part(new BoxGeometry(0.08, 0.6, 2.1).translate(0, 2.85, 0), [face, face, wood, wood, wood, wood], board);
    part(new BoxGeometry(0.34, 0.06, 2.3).translate(0, 3.22, 0), wood, board);
    const lamp = new PointLight(0xffc56b, 0, 11, 1.5);
    lamp.position.set(-0.9, 3.4, 0);
    board.add(lamp);
    lamps.push(lamp);
  }

  // Robotics: the model of tools/robot-station.sculta, with a solar shelter, a control tower and a robot arm. Its origin is the middle of the track.
  let atNight = (_k: number) => {};
  {
    const g = new Group(), s = track.atModel(ROBOTICS);
    track.point(s, 0, 0, g.position);
    g.lookAt(P.copy(g.position).add(track.tangent(s, T)));
    group.add(g);
    g.add(robotics);
    const joint = (name: string) => {
      const found = robotics.getObjectByName(name);
      if (!found) throw new Error(`robot-station.glb has no ${name}`);
      return found;
    };
    const dish = joint('dish'), turn = joint('turn'), upper = joint('upper'), fore = joint('fore'), hand = joint('hand');
    merge(robotics, [dish, turn]);
    robotics.traverse(o => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; });
    // The arm looks at the track, turns towards the tower and only reaches down there, so it stays clear of the train.
    moves.push(time => {
      const away = 0.5 - 0.5 * Math.cos(time * 0.5), dip = away * away * (0.75 + 0.25 * Math.sin(time * 1.3));
      turn.rotation.y = -0.5 - 0.9 * away;
      upper.rotation.z = 0.42 * dip;
      fore.rotation.z = 0.35 * dip;
      hand.rotation.z = 0.35 * dip;
      dish.rotation.y = 0.6 * Math.sin(time * 0.13);
    });
    // The lamp post and the strip under the roof share one material; at night two lights shine from there.
    const glow = new Set<MeshStandardMaterial>();
    robotics.traverse(o => { if (o instanceof Mesh && o.material.name === 'lamp_warm') glow.add(o.material); });
    for (const [x, y, z] of [[1.9, 2.5, -0.95], [1.9, 2.1, -2.7]]) {
      const lamp = new PointLight(0xffc56b, 0, 7, 1.5);
      lamp.position.set(x, y, z);
      g.add(lamp);
      lamps.push(lamp);
    }
    atNight = k => { for (const m of glow) m.emissiveIntensity = 0.25 + 1.75 * k; };
  }

  // Metering: a large electricity meter on a post. Its number goes up, its disc turns, and its light flashes once for every step.
  {
    const g = spot(PLACES[1].thing!), box = flat(0xdfe3e6);
    g.scale.setScalar(1.3);
    part(new BoxGeometry(1.1, 0.24, 1.7).translate(0, 0, 0), concrete, g);
    part(new BoxGeometry(0.16, 1.3, 0.16).translate(0, 0.65, 0), iron, g);
    part(new BoxGeometry(0.5, 1.25, 1.0).translate(0, 1.9, 0), box, g);
    part(new BoxGeometry(0.66, 0.08, 1.16).translate(0, 2.56, 0), iron, g);
    part(new BoxGeometry(0.06, 0.34, 0.86).translate(0.26, 1.52, 0), iron, g);             // the cover over the terminals
    let reading = 4827.3;
    const show = picture(256, 96, () => {});
    const write = () => {
      const pen = show.pen;
      pen.fillStyle = '#0d1a12'; pen.fillRect(0, 0, 256, 96);
      pen.fillStyle = '#7dffa0'; pen.textBaseline = 'middle';
      pen.font = '700 50px ui-monospace, Consolas, monospace'; pen.textAlign = 'right';
      pen.fillText(reading.toFixed(1).padStart(7, '0'), 196, 50);
      pen.font = '700 20px ui-monospace, Consolas, monospace'; pen.textAlign = 'left';
      pen.fillText('kWh', 202, 60);
      show.texture.needsUpdate = true;
    };
    write();
    const glass = new MeshStandardMaterial({ map: show.texture, emissiveMap: show.texture, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 });
    for (const x of [-0.26, 0.26]) part(new BoxGeometry(0.02, 0.3, 0.8).translate(x, 2.25, 0), [glass, glass, box, box, box, box], g, false);
    const disc = part(new CylinderGeometry(0.3, 0.3, 0.035, 20), flat(0xc9ced3, { metalness: 0.7, roughness: 0.35 }), g);
    disc.position.set(0.2, 1.9, 0);
    part(new BoxGeometry(0.1, 0.04, 0.05).translate(0.26, 0, 0), flat(0xc62828), disc);    // the mark that shows the disc turning
    const led = new MeshStandardMaterial({ color: 0x4a0d0d, emissive: 0xff2a1a, emissiveIntensity: 0 });
    for (const x of [-0.27, 0.27]) part(new SphereGeometry(0.05, 8, 6).translate(x, 1.9, x > 0 ? 0.38 : -0.38), led, g, false);
    let since = 0;
    moves.push((_time, dt) => {
      disc.rotation.y -= dt * 2.2;
      since += dt;
      if (since >= 1.2) { since = 0; reading += 0.1; write(); }
      led.emissiveIntensity = since < 0.15 ? 3 : 0;
    });
  }

  // Personal Blog: a notice board with three posts pinned to it, under a small roof, and a red post box.
  {
    const g = spot(PLACES[0].thing!);
    const posts = picture(512, 320, pen => {
      pen.fillStyle = '#a9794b'; pen.fillRect(0, 0, 512, 320);
      const titles = ['#2e7d4f', '#1b569f', '#c2571a'];
      for (let i = 0; i < 3; i++) {
        const x = 22 + i * 164, y = 30 + (i % 2) * 22;
        pen.fillStyle = '#fbf8ef'; pen.fillRect(x, y, 140, 240);
        pen.fillStyle = titles[i]; pen.fillRect(x + 12, y + 16, 116, 22);
        pen.fillStyle = '#c9c3b4'; pen.fillRect(x + 12, y + 50, 116, 60);
        pen.fillStyle = '#6c7178';
        for (let k = 0; k < 8; k++) pen.fillRect(x + 12, y + 124 + k * 13, k === 7 ? 60 : 116 - (k * 37 % 30), 5);
        pen.fillStyle = '#c62828'; pen.beginPath(); pen.arc(x + 70, y + 6, 6, 0, Math.PI * 2); pen.fill();
      }
    });
    const paper = new MeshStandardMaterial({ map: posts.texture, roughness: 0.9 });
    for (const z of [-0.95, 0.95]) part(new BoxGeometry(0.1, 2.1, 0.1).translate(0, 1.05, z), wood, g);
    part(new BoxGeometry(0.08, 1.15, 1.84).translate(0, 1.4, 0), [paper, paper, wood, wood, wood, wood], g);
    part(new BoxGeometry(0.6, 0.07, 2.3).translate(0, 2.12, 0), flat(0x9c4a35), g);
    const red = flat(0xc62828);
    part(new CylinderGeometry(0.24, 0.24, 0.16, 10).translate(0.1, 0.08, 1.8), iron, g);
    part(new CylinderGeometry(0.21, 0.21, 0.85, 10).translate(0.1, 0.58, 1.8), red, g);
    part(new SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).translate(0.1, 1.0, 1.8), red, g);
    part(new BoxGeometry(0.04, 0.04, 0.2).translate(0.31, 0.82, 1.8), iron, g);
  }

  return {
    list,
    update(time: number, dt: number) { for (const move of moves) move(time, dt); },
    /** 0 is day, 1 is night. */
    setNight(k: number) {
      for (const m of lit) m.emissiveIntensity = 0.85 * k;
      for (const l of lamps) l.intensity = 14 * k;
      atNight(k);
    }
  };
}
