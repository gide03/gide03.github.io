// The three stations of the island. Each stands for one kind of project in the portfolio and has a name board and a model of its own with parts that move:
// Robotics a robot arm and a dish, Metering an electricity meter that counts, a meter disc and a flow meter. Nothing moves at Personal Blog.
// The models come from the .sculta scripts in tools/. Angles are the island model's (degrees, counter-clockwise from +x, seen from above).
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Group, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, SRGBColorSpace, Vector3,
  type Material, type Matrix4, type Object3D
} from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import { flat } from './parts';
import { track as count } from './progress';
import type { Track } from './track';

export type StationId = 'robotics' | 'metering' | 'blog';
export interface Station { id: StationId; /** Where along the track. */ s: number; /** Where its name floats, in the frame of the island. */ anchor: Vector3 }

// Where the train is at each station, how high its name floats, where its name board stands ([angle, sideways from the track], positive is away from the
// island centre), and `model`: the angle of the origin of its model, which lies on the centre line of the track.
const PLACES: { id: StationId; name: string; colour: string; at: number; label: number; board: [number, number]; model: number }[] = [
  { id: 'blog', name: 'PERSONAL BLOG', colour: '#2e7d4f', at: 24, label: 5, board: [4.5, 2.5], model: 24 },
  { id: 'metering', name: 'METERING', colour: '#1b569f', at: 279.5, label: 6.2, board: [262, 2.5], model: 279.5 },
  { id: 'robotics', name: 'ROBOTIKA', colour: '#c2571a', at: 176, label: 5.6, board: [196.5, 2.5], model: 173.5 }
];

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

export type StationModels = Record<StationId, Group>;
export async function loadStations(): Promise<StationModels> {
  const draco = new DRACOLoader().setDecoderPath('draco/'), loader = new GLTFLoader().setDRACOLoader(draco);
  const load = async (name: string, kb: number) => (await count(name, kb, arrived => loader.loadAsync(`models/${name}-station.glb`, arrived))).scene;
  const [robotics, metering, blog] = await Promise.all([load('robot', 195), load('metering', 179), load('blog', 281)]);
  draco.dispose();
  return { robotics, metering, blog };
}

/** A material without pictures or light of its own. Its colour, roughness and metalness can go into the corners of a mesh. */
const plain = (m: Material): m is MeshStandardMaterial => m instanceof MeshStandardMaterial && !m.transparent && !m.map && !m.normalMap && !m.roughnessMap && !m.metalnessMap
  && !m.aoMap && !m.emissiveMap && m.emissive.getHex() === 0;

/** Takes its colour, roughness and metalness from the corners, so meshes of different materials can be one mesh and look the same as before. */
function cornerMaterial(like: MeshStandardMaterial) {
  const m = new MeshStandardMaterial({ vertexColors: true, side: like.side, flatShading: like.flatShading });
  m.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 surface;\nvarying vec2 vSurface;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurface = surface;');
    shader.fragmentShader = 'varying vec2 vSurface;\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;');
  };
  m.customProgramCacheKey = () => 'corners';
  return m;
}

/** A copy of the shape of a mesh in the frame of the model, with its material in the corners. */
function corners(mesh: Mesh, back: Matrix4) {
  const from = mesh.geometry as BufferGeometry, m = mesh.material as MeshStandardMaterial, n = from.getAttribute('position').count, paint = m.vertexColors ? from.getAttribute('color') : undefined;
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), colour = new Float32Array(n * 3), surface = new Float32Array(n * 2), index = new Uint32Array(from.index ? from.index.count : n);
  for (let k = 0; k < n; k++) {
    for (const [to, name] of [[position, 'position'], [normal, 'normal']] as const) {
      const a = from.getAttribute(name);
      if (a) to.set([a.getX(k), a.getY(k), a.getZ(k)], k * 3);
    }
    colour.set([m.color.r * (paint?.getX(k) ?? 1), m.color.g * (paint?.getY(k) ?? 1), m.color.b * (paint?.getZ(k) ?? 1)], k * 3);
    surface.set([m.roughness, m.metalness], k * 2);
  }
  for (let k = 0; k < index.length; k++) index[k] = from.index ? from.index.getX(k) : k;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(position, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('color', new BufferAttribute(colour, 3));
  g.setAttribute('surface', new BufferAttribute(surface, 2));
  g.setIndex(new BufferAttribute(index, 1));
  return g.applyMatrix4(mesh.matrixWorld.clone().premultiply(back));
}

/** Joins the meshes of plain materials into one, and the others by material, for fewer draw calls. The groups in `apart` move, so each keeps its own meshes. */
function merge(model: Group, apart: Object3D[]) {
  const sets = new Map<Material | string, Mesh[]>();
  const collect = (o: Object3D) => {
    if (apart.includes(o)) return;
    if (o instanceof Mesh) {
      const m = o.material as Material, key = plain(m) ? `${m.side} ${m.flatShading}` : m;
      sets.set(key, [...sets.get(key) ?? [], o]);
    }
    o.children.forEach(collect);
  };
  collect(model);
  model.updateWorldMatrix(true, true);
  const back = model.matrixWorld.clone().invert();
  for (const [key, meshes] of sets) {
    if (meshes.length < 2) continue;
    const joined = typeof key === 'string'
      ? new Mesh(mergeGeometries(meshes.map(m => corners(m, back))), cornerMaterial(meshes[0].material as MeshStandardMaterial))
      : new Mesh(mergeGeometries(meshes.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld.clone().premultiply(back)))), key);
    for (const m of meshes) m.removeFromParent();
    model.add(joined);
  }
}

export function buildStations(group: Group, track: Track, island: Island, models: StationModels) {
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
  const wood = flat(0x5b4130);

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
      pen.fillText(place.name, 256, 75, 405);
    });
    const face = new MeshStandardMaterial({ map: name.texture, emissiveMap: name.texture, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
    lit.push(face);
    for (const z of [-0.95, 0.95]) part(new BoxGeometry(0.1, 3.3, 0.1).translate(0, 1.55, z), wood, board);
    const sign = new BoxGeometry(0.08, 0.6, 2.1).translate(0, 2.85, 0);     // the name on two sides, wood on the other four
    sign.clearGroups(); sign.addGroup(0, 12, 0); sign.addGroup(12, 24, 1);
    part(sign, [face, wood], board);
    part(new BoxGeometry(0.34, 0.06, 2.3).translate(0, 3.22, 0), wood, board);
    const lamp = new PointLight(0xffc56b, 0, 11, 1.5);
    lamp.position.set(-0.9, 3.4, 0);
    board.add(lamp);
    lamps.push(lamp);
  }

  const glow = new Map<MeshStandardMaterial, number>();    // materials of lamps, and how bright each is by day
  /** Puts the model of a station beside the track. `names` are its nodes that move; `lights` are places of lamps for the night, in the frame of the model. */
  const install = (id: StationId, names: string[], lights: [number, number, number][]) => {
    const model = models[id], g = new Group(), s = track.atModel(PLACES.find(p => p.id === id)!.model);
    track.point(s, 0, 0, g.position);
    g.lookAt(P.copy(g.position).add(track.tangent(s, T)));
    g.name = id;
    group.add(g);
    g.add(model);
    const nodes = names.map(name => {
      const found = model.getObjectByName(name);
      if (!found) throw new Error(`The model of ${id} has no ${name}`);
      return found;
    });
    merge(model, nodes);
    model.traverse(o => {
      if (!(o instanceof Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      if (o.material.name === 'lamp_warm') glow.set(o.material, 0.25);
      if (o.material.name === 'lamp_amber') glow.set(o.material, 0.8);    // the lantern in the garden burns by day too
    });
    for (const at of lights) {
      const lamp = new PointLight(0xffc56b, 0, 7, 1.5);
      lamp.position.set(...at);
      g.add(lamp);
      lamps.push(lamp);
    }
    return nodes;
  };

  // Robotics. The arm looks at the track, turns towards the tower and only reaches down there, so it stays clear of the train.
  {
    const [dish, turn] = install('robotics', ['dish', 'turn'], [[1.9, 2.5, -0.95], [1.9, 2.1, -2.7]]);
    const [upper, fore, hand] = ['upper', 'fore', 'hand'].map(name => turn.getObjectByName(name)!);
    moves.push(time => {
      const away = 0.5 - 0.5 * Math.cos(time * 0.5), dip = away * away * (0.75 + 0.25 * Math.sin(time * 1.3));
      turn.rotation.y = -0.5 - 0.9 * away;
      upper.rotation.z = 0.42 * dip;
      fore.rotation.z = 0.35 * dip;
      hand.rotation.z = 0.35 * dip;
      dish.rotation.y = 0.6 * Math.sin(time * 0.13);
    });
  }

  // Metering. The display of the smart meter is a picture that counts, its red light flashes once for every step, the disc of the old meter turns,
  // and the needle of the flow meter under the water tower moves.
  {
    const [lcd, disc, needle] = install('metering', ['lcd', 'disc', 'needle'], [[-2.3, 2.1, 0.4]]);
    let reading = 4827.3;
    const show = picture(256, 96, () => {});
    const write = () => {
      const pen = show.pen;
      pen.fillStyle = '#0d1a12'; pen.fillRect(0, 0, 256, 96);
      pen.fillStyle = '#7dffa0'; pen.textBaseline = 'middle';
      pen.font = '700 50px ui-monospace, Consolas, monospace'; pen.textAlign = 'right';
      pen.fillText(reading.toFixed(1).padStart(7, '0'), 200, 50);
      pen.font = '700 20px ui-monospace, Consolas, monospace'; pen.textAlign = 'left';
      pen.fillText('kWh', 206, 60);
      show.texture.needsUpdate = true;
    };
    write();
    const screen = new MeshStandardMaterial({ map: show.texture, emissiveMap: show.texture, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.3 });
    for (const side of [-1, 1]) part(new PlaneGeometry(0.62, 0.235).rotateY(side * Math.PI / 2).translate(side * 0.281, 0, 0), screen, lcd, false);
    const pulses = new Set<MeshStandardMaterial>();
    models.metering.traverse(o => { if (o instanceof Mesh && o.material.name === 'pulse_red') pulses.add(o.material); });
    let since = 0;
    moves.push((time, dt) => {
      disc.rotation.y -= dt * 2.2;
      needle.rotation.x = 0.7 * Math.sin(time * 0.4) + 0.12 * Math.sin(time * 2.3);
      since += dt;
      if (since >= 1.2) { since = 0; reading += 0.1; write(); }
      for (const m of pulses) m.emissiveIntensity = since < 0.15 ? 3 : 0;
    });
  }

  // Personal Blog. The lamps are in the pergola and in the lantern beside the garden bench.
  install('blog', [], [[2.4, 2.0, 0], [-5.03, 1.6, 3.2]]);

  return {
    list,
    update(time: number, dt: number) { for (const move of moves) move(time, dt); },
    /** 0 is day, 1 is night. `lights`: whether the lamps take part. A lamp that is off still costs time for every pixel, so by day they do not. */
    setNight(k: number, lights: boolean) {
      for (const m of lit) m.emissiveIntensity = 0.85 * k;
      for (const l of lamps) { l.intensity = 14 * k; l.visible = lights; }
      for (const [m, day] of glow) m.emissiveIntensity = day + (2 - day) * k;
    }
  };
}
