// Everything on and around the island that is not the train: track, tunnel, bridge, water, trees, station, clouds, stars.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide,
  ExtrudeGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, PointLight, Points,
  PointsMaterial, RepeatWrapping, Shape, SphereGeometry, Vector3, type MeshStandardMaterialParameters
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAKE, Land, rim, STREAM_ANGLE, TUNNEL_HALF, WATER_Y } from './land';
import { rng } from './noise';
import { HALF_GAUGE, RAIL_TOP, sweep, type Track } from './track';

export interface Scenery {
  group: Group;        // moves with the island
  sky: Group;          // stays where it is
  update(time: number, dt: number): void;
  /** 0 is day, 1 is night. */
  setNight(k: number): void;
}

const STONE = 0x9a9388;

function flat(colour: number, more: MeshStandardMaterialParameters = {}) {
  return new MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true, ...more });
}

/** Gives every corner of a shape one colour, so that shapes of different colours can be joined into one. */
function tint(g: BufferGeometry, colour: number) {
  const out = g.index ? g.toNonIndexed() : g, c = new Color(colour), n = out.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  out.setAttribute('color', new BufferAttribute(a, 3));
  out.deleteAttribute('uv');
  return out;
}

export function buildScenery(track: Track, land: Land): Scenery {
  const group = new Group(), sky = new Group(), random = rng(11), L = track.length;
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

  group.add(land.build());

  // Track: ballast, sleepers, two rails.
  const two = { side: DoubleSide };
  add(sweep(track, 0, L, 360, [[-1.1, -0.03], [-0.85, 0.1], [0.85, 0.1], [1.1, -0.03]]), flat(0x8d8573, two));
  const steel = new MeshStandardMaterial({ color: 0x7b8087, roughness: 0.45, metalness: 0.6, flatShading: true, side: DoubleSide });
  for (const side of [-HALF_GAUGE, HALF_GAUGE]) {
    add(sweep(track, 0, L, 360, [[side - 0.035, 0.16], [side - 0.035, RAIL_TOP], [side + 0.035, RAIL_TOP], [side + 0.035, 0.16]]), steel);
  }
  const sleepers = Math.round(L / 0.42);
  copies(new BoxGeometry(1.5, 0.07, 0.2), flat(0x5b4130), sleepers, i => {
    track.point(i / sleepers * L, 0, 0.135, dummy.position);
    dummy.lookAt(P.copy(dummy.position).add(track.tangent(i / sleepers * L, T)));
  });
  dummy.rotation.set(0, 0, 0);

  // Tunnel: a stone face at each end and a dark lining, so that nobody sees the inside of the mountain.
  const stone = flat(STONE);
  const face = new Shape();
  face.moveTo(-2.4, -0.1); face.lineTo(-1.15, -0.1); face.lineTo(-1.15, 2.2); face.absarc(0, 2.2, 1.15, Math.PI, 0, true); face.lineTo(1.15, -0.1);
  face.lineTo(2.4, -0.1); face.lineTo(2.4, 3.9); face.lineTo(1.5, 4.7); face.lineTo(-1.5, 4.7); face.lineTo(-2.4, 3.9);
  const ring = new Shape();
  ring.moveTo(-1.45, -0.1); ring.lineTo(-1.15, -0.1); ring.lineTo(-1.15, 2.2); ring.absarc(0, 2.2, 1.15, Math.PI, 0, true); ring.lineTo(1.15, -0.1);
  ring.lineTo(1.45, -0.1); ring.lineTo(1.45, 2.2); ring.absarc(0, 2.2, 1.45, 0, Math.PI, false);
  for (const end of [-1, 1]) {
    const portal = onTrack(land.tunnelS + end * TUNNEL_HALF);
    add(new ExtrudeGeometry(face, { depth: 1, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.5), stone, portal);
    add(new ExtrudeGeometry(ring, { depth: 1.2, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.6), flat(0xb8b1a4), portal);
  }
  const arch: [number, number][] = [[-1.15, -0.05]];
  for (let i = 0; i <= 10; i++) arch.push([-1.15 * Math.cos(i / 10 * Math.PI), 2.2 + 1.15 * Math.sin(i / 10 * Math.PI)]);
  arch.push([1.15, -0.05]);
  add(sweep(track, land.tunnelS - TUNNEL_HALF - 0.3, land.tunnelS + TUNNEL_HALF + 0.3, 16, arch), flat(0x15120f, two), group, false);

  // Bridge over the stream: a stone arch under the ballast, with a low wall on each side.
  const bridge = onTrack(land.bridgeS);
  const span = new Shape();
  span.moveTo(-1.9, -1.1); span.lineTo(-0.8, -1.1); span.lineTo(-0.8, -0.6); span.absellipse(0, -0.6, 0.8, 0.5, Math.PI, 0, true); span.lineTo(0.8, -1.1);
  span.lineTo(1.9, -1.1); span.lineTo(1.9, -0.03); span.lineTo(-1.9, -0.03);
  add(new ExtrudeGeometry(span, { depth: 2.4, bevelEnabled: false, curveSegments: 8 }).rotateY(-Math.PI / 2).translate(1.2, 0, 0), stone, bridge);
  for (const x of [-1.14, 1.14]) add(new BoxGeometry(0.14, 0.3, 3.8).translate(x, 0.1, 0), stone, bridge);

  // Water: the lake, the stream, and the fall off the edge.
  const water = new MeshStandardMaterial({ color: 0x3fa7d6, roughness: 0.18, metalness: 0.05, transparent: true, opacity: 0.88 });
  const ux = Math.cos(STREAM_ANGLE), uz = Math.sin(STREAM_ANGLE), edge = rim(STREAM_ANGLE), from = Math.hypot(LAKE.x, LAKE.z), reach = edge - 0.6 - from;
  const lake = add(new CircleGeometry(LAKE.r, 28).rotateX(-Math.PI / 2), water, group, false);
  lake.position.set(LAKE.x, WATER_Y, LAKE.z);
  lake.receiveShadow = true;
  const stream = add(new PlaneGeometry(reach, 1.7).rotateX(-Math.PI / 2), water, group, false);
  stream.position.set(ux * (from + reach / 2), WATER_Y, uz * (from + reach / 2));
  stream.rotation.y = -STREAM_ANGLE;
  stream.receiveShadow = true;

  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 256;
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = 'rgba(150,205,240,.6)';
  pen.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 90; i++) {
    const x = random() * 64, y = random() * 256, len = 20 + random() * 90, w = 1 + random() * 3;
    pen.fillStyle = `rgba(255,255,255,${0.25 + random() * 0.6})`;
    for (const wrap of [0, -256]) pen.fillRect(x, y + wrap, w, len);
  }
  const streaks = new CanvasTexture(canvas);
  streaks.wrapS = streaks.wrapT = RepeatWrapping;
  const fallPos: number[] = [], fallCol: number[] = [], fallUv: number[] = [], fallIndex: number[] = [], STEPS = 26;
  for (let k = 0; k <= STEPS; k++) {
    const t = k / STEPS * 2.6, out = edge - 0.6 + 0.9 * t, y = WATER_Y - 2.2 * t * t, w = 0.62 + 0.12 * t, alpha = 1 - (Math.max(0, k / STEPS - 0.55) / 0.45) ** 2;
    for (const side of [-1, 1]) {
      fallPos.push(ux * out - uz * w * side, y, uz * out + ux * w * side);
      fallCol.push(1, 1, 1, alpha);
      fallUv.push(side > 0 ? 1 : 0, (0.9 * t + 2.2 * t * t) / 5);
    }
    if (k) { const a = k * 2 - 2; fallIndex.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const fallGeometry = new BufferGeometry();
  fallGeometry.setAttribute('position', new BufferAttribute(new Float32Array(fallPos), 3));
  fallGeometry.setAttribute('color', new BufferAttribute(new Float32Array(fallCol), 4));
  fallGeometry.setAttribute('uv', new BufferAttribute(new Float32Array(fallUv), 2));
  fallGeometry.setIndex(fallIndex);
  const fallMaterial = new MeshBasicMaterial({ map: streaks, transparent: true, vertexColors: true, side: DoubleSide, depthWrite: false });
  add(fallGeometry, fallMaterial, group, false);

  // Station on the inner side of the track: a platform that follows the curve, a house and two lamps.
  const station = onTrack(land.stationS);
  add(sweep(track, land.stationS - 3.2, land.stationS + 3.2, 14, [[-1, -0.05], [-1, 0.36], [-2.7, 0.36], [-2.7, -0.05]], false, true), flat(0xb9b2a4, two));
  add(new BoxGeometry(1.1, 1.5, 2.8).translate(-2.05, 1.11, 0), flat(0xe8d9b8), station);
  const gable = new Shape();
  gable.moveTo(-0.9, 0); gable.lineTo(0.9, 0); gable.lineTo(0, 0.7);
  add(new ExtrudeGeometry(gable, { depth: 3.4, bevelEnabled: false }).translate(-2, 1.86, -1.7), flat(0x9c4a35), station);
  add(new BoxGeometry(0.04, 0.8, 0.42).translate(-1.49, 0.76, 0), flat(0x5b4130), station);
  const glow = new MeshStandardMaterial({ color: 0x33414d, emissive: 0xffc56b, emissiveIntensity: 0, roughness: 0.4 });
  for (const x of [-1.49, -2.61]) for (const z of [-0.85, 0.85]) add(new BoxGeometry(0.04, 0.42, 0.5).translate(x, 1.25, z), glow, station);
  add(new BoxGeometry(0.28, 0.07, 0.9).translate(-1.75, 0.6, 2.05), flat(0x5b4130), station);
  add(new BoxGeometry(0.06, 0.24, 0.8).translate(-1.86, 0.48, 2.05), flat(0x5b4130), station);
  const bulb = new MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffc56b, emissiveIntensity: 0 });
  const lamps: PointLight[] = [];
  for (const z of [-2.7, 2.7]) {
    add(new CylinderGeometry(0.035, 0.05, 1.5, 6).translate(-1.3, 1.11, z), flat(0x2e353b), station);
    add(new SphereGeometry(0.11, 8, 6).translate(-1.3, 1.92, z), bulb, station, false);
    const light = new PointLight(0xffc56b, 0, 8, 1.6);
    light.position.set(-1.3, 1.95, z);
    station.add(light);
    lamps.push(light);
  }

  // Water tower on the outer side, a little before the station.
  const tower = onTrack(land.stationS + 6.5);
  const towerAt = track.point(land.stationS + 6.5, 2.3, 0, new Vector3()), base = land.height(towerAt.x, towerAt.z);
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
    add(new CylinderGeometry(0.05, 0.06, 1.9, 5).translate(2.3 + x, base + 0.9, z), flat(0x5b4130), tower);
  }
  add(new CylinderGeometry(0.75, 0.7, 1.1, 10).translate(2.3, base + 2.35, 0), flat(0x8a5a3a), tower);
  add(new ConeGeometry(0.85, 0.5, 10).translate(2.3, base + 3.15, 0), flat(0x4b4f55), tower);
  add(new BoxGeometry(0.9, 0.08, 0.1).translate(1.35, base + 2.0, 0), flat(0x4b4f55), tower);

  // Trees and rocks, on dry ground that is not too steep and not on the railway.
  const pine = mergeGeometries([
    tint(new CylinderGeometry(0.07, 0.1, 0.5, 5).translate(0, 0.25, 0), 0x6a4a33), tint(new ConeGeometry(0.55, 0.9, 6).translate(0, 0.85, 0), 0x2f6b3f),
    tint(new ConeGeometry(0.42, 0.8, 6).translate(0, 1.35, 0), 0x37784a), tint(new ConeGeometry(0.28, 0.7, 6).translate(0, 1.8, 0), 0x3f8553)
  ]);
  const leafy = mergeGeometries([
    tint(new CylinderGeometry(0.08, 0.11, 0.8, 5).translate(0, 0.4, 0), 0x6a4a33), tint(new IcosahedronGeometry(0.62, 0).translate(0, 1.2, 0), 0x5da84a),
    tint(new IcosahedronGeometry(0.42, 0).translate(0.32, 1.55, 0.15), 0x79bf58)
  ]);
  const spots = (count: number, maxHeight: number, clear: number) => {
    const found: Vector3[] = [];
    for (let tries = 0; found.length < count && tries < count * 60; tries++) {
      const th = random() * Math.PI * 2, r = Math.sqrt(random()) * (rim(th) - 0.9), x = r * Math.cos(th), z = r * Math.sin(th), near = track.nearest(x, z);
      if (Math.abs(near.d) < clear || land.water(x, z) > 0.02) continue;
      const fromStation = Math.abs(track.along(land.stationS, near.s));
      if (fromStation < 5.2 && near.d < 0 && near.d > -5) continue;                     // station
      if (Math.abs(track.along(land.stationS + 6.5, near.s)) < 1.6 && near.d > 0) continue;   // water tower
      const h = land.height(x, z);
      if (h > maxHeight || Math.abs(land.height(x + 0.4, z) - h) + Math.abs(land.height(x, z + 0.4) - h) > 0.5) continue;
      if (found.some(f => (f.x - x) ** 2 + (f.z - z) ** 2 < 0.8)) continue;
      found.push(new Vector3(x, h, z));
    }
    return found;
  };
  const plants = new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const place = (at: Vector3[], low: number, high: number, sink: number) => (i: number) => {
    const k = low + random() * (high - low);
    dummy.position.copy(at[i]).y -= sink;
    dummy.rotation.set(0, random() * 6.28, 0);
    dummy.scale.set(k, k * (0.85 + random() * 0.3), k);
  };
  const pines = spots(46, 4.2, 2.3), leafies = spots(16, 1.2, 2.4), rocks = spots(30, 2.5, 1.5);
  copies(pine, plants, pines.length, place(pines, 0.85, 1.5, 0.08));
  copies(leafy, plants, leafies.length, place(leafies, 0.9, 1.4, 0.08));
  copies(new DodecahedronGeometry(0.32, 0), flat(0x8f887d), rocks.length, place(rocks, 0.5, 1.6, 0.05));
  dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);

  // Small rocks that float near the island.
  const drifters: { g: Group; y: number; phase: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new Group(), r = 0.6 + random() * 0.8, th = i / 6 * Math.PI * 2 + random() * 0.6, far = 17 + random() * 4.5, y = -5 + random() * 6;
    add(new ConeGeometry(r, r * 2, 7).rotateX(Math.PI).translate(0, -r, 0), flat(0x6f6a62), g);
    add(new CylinderGeometry(r * 1.03, r, 0.24, 7).translate(0, 0.1, 0), flat(0x74b455), g);
    if (i % 2 === 0) add(pine, plants, g).position.set(r * 0.2, 0.15, 0);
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
    for (let b = 0; b < blobs; b++) {
      const m = add(puff, white, g, false), k = 1 + random() * 1.1;
      m.scale.set(k * 1.25, k * 0.72, k);
      m.position.set((b - (blobs - 1) / 2) * 1.5 + random() * 0.5, random() * 0.5, random() * 1.2 - 0.6);
    }
    g.scale.setScalar(away ? 1.8 : 1);
    sky.add(g);
    clouds.push({
      g, far: away ? 42 + random() * 16 : 20 + random() * 12, y: away ? -12 + random() * 30 : (i % 2 ? 7.5 + random() * 6 : -11 + random() * 6),
      angle: random() * Math.PI * 2, speed: (0.012 + random() * 0.02) * (away ? 0.4 : 1)
    });
  }

  // Stars, for the night.
  const starPos = new Float32Array(500 * 3);
  for (let i = 0; i < 500; i++) P.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize().multiplyScalar(140).toArray(starPos, i * 3);
  const starGeometry = new BufferGeometry();
  starGeometry.setAttribute('position', new BufferAttribute(starPos, 3));
  const starMaterial = new PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
  const stars = new Points(starGeometry, starMaterial);
  stars.visible = false;
  sky.add(stars);

  return {
    group, sky,
    update(time, dt) {
      streaks.offset.y -= dt * 0.55;
      for (const c of clouds) {
        c.angle += c.speed * dt;
        c.g.position.set(c.far * Math.cos(c.angle), c.y, c.far * Math.sin(c.angle));
        c.g.rotation.y = -c.angle;
      }
      for (const d of drifters) d.g.position.y = d.y + 0.35 * Math.sin(time * 0.6 + d.phase);
    },
    setNight(k) {
      glow.emissiveIntensity = 1.6 * k;
      bulb.emissiveIntensity = 2.5 * k;
      for (const l of lamps) l.intensity = 9 * k;
      starMaterial.opacity = k;
      stars.visible = k > 0.01;
      fallMaterial.color.setScalar(1 - 0.62 * k);
      white.color.setScalar(1 - 0.35 * k);
    }
  };
}
