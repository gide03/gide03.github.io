// Everything on and around the island that is not the train: the island model with its stations, bridges and animals, and around it clouds, rocks and stars.
import {
  AnimationMixer, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, Points, PointsMaterial, Vector3
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Birds } from './birds';
import { buildCrossing, type Passing } from './crossing';
import type { Light } from './daylight';
import { buildFireflies, buildHalos } from './glow';
import { SCALE, type Island } from './island';
import { rng } from './noise';
import { flat } from './parts';
import { addRopeBridge, type PhotoBridge } from './ropebridge';
import { buildStations, type Station, type StationModels } from './stations';
import type { Track } from './track';

export interface Scenery {
  group: Group;        // moves with the island
  sky: Group;          // stays where it is
  stations: Station[];
  photos: PhotoBridge;
  /** Where along the track the tunnel begins and ends, in the direction of travel. */
  tunnel: { from: number; to: number };
  update(time: number, dt: number, train: Passing): void;
  /** `lights`: whether the lamps take part. */
  setLight(light: Light, lights: boolean): void;
}

// The animals that the model's animation `animals_idle` moves. Each is taken out of the island with all below it, so a head moves with its body.
const ANIMALS = ['deer', 'fawn', 'sheep_1', 'sheep_2', 'owl', 'duck_1', 'duck_2', 'rabbit_1', 'rabbit_2'];
// Materials of the model that shine, and how bright each is by day and at night. Those of the train are in train.ts.
const GLOW: Record<string, [number, number]> = { lamp_glow: [0.35, 4], cottage_glow: [1, 6], screen_glow: [2, 2.6], glass_cyan: [1, 2.2], owl_eye: [1, 3] };

/** `island`: the train is taken out of it already. `calm`: the animals stand still. */
export function buildScenery(track: Track, island: Island, models: StationModels, small: boolean, calm: boolean): Scenery {
  const group = new Group(), sky = new Group(), random = rng(11);
  const P = new Vector3();
  const add = (g: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, parent: Object3D = group, shadow = true) => {
    const m = new Mesh(g, material);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };

  // The tunnel: the stretch of track between its two arches of stone.
  const tunnel = { from: Infinity, to: -Infinity }, arches = island.corners('tunnel_arch'), middle = track.nearest(arches[0].x, arches[0].z).s;
  for (const p of arches) {
    const s = middle + track.along(middle, track.nearest(p.x, p.z).s);
    tunnel.from = Math.min(tunnel.from, s); tunnel.to = Math.max(tunnel.to, s);
  }
  const leaves = island.corners('great_tree_crown');

  const photos = addRopeBridge(group, island, small), stations = buildStations(group, track, island, models, small), crossing = buildCrossing(group, track, island);

  // The animals. The animation was made for the model in metres, so the ways it moves them become longer.
  const animals = new Group(), mixer = new AnimationMixer(animals), idle = island.clips.find(c => c.name === 'animals_idle');
  for (const name of ANIMALS) animals.add(island.take(name));
  group.add(animals);
  if (idle && !calm) {
    for (const t of idle.tracks) if (t.name.endsWith('.position')) t.values = t.values.map(v => v * SCALE);
    mixer.clipAction(idle).play();
  }

  island.join(group);
  const halos = buildHalos(island.lamps);
  group.add(halos.mesh);

  // Small rocks that float near the island.
  const drifters: { g: Group; y: number; phase: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new Group(), r = 0.7 + random() * 0.9, th = i / 6 * Math.PI * 2 + random() * 0.6, far = 27 + random() * 6, y = -9 + random() * 9;
    add(new ConeGeometry(r, r * 2, 7).rotateX(Math.PI).translate(0, -r, 0), flat(0x6f6a62), g);
    add(new CylinderGeometry(r * 1.03, r, 0.24, 7).translate(0, 0.1, 0), flat(0x74b455), g);
    g.position.set(far * Math.cos(th), y, far * Math.sin(th));
    g.rotation.y = random() * 6;
    sky.add(g);
    drifters.push({ g, y, phase: random() * 6 });
  }

  // Clouds go around the island, above and below it, so they do not hide it.
  const white = flat(0xffffff), puff = new IcosahedronGeometry(1, 1);
  const clouds: { g: Group; far: number; y: number; angle: number; speed: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const g = new Group(), blobs = 4 + Math.floor(random() * 3), away = i >= 8;
    const shapes: BufferGeometry[] = [];
    for (let b = 0; b < blobs; b++) {
      const k = 1 + random() * 1.1;
      shapes.push(puff.clone().scale(k * 1.25, k * 0.72, k).translate((b - (blobs - 1) / 2) * 1.5 + random() * 0.5, random() * 0.5, random() * 1.2 - 0.6));
    }
    add(mergeGeometries(shapes), white, g, false);
    g.scale.setScalar(away ? 2.6 : 1.5);
    sky.add(g);
    clouds.push({
      g, far: away ? 62 + random() * 24 : 31 + random() * 14, y: away ? -18 + random() * 44 : (i % 2 ? 24 + random() * 8 : -27 + random() * 8),
      angle: random() * Math.PI * 2, speed: (0.012 + random() * 0.02) * (away ? 0.4 : 1)
    });
  }

  // Stars. The sky is dark by day too.
  const starPos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) P.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(300).toArray(starPos, i * 3);
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(starPos, 3));
  const starMaterial = new PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false });
  const stars = new Points(starGeometry, starMaterial);
  sky.add(stars);

  // The living things in the air: fewer of them on a phone.
  const birds = new Birds(leaves, small ? 9 : 14), fireflies = buildFireflies(small ? 55 : 90);
  let opened = false;
  group.add(birds.mesh, fireflies.mesh);

  return {
    group, sky, stations: stations.list, photos, tunnel,
    update(time, dt, train) {
      stations.update(time, dt);
      mixer.update(dt);
      birds.update(dt);
      fireflies.update(time);
      crossing.update(time, dt, train);
      for (const c of clouds) {
        c.angle += c.speed * dt;
        c.g.position.set(c.far * Math.cos(c.angle), c.y, c.far * Math.sin(c.angle));
        c.g.rotation.y = -c.angle;
      }
      for (const d of drifters) d.g.position.y = d.y + 0.35 * Math.sin(time * 0.6 + d.phase);
    },
    setLight(light, lights) {
      stations.setNight(light.lamps, lights);
      photos.setLight(light.lamps, lights);
      halos.setPower(light.lamps);
      for (const [name, [day, night]] of Object.entries(GLOW)) {
        const m = island.glow.get(name);
        if (m) m.emissiveIntensity = day + (night - day) * light.lamps;
      }
      birds.setNight(light.night > 0.5, !opened);
      fireflies.setNight(light.night);
      opened = true;
      white.color.copy(light.cloud);
    }
  };
}
