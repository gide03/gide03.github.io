// Everything on and around the island that is not the train: the island model, the track, the tunnel, the stations, clouds, stars.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Points, PointsMaterial, Shape, Vector3
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Birds } from './birds';
import { buildCrossing, type Passing } from './crossing';
import { addBridge } from './bridge';
import type { Light } from './daylight';
import { buildFireflies } from './glow';
import { Island, TUNNEL, type IslandAssets } from './island';
import { rng } from './noise';
import { flat } from './parts';
import { buildRopeBridge } from './ropebridge';
import { buildStations, type Station, type StationModels } from './stations';
import { HALF_GAUGE, RAIL_TOP, sweep, type Track } from './track';
import { buildWater } from './water';

export interface Scenery {
  group: Group;        // moves with the island
  sky: Group;          // stays where it is
  stations: Station[];
  update(time: number, dt: number, train: Passing): void;
  /** `lights`: whether the lamps take part. */
  setLight(light: Light, lights: boolean): void;
}

const STONE = 0xb3a691;

export function buildScenery(track: Track, assets: IslandAssets, models: StationModels, bridge: Group, small: boolean): Scenery {
  const group = new Group(), sky = new Group(), random = rng(11), L = track.length, island = new Island(assets);
  const P = new Vector3(), T = new Vector3(), dummy = new Object3D();
  const add = (g: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, parent: Object3D = group, shadow = true) => {
    const m = new Mesh(g, material);
    m.castShadow = m.receiveShadow = shadow;
    parent.add(m);
    return m;
  };
  /** A group at a track point: its z axis is the direction of travel, its x axis points away from the island centre. */
  const onTrack = (s: number) => {
    const g = new Group();
    track.point(s, 0, 0, g.position);
    g.lookAt(P.copy(g.position).add(track.tangent(s, T)));
    group.add(g);
    return g;
  };
  /** Places copies of one shape. `each` sets up `dummy` for copy i. */
  const copies = (g: BufferGeometry, material: MeshStandardMaterial, count: number, each: (i: number) => void) => {
    const m = new InstancedMesh(g, material, count);
    for (let i = 0; i < count; i++) { each(i); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); }
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };

  group.add(island.mesh, island.tree);

  // Track, over the flattened rails of the model: a bed of ballast with a darker shoulder, sleepers, and two rails with a foot and a bright head.
  const two = { side: DoubleSide };
  add(sweep(track, 0, L, 480, [[-1.12, -0.03], [-0.86, 0.13], [0.86, 0.13], [1.12, -0.03]]), flat(0x9b927f, two));
  const steel = new MeshStandardMaterial({ color: 0x8e959d, roughness: 0.32, metalness: 0.85, flatShading: true, side: DoubleSide });
  const rust = new MeshStandardMaterial({ color: 0x5a4034, roughness: 0.8, metalness: 0.3, flatShading: true, side: DoubleSide });
  for (const side of [-HALF_GAUGE, HALF_GAUGE]) {
    add(sweep(track, 0, L, 480, [[side - 0.07, 0.19], [side - 0.07, 0.21], [side - 0.02, 0.23], [side - 0.02, RAIL_TOP - 0.04]]), rust);
    add(sweep(track, 0, L, 480, [[side + 0.02, RAIL_TOP - 0.04], [side + 0.02, 0.23], [side + 0.07, 0.21], [side + 0.07, 0.19]]), rust);
    add(sweep(track, 0, L, 480, [[side - 0.04, RAIL_TOP - 0.04], [side - 0.04, RAIL_TOP], [side + 0.04, RAIL_TOP], [side + 0.04, RAIL_TOP - 0.04]], true), steel);
  }
  const sleepers = Math.round(L / 0.46);
  copies(new BoxGeometry(1.56, 0.09, 0.22), flat(0x4f3829), sleepers, i => {
    track.point(i / sleepers * L, 0, 0.15, dummy.position);
    dummy.lookAt(P.copy(dummy.position).add(track.tangent(i / sleepers * L, T)));
  });
  dummy.rotation.set(0, 0, 0);

  // Tunnel. The rock of the model is solid for most of the way, so the train runs inside a dark lining, and where it comes out
  // there is a stone portal in the hole that tools/build-island.py cut for it. The other end is the arch of the model.
  const out = track.atModel(TUNNEL.from), into = track.atModel(TUNNEL.to), dark = flat(0x15120f, two);
  const face = new Shape();
  face.moveTo(-1.5, -0.1); face.lineTo(-1.15, -0.1); face.lineTo(-1.15, 2.3); face.absarc(0, 2.3, 1.15, Math.PI, 0, true); face.lineTo(1.15, -0.1);
  face.lineTo(1.5, -0.1); face.lineTo(1.5, 2.3); face.absarc(0, 2.3, 1.5, 0, Math.PI, false);
  add(new ExtrudeGeometry(face, { depth: 2.5, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -2.3), flat(STONE), onTrack(out));
  const arch: [number, number][] = [[-1.15, -0.05]];
  for (let i = 0; i <= 10; i++) arch.push([-1.15 * Math.cos(i / 10 * Math.PI), 2.3 + 1.15 * Math.sin(i / 10 * Math.PI)]);
  arch.push([1.15, -0.05]);
  add(sweep(track, into + 1, out - 0.3, 24, arch), dark, group, false);

  addBridge(group, bridge);
  buildRopeBridge(group);
  const water = buildWater(group, island);
  const stations = buildStations(group, track, island, models), crossing = buildCrossing(group, track, island);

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

  // The living things: fewer of them on a phone.
  const birds = new Birds(island.tree, small ? 9 : 14), fireflies = buildFireflies(small ? 55 : 90);
  let opened = false;
  group.add(birds.mesh, fireflies.mesh);

  return {
    group, sky, stations: stations.list,
    update(time, dt, train) {
      stations.update(time, dt);
      water.update(time);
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
      birds.setNight(light.night > 0.5, !opened);
      fireflies.setNight(light.night);
      opened = true;
      white.color.copy(light.cloud);
    }
  };
}
