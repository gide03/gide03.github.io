// The one frame loop: moves the train, the smoke, the clouds and the camera, and draws.
import { ACESFilmicToneMapping, Color, DirectionalLight, Group, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BOTTOM, RADIUS, TOP, TUNNEL, type IslandAssets } from './island';
import { buildScenery } from './scenery';
import type { StationId, StationModels } from './stations';
import { whistle as playWhistle } from './sound';
import { Track } from './track';
import { CHIMNEY, NOSE, Smoke, Train, TRAIN_LENGTH, WHISTLE, type TrainAssets } from './train';

export type View = 'orbit' | 'chase' | 'cab';
export interface World {
  /** Speed in track units per second. */
  setSpeed(v: number): void;
  setView(v: View): void;
  setNight(on: boolean): void;
  whistle(): void;
  dispose(): void;
}

const DAY = { sky: new Color(0xd6ecff), ground: new Color(0xb3a78f), sun: new Color(0xfff0d8) };
const NIGHT = { sky: new Color(0x3c518c), ground: new Color(0x1b1d2b), sun: new Color(0x9db9ff) };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Assets { train: TrainAssets; island: IslandAssets; stations: StationModels; bridge: Group }

/** `label` gives the page element that names a station; the world keeps it over the station. */
export function createWorld(canvas: HTMLCanvasElement, assets: Assets, start: { night: boolean; calm: boolean }, label: (id: StationId) => HTMLElement | null): World {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene(), camera = new PerspectiveCamera(42, 1, 0.1, 800);
  const hemi = new HemisphereLight(DAY.sky, DAY.ground, 1.2), sun = new DirectionalLight(DAY.sun, 2.8);
  sun.position.set(30, 52, 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = RADIUS + 3;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: TOP + 4, bottom: BOTTOM, near: 10, far: 130 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  scene.add(hemi, sun);

  const track = new Track(), scenery = buildScenery(track, assets.island, assets.stations, assets.bridge), train = new Train(assets.train), smoke = new Smoke();
  const tunnelIn = track.atModel(TUNNEL.to), tunnelOut = track.atModel(TUNNEL.from);   // the train runs against the model's angle
  const island = scenery.group;     // the island and all that rides on it; it bobs a little
  island.add(train.group, smoke.mesh);
  scene.add(island, scenery.sky);

  camera.position.set(19, 23, 52);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1.5, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 12; controls.maxDistance = 130;
  controls.maxPolarAngle = Math.PI * 0.72;
  controls.autoRotate = !start.calm;
  controls.autoRotateSpeed = 0.45;
  const stopTurning = () => { controls.autoRotate = false; };
  controls.addEventListener('start', stopTurning);

  let view: View = 'orbit', want = 3, speed = 0, s = scenery.stations[0].s, night = start.night ? 1 : 0, nightWant = night, puffAt = 0, idle = 0;
  let last = performance.now(), time = 0, frame = 0, width = 0, height = 0;
  const orbitFrom = camera.position.clone(), a = new Vector3(), b = new Vector3(), dir = new Vector3(), outward = new Vector3();

  function applyNight(k: number) {
    hemi.color.lerpColors(DAY.sky, NIGHT.sky, k);
    hemi.groundColor.lerpColors(DAY.ground, NIGHT.ground, k);
    hemi.intensity = mix(1.2, 0.8, k);
    sun.color.lerpColors(DAY.sun, NIGHT.sun, k);
    sun.intensity = mix(2.8, 1.4, k);
    train.headlight.intensity = 120 * k;
    scenery.setNight(k);
  }
  applyNight(night);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    lens();
  }

  function lens() {
    const wide = view === 'cab' ? 64 : 42;
    camera.fov = width < height ? Math.min(82, wide * (height / width) ** 0.75) : wide;   // a tall screen needs a wider view to show the whole island
    camera.updateProjectionMatrix();
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; time += dt;
    resize();

    speed += (want - speed) * Math.min(1, dt * 1.4);
    if (Math.abs(speed) < 0.005 && want === 0) speed = 0;
    s += speed * dt;
    island.position.y = 0.3 * Math.sin(time * 0.45);
    train.place(track, s);
    island.updateMatrixWorld(true);

    // One puff for every stretch of track; a standing locomotive lets out a small one now and then.
    const hidden = track.along(tunnelIn, s + CHIMNEY.z) > -0.3 && track.along(s + CHIMNEY.z, tunnelOut) > -0.4;
    puffAt += speed * dt; idle += dt;
    track.tangent(s, dir);
    if (!hidden && (puffAt > 0.8 || (speed < 0.3 && idle > 0.9))) {
      island.worldToLocal(train.locomotive.localToWorld(a.copy(CHIMNEY)));
      const k = Math.min(1, speed / 3);
      smoke.emit(a, dir.x * speed * 0.3 + (Math.random() - 0.5) * 0.3, 1.5 + k * 0.9, dir.z * speed * 0.3 + (Math.random() - 0.5) * 0.3, 0.42 + 0.35 * k + Math.random() * 0.15, 2.6 + Math.random());
      puffAt = 0; idle = 0;
    }
    smoke.update(dt);
    scenery.update(time, dt, { front: s + NOSE, length: TRAIN_LENGTH, speed });

    if (night !== nightWant) {
      night += Math.sign(nightWant - night) * Math.min(Math.abs(nightWant - night), dt * 1.2);
      applyNight(night);
    }

    if (view === 'orbit') controls.update();
    else if (view === 'chase') {
      train.locomotive.getWorldPosition(a);
      outward.set(dir.z, 0, -dir.x);
      b.copy(a).addScaledVector(dir, -10).addScaledVector(outward, 6.5).setY(a.y + 5.2);
      camera.position.lerp(b, 1 - Math.exp(-dt * 3.5));
      camera.lookAt(a.addScaledVector(dir, 1.5).setY(a.y + 1.3));
    }
    else {
      train.locomotive.localToWorld(camera.position.set(0.95, 2.1, -1.9));   // the driver leans out of the cab
      camera.lookAt(train.locomotive.localToWorld(a.set(0.95, 1.5, 12)));
    }
    renderer.render(scene, camera);

    // The station names are page elements; each is kept over its station, and dimmed when the station is on the far side.
    const middle = camera.position.distanceTo(island.position);
    for (const st of scenery.stations) {
      const el = label(st.id);
      if (!el) continue;
      island.localToWorld(a.copy(st.anchor));
      const far = camera.position.distanceTo(a) > middle + 4;
      a.project(camera);
      el.hidden = a.z > 1 || Math.abs(a.x) > 1.2 || Math.abs(a.y) > 1.2;
      el.classList.toggle('far', far);
      const x = Math.min(width - 64, Math.max(64, (a.x + 1) / 2 * width));   // a name near the side of the screen stays whole
      el.style.transform = `translate(${x.toFixed(1)}px,${((1 - a.y) / 2 * height).toFixed(1)}px)`;
    }
  }
  frame = requestAnimationFrame(tick);

  if (import.meta.env.DEV) Object.assign(window, { camera, controls, train, track, scenery });   // for looking around from the console
  return {
    setSpeed(v) { want = v; },
    setView(v) {
      if (v === view) return;
      if (view === 'orbit') orbitFrom.copy(camera.position);
      view = v;
      controls.enabled = v === 'orbit';
      lens();
      if (v === 'orbit') { camera.position.copy(orbitFrom); controls.update(); }
    },
    setNight(on) { nightWant = on ? 1 : 0; },
    whistle() {
      playWhistle();
      for (let i = 0; i < 7; i++) {
        island.worldToLocal(train.locomotive.localToWorld(a.copy(WHISTLE)));
        smoke.emit(a, (Math.random() - 0.5) * 1.2, 2.2 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2, 0.22 + Math.random() * 0.14, 1 + Math.random() * 0.6);
      }
    },
    dispose() {
      cancelAnimationFrame(frame);
      controls.removeEventListener('start', stopTurning);
      controls.dispose();
      scene.traverse(o => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      });
      for (const t of [assets.train.colour, assets.train.normal, assets.island.colour, assets.island.normal]) t.dispose();
      renderer.dispose();
    }
  };
}
