// The three stations of the island. Each stands for one kind of project in the portfolio and has a model of its own with parts that move:
// Robotics a robot arm and a dish, Metering an electricity meter that counts, a meter disc and a flow meter. Nothing moves at Personal Blog.
// The models come from the .sculta scripts in tools/. They were made for another track and a larger train, so they are made smaller here and bent
// to the track of the island. The name boards are part of the island model.
import {
  Box3, CanvasTexture, Group, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, SRGBColorSpace, Vector3,
  type BufferGeometry, type Material, type Object3D
} from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Island } from './island';
import { cornerMaterial, paint, plain, type Piece } from './parts';
import { track as count } from './progress';
import type { Track } from './track';

export type StationId = 'robotics' | 'metering' | 'blog';
export interface Station { id: StationId; /** Where along the track the locomotive stops. */ s: number; /** Where its name floats, in the frame of the island. */ anchor: Vector3 }

const SIZE = 0.72;      // the models are drawn this much smaller
const BASE = 0.08;      // where the ground of a model lies; the grass of the island is at 0.1
const LABEL = 3.3;      // how high the names float

/**
 * How a model is fitted to the island. In a model x points away from the island centre, z is the direction of travel, and its origin is on the centre
 * line of a track that curves with `radius`. Lengths in `at`, `stop`, `side` and `clear` are those of the page, all others those of the model.
 */
interface Fit {
  at: number;                                    // where the origin of the model lies along the track
  stop: number;                                  // the locomotive stops this far ahead of it
  side: number;                                  // the model is moved this far away from the island centre, clear of the train
  radius: number;
  bent: string[];                                // parts that follow the track: each corner goes where the track takes it. All others stay straight
  on: Record<string, string>;                    // parts that stand on another part or belong to it, and go where that one goes
  label: [number, number];                       // the name floats over this place (x, z)
  lights: [number, number, number][];            // lamps for the night; a phone has only the first
  clear: [number, number, number, number][];     // trees, bushes and stones of the island are left out here: from and to along the track, counted from `at`, and from and to sideways
}
const FIT: Record<StationId, Fit> = {
  metering: {
    at: 10.3, stop: 2.6, side: 0.12, radius: 14.2, bent: ['inner', 'outer', 'fence'], on: { disc: 'classic', lcd: 'smart', needle: 'tower', pole: 'house' },
    label: [-2.5, 0.5], lights: [[-2.3, 2.1, 0.4]], clear: [[-3.7, 3.3, -3.4, 3]]
  },
  robotics: {
    at: 35.8, stop: 3.7, side: 0.36, radius: 15, bent: ['platform', 'slab', 'cable'], on: { dish: 'tower' },
    label: [2.4, -2.8], lights: [[1.9, 2.5, -0.95], [1.9, 2.1, -2.7]], clear: [[-4.3, 4.5, 0.4, 3.6]]
  },
  blog: {
    at: 79.6, stop: -0.2, side: 0, radius: 15.2, bent: ['deck', 'beds'],
    on: { climbers: 'pergola', desk: 'pergola', shelf: 'pergola', posts: 'pergola', letterbox: 'pergola', bench: 'garden', lamp: 'garden' },
    label: [2.4, -0.3], lights: [[2.4, 2.0, 0], [-5.03, 1.6, 3.2]], clear: [[-4, 3.7, 0.5, 3], [0.9, 5.1, -5.6, -2]]
  }
};
// What the island model has at its stops, which the stations replace.
const REPLACED = [
  'station_platform', 'station_shelter', 'station_bench_1', 'station_bench_2', 'station_lamp', 'water_tower', 'utility_yard', 'utility_meter', 'utility_cabinet',
  'utility_shed', 'utility_fence', 'solar_stop_platform', 'solar_stop_shelter', 'solar_stop_crate', 'street_lamp_1', 'lab_pad', 'lab_tower', 'robot_arm_base',
  'pergola', 'pergola_vines', 'pergola_pots', 'flower_bed_right', 'street_lamp_2'
];
// Lamps of the island model that light the ground at night: the nodes that mark them, and how strong each is. A phone has none of these.
const LAMPS: [string, number][] = [
  ['light_name_board_blog', 1], ['light_name_board_metering', 1], ['light_name_board_robotics', 1], ['light_garden_lantern', 1], ['light_cottage', 1.3]
];
const CAT: [number, number, number] = [-1.8, 0.41, 3.1];     // the cat of the island sits here on the platform of Metering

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

const named = (o: Object3D) => (o.userData.name as string | undefined) ?? o.name;

/** `few`: only the lamps that are needed, for a phone. */
export function buildStations(group: Group, track: Track, island: Island, models: StationModels, few: boolean) {
  const list: Station[] = [], lamps: [PointLight, number][] = [], moves: ((time: number, dt: number) => void)[] = [];
  const glow = new Map<MeshStandardMaterial, number>();    // materials of lamps, and how bright each is by day
  const P = new Vector3(), N = new Vector3(), T = new Vector3();

  for (const name of REPLACED) island.drop(name);
  if (!few) for (const [name, strength] of LAMPS) {
    const lamp = new PointLight(0xffc56b, 0, 8, 1.5);
    island.at(name, lamp.position);
    group.add(lamp);
    lamps.push([lamp, 7 * strength]);
  }

  /** Puts the model of a station beside the track. `moving` are its nodes that move; they come back, each in the frame of its model. */
  const install = (id: StationId, moving: string[]) => {
    const fit = FIT[id], model = models[id], R = fit.radius;
    model.updateMatrixWorld(true);
    /** Where a place of the model lies on the island: along the old track it is as far as along the new one, and as far beside it. */
    const bend = (p: Vector3, normal?: Vector3) => {
      const turn = Math.atan2(p.z, p.x + R), s = fit.at + SIZE * R * turn;
      if (normal) {
        const out = normal.x * Math.cos(turn) + normal.z * Math.sin(turn), along = normal.z * Math.cos(turn) - normal.x * Math.sin(turn);
        track.tangent(s, T);
        normal.set(T.z * out + T.x * along, normal.y, T.z * along - T.x * out);
      }
      return track.point(s, SIZE * (Math.hypot(p.x + R, p.z) - R) + fit.side, BASE + SIZE * p.y, p);
    };
    /** The same for a whole part, which stays straight: it goes where its middle goes and turns as the track turns there. */
    const frames = new Map<Object3D, Matrix4>();
    const frame = (part: Object3D) => {
      let m = frames.get(part);
      if (m) return m;
      const middle = new Box3().setFromObject(part).getCenter(new Vector3()).setY(0), turn = Math.atan2(middle.z, middle.x + R), c = Math.cos(turn) * SIZE, s = Math.sin(turn) * SIZE;
      const to = bend(middle.clone());
      track.tangent(fit.at + SIZE * R * turn, T);
      // x of the model goes to c times outward less s times along, z to s times outward and c times along; outward is (T.z, 0, -T.x)
      m = new Matrix4().set(
        T.z * c - T.x * s, 0, T.z * s + T.x * c, 0,
        0, SIZE, 0, 0,
        -T.x * c - T.z * s, 0, T.z * c - T.x * s, 0,
        0, 0, 0, 1);
      to.sub(P.copy(middle).applyMatrix4(m)).setY(BASE);
      m.setPosition(to);
      frames.set(part, m);
      return m;
    };

    const tops = new Map(model.children.map(o => [named(o), o]));
    const top = (name: string) => {
      const found = tops.get(name);
      if (!found) throw new Error(`The model of ${id} has no ${name}`);
      return found;
    };
    const leader = (part: Object3D) => top(fit.on[named(part)] ?? named(part));
    const apart = moving.map(name => {
      const found: Object3D[] = [];
      model.traverse(o => { if (named(o) === name) found.push(o); });
      if (!found.length) throw new Error(`The model of ${id} has no ${name}`);
      return found[0];
    });

    // All that does not move becomes one mesh, and one more for each material that shines or is of glass.
    const straight: Piece[] = [], curved: Piece[] = [], others = new Map<Material, [Piece[], Piece[]]>();
    for (const part of [...model.children]) {
      const follows = fit.bent.includes(named(part)), matrix = follows ? undefined : frame(leader(part));
      const collect = (o: Object3D) => {
        if (apart.includes(o)) return;
        if (o instanceof Mesh) {
          const m = o.material as Material, piece = { mesh: o, matrix: matrix ? matrix.clone().multiply(o.matrixWorld) : o.matrixWorld };
          if (m instanceof MeshStandardMaterial && m.name === 'lamp_warm') glow.set(m, 0.25);
          if (m instanceof MeshStandardMaterial && m.name === 'lamp_amber') glow.set(m, 0.8);      // the lantern in the garden burns by day too
          let lists: [Piece[], Piece[]] = [straight, curved];
          if (!plain(m)) { lists = others.get(m) ?? [[], []]; others.set(m, lists); }
          lists[follows ? 1 : 0].push(piece);
        }
        o.children.forEach(collect);
      };
      collect(part);
    }
    const shape = ([rigid, follow]: [Piece[], Piece[]], kept: boolean) => {
      const shapes: BufferGeometry[] = [];
      if (rigid.length) shapes.push(paint(rigid, kept));
      if (follow.length) {
        const g = paint(follow, kept), at = g.getAttribute('position'), up = g.getAttribute('normal');
        for (let k = 0; k < at.count; k++) {
          bend(P.fromBufferAttribute(at, k), N.fromBufferAttribute(up, k));
          at.setXYZ(k, P.x, P.y, P.z);
          up.setXYZ(k, N.x, N.y, N.z);
        }
        shapes.push(g);
      }
      return shapes.length > 1 ? mergeGeometries(shapes) : shapes[0];
    };
    const add = (g: BufferGeometry, material: Material) => {
      const mesh = new Mesh(g, material);
      mesh.name = `${id} ${material.name}`;
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    add(shape([straight, curved], false), cornerMaterial());
    for (const [material, lists] of others) add(shape(lists, true), material);

    // A part that moves keeps its meshes. It goes into a group that stands where the part it belongs to stands.
    for (const part of apart) {
      let root = part;
      while (root.parent && root.parent !== model) root = root.parent;
      const holder = new Group();
      frame(leader(root)).decompose(holder.position, holder.quaternion, holder.scale);
      part.matrixWorld.decompose(part.position, part.quaternion, part.scale);
      holder.add(part);
      group.add(holder);
      part.traverse(o => { if (o instanceof Mesh) o.castShadow = o.receiveShadow = true; });
    }

    fit.lights.slice(0, few ? 1 : undefined).forEach(at => {
      const lamp = new PointLight(0xffc56b, 0, 6, 1.5);
      bend(lamp.position.set(...at));
      group.add(lamp);
      lamps.push([lamp, 9]);
    });
    const here = (x: number, z: number) => {
      const near = track.nearest(x, z), along = track.along(fit.at, near.s);
      return fit.clear.some(([from, to, inner, outer]) => along > from && along < to && near.d > inner && near.d < outer);
    };
    island.clear(here);
    list.push({ id, s: fit.at + fit.stop, anchor: bend(new Vector3(fit.label[0], 0, fit.label[1])).setY(LABEL) });
    return { parts: apart, bend };
  };

  // Robotics. The arm looks at the track, turns towards the tower and only reaches down there, so it stays clear of the train.
  {
    const [dish, turn] = install('robotics', ['dish', 'turn']).parts;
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
    const pulses = new Set<MeshStandardMaterial>();
    models.metering.traverse(o => { if (o instanceof Mesh && o.material.name === 'pulse_red') pulses.add(o.material); });
    const { parts: [lcd, disc, needle], bend } = install('metering', ['lcd', 'disc', 'needle']);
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
    for (const side of [-1, 1]) lcd.add(new Mesh(new PlaneGeometry(0.62, 0.235).rotateY(side * Math.PI / 2).translate(side * 0.281, 0, 0), screen));
    let since = 0;
    moves.push((time, dt) => {
      disc.rotation.y -= dt * 2.2;
      needle.rotation.x = 0.7 * Math.sin(time * 0.4) + 0.12 * Math.sin(time * 2.3);
      since += dt;
      if (since >= 1.2) { since = 0; reading += 0.1; write(); }
      for (const m of pulses) m.emissiveIntensity = since < 0.15 ? 3 : 0;
    });

    // The cat of the island sat on the platform that was here. It sits on the new one, and looks the way it looked along the track.
    const before = island.at('cat'), cat = island.take('cat'), box = new Box3().setFromObject(cat), to = bend(new Vector3(...CAT));
    const s0 = track.nearest(before.x, before.z).s, s1 = track.nearest(to.x, to.z).s, from = track.tangent(s0, new Vector3()), now = track.tangent(s1, new Vector3());
    cat.position.sub(box.getCenter(P).setY(box.min.y));
    cat.applyQuaternion(new Quaternion().setFromUnitVectors(from, now));
    cat.position.applyQuaternion(new Quaternion().setFromUnitVectors(from, now)).add(to);
    group.add(cat);
  }

  // Personal Blog. The lamps are in the pergola and in the lantern beside the garden bench.
  install('blog', []);

  return {
    list,
    update(time: number, dt: number) { for (const move of moves) move(time, dt); },
    /** 0 is day, 1 is night. `lights`: whether the lamps take part. A lamp that is off still costs time for every pixel, so by day they do not. */
    setNight(k: number, lights: boolean) {
      for (const [l, strength] of lamps) { l.intensity = strength * k; l.visible = lights; }
      for (const [m, day] of glow) m.emissiveIntensity = day + (2 - day) * k;
    }
  };
}
