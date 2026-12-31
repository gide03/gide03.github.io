// The one frame loop: moves the train, the smoke, the clouds and the camera, and draws.
import { ACESFilmicToneMapping, DirectionalLight, HemisphereLight, Mesh, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LIGHT, type Time } from './daylight';
import { BOTTOM, Island, RADIUS, SCALE, smallScreen, TOP, type IslandFile } from './island';
import { FAR, FRAME, STAND } from './ropebridge';
import { buildScenery } from './scenery';
import type { StationId, StationModels } from './stations';
import { awake, hush, openSound, wake, whistle as playWhistle, type Sound } from './sound';
import { Track } from './track';
import { Smoke } from './smoke';
import { CHIMNEY, DRIVER, Train, WHISTLE } from './train';

/** 'tour' looks at the train from outside the island: it stands back at a station and follows the train on the ride. */
export type View = 'tour' | 'orbit' | 'chase' | 'cab' | 'photos';
export interface World {
  /** The first picture can be drawn. */
  ready: Promise<void>;
  /** Speed in track units per second. */
  setSpeed(v: number): void;
  /** Drives forward to a station and stops there. Calls `arrived` once, unless something else moves the train first. */
  goTo(id: StationId, arrived: () => void): void;
  /** Height in pixels that the page covers at the bottom; the tour view keeps the train above it. */
  setCover(px: number): void;
  setView(v: View): void;
  /** Which picture on the rope bridge the 'photos' view stands in front of, from 0. */
  setPhoto(i: number): void;
  setTime(t: Time): void;
  whistle(): void;
  /** The train, the animals and the song. Calls `heard` when they really play: a browser can wait for the first click. */
  setSound(on: boolean, heard: () => void): void;
  dispose(): void;
}

const CRUISE = 6.5, GAIN = 2.2, BRAKE = 1.8;     // a ride between two stations: top speed, and how fast it speeds up and slows down
const PARKED = { out: 13, up: 7.5 }, RIDE = { out: 19, up: 13 };   // the tour camera at a station, and on a ride for a visitor who wants little motion: how far outside the track, and how high
const WAIT = 9.5;       // how far behind the tunnel it waits for the train
const FLIGHT = 2.4;     // seconds that the camera flies to the pictures on the rope bridge
const AIM: Record<StationId, number> = { metering: -2.2, robotics: -3, blog: 0.4 };   // where the tour camera looks at a station, ahead of the locomotive: the middle of the station

export interface Assets { island: IslandFile; stations: StationModels }

/**
 * The train comes out of the tunnel at full speed; send it to its first station with `goTo`. A visitor who wants little motion (`calm`) finds it standing at `at`.
 * `label` gives the page element that names a station; the world keeps it over the station.
 */
export function createWorld(canvas: HTMLCanvasElement, assets: Assets, start: { time: Time; calm: boolean; at: StationId }, label: (id: StationId) => HTMLElement | null): World {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const small = smallScreen();      // a phone draws fewer pixels, a smaller shadow, and the shadow not in every frame
  let ratio = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;     // see tick
  renderer.shadowMap.needsUpdate = true;

  const scene = new Scene(), camera = new PerspectiveCamera(42, 1, 0.1, 800);
  const hemi = new HemisphereLight(), sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 1024 : 2048);
  const reach = RADIUS + 3;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: TOP + 4, bottom: BOTTOM, near: 10, far: 130 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  scene.add(hemi, sun);

  // The model brings the centre line of its track, in metres. The train is taken out of the model first: the scenery makes one mesh of what is left.
  const model = new Island(assets.island), track = new Track((model.node('train').userData.track as number[]).map(v => v * SCALE));
  const train = new Train(model, small), scenery = buildScenery(track, model, assets.stations, small, start.calm), smoke = new Smoke(small ? 130 : 240);
  const tunnelIn = scenery.tunnel.from, tunnelOut = scenery.tunnel.to, NOSE = train.nose;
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
  const stopTurning = () => {
    controls.autoRotate = false;
    if (view === 'tour') held = true;
  };
  controls.addEventListener('start', stopTurning);
  let busy = 0, odd = false;        // busy: until when something moves the camera or the train, on the clock of the page
  const moved = () => { busy = performance.now() + 500; };
  controls.addEventListener('change', moved);

  const place = (id: StationId) => scenery.stations.find(st => st.id === id)!.s;
  let goal: { s: number; arrived: () => void } | null = null, held = false, cover = 0, stop = start.at;   // held: the visitor turned the tour camera by hand
  let view: View = 'orbit', photo = 0, shot = 0, want = 0, speed = start.calm ? 0 : CRUISE, s = start.calm ? place(start.at) : tunnelOut - NOSE - 2, due = 0;
  const light = LIGHT[start.time].clone();
  let lightFrom = light, lightTo = LIGHT[start.time], turned = 1;     // turned: how far the light has gone from one time of the day to the next
  let tootAt = Infinity;         // when the driver blows the whistle, on the clock `time`
  let last = performance.now(), time = 0, frame = 0, width = 0, height = 0;
  const orbitFrom = camera.position.clone(), a = new Vector3(), b = new Vector3(), dir = new Vector3(), outward = new Vector3(), look = new Vector3();
  const eye = [0, 0, 0, 0, 0], move = [0, 0, 0, 0, 0];      // the place of the tour camera (see follow), and how fast it changes
  const middleOfIsland = controls.target.clone();
  // The flight to the pictures: from where the camera was and what it looked at, how wide it saw and how far its picture was moved up; fly goes from 0 to 1.
  const flyFrom = new Vector3(), flyLook = new Vector3(), via = new Vector3();
  let fly = 1, flown = 1, flyFov = 42, flyLift = 0;
  // At the pictures the visitor stands back and can come closer: 0 is far, 1 is close. The wheel and two fingers change `near`, and `zoom` follows it.
  let zoom = 0, near = 0;
  const wheel = (e: WheelEvent) => {
    if (view !== 'photos') return;
    e.preventDefault();       // the page does not scroll
    near = Math.min(1, Math.max(0, near - e.deltaY * (e.deltaMode ? 0.03 : 0.0012)));
  };
  const fingers = new Map<number, [number, number]>();
  let spread = 0;
  const apart = () => { const [p, q] = [...fingers.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  const finger = (e: PointerEvent) => {
    if (e.type === 'pointerup' || e.type === 'pointercancel') { fingers.delete(e.pointerId); return; }
    if (view !== 'photos' || (e.type === 'pointermove' && !fingers.has(e.pointerId))) return;
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size !== 2) return;
    if (e.type === 'pointermove') near = Math.min(1, Math.max(0, near + (apart() - spread) / 180));
    spread = apart();
  };
  canvas.addEventListener('wheel', wheel, { passive: false });
  for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) canvas.addEventListener(kind, finger);

  let lights = !small || lightTo.lamps > 0;        // whether the lamps are part of the scene; only a phone takes them out by day
  function applyLight() {
    if (small && !light.lamps && !lightTo.lamps) lights = false;
    hemi.color.copy(light.sky);
    hemi.groundColor.copy(light.ground);
    hemi.intensity = light.around;
    sun.color.copy(light.sun);
    sun.intensity = light.strength;
    sun.position.copy(light.from);
    train.setLamp(light.lamps, lights);
    scenery.setLight(light, lights);
    smoke.setLight(light.smokeLit, light.smokeShade, light.from);
  }
  applyLight();

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === width && h === height)) return;
    width = w; height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    lens();
  }

  function lens() {
    const wide = view === 'cab' ? 64 : 42, half = scenery.photos.half * 1.6;     // a picture with some room round it
    const photoFov = 2 * Math.atan(Math.max(half, half * FRAME / (width / height)) / STAND) * 180 / Math.PI;
    if (view === 'photos') camera.fov = flyFov + (photoFov - flyFov) * flown;
    else camera.fov = width < height ? Math.min(82, wide * (height / width) ** 0.75) : wide;   // a tall screen needs a wider view to show the whole island
    if (view === 'tour' && cover) camera.setViewOffset(width, height, 0, Math.min(cover, height * 0.6) / 2, width, height);
    else if (view === 'photos') camera.setViewOffset(width, height, 0, flyLift + (height * 0.08 - flyLift) * flown, width, height);     // the buttons are below the picture
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  /** Moves the train towards the goal: it speeds up, keeps its speed, and brakes in time to stop there. */
  function drive(dt: number) {
    if (!goal) return;
    const left = goal.s - s, limit = Math.max(0.12, Math.min(CRUISE, Math.sqrt(2 * BRAKE * Math.max(0, left))));
    speed = Math.min(limit, speed + GAIN * dt);
    if (left > speed * dt) { s += speed * dt; return; }
    const { arrived } = goal;
    s = goal.s; speed = 0; goal = null;
    arrived();
  }

  /**
   * The tour camera. At a station it stands back and shows the station. On a ride it follows the locomotive from behind and from the side of the island's edge;
   * while the train is in the tunnel it goes ahead and waits for it at the other end. `jump` puts it in its place at once.
   */
  function follow(dt: number, jump = false) {
    const nose = s + NOSE, left = goal ? goal.s - s : 0, tall = width < height;
    // The place it should have, along the track from the locomotive, away from the island and up; what it looks at, along the track and up; and how fast that place slides back along the train.
    let to = [AIM[stop] + 2.5, PARKED.out, PARKED.up, AIM[stop], 1.4], slide = 0, pull = 2;       // pull: how eagerly it goes there
    if (goal && start.calm) to = [2.5, RIDE.out, RIDE.up, 0, 1.4];
    else if (goal && left > 0.5 * speed * speed / BRAKE * 0.6 + 0.5) {
      const inside = track.along(tunnelIn - 4.5, nose), mouth = track.along(s, tunnelOut);
      if (inside > 0 && track.along(nose, tunnelOut) > 0) {
        const far = Math.min(1, Math.max(0, mouth + WAIT - eye[0]) / 10);         // on the way there it goes around the rock and over the trees
        to = [mouth + WAIT, 5 + 9 * far, 4.2 + 6.3 * far, Math.max(0, mouth), 1.6]; slide = -speed; pull = 1.5;
      }
      else pull = 1.3, to = tall ? [-8.5, 7, 5.5, 2.5, 1.2] : [-7, 8.5, 4.8, 2.5, 1.2];
    }
    for (let i = 0; i < 5; i++) {
      if (jump) { eye[i] = to[i]; move[i] = 0; continue; }
      const along = i === 0 || (i === 3 && to[3] > 0 && slide) ? slide : 0;
      move[i] += (pull * pull * (to[i] - eye[i]) + 2 * pull * (along - move[i])) * dt;      // a spring that does not swing past its goal
      eye[i] += move[i] * dt;
    }
    track.point(s + eye[0], eye[1], eye[2], camera.position);
    track.point(s + eye[3], 0, eye[4], look);
    controls.target.copy(look);     // a drag starts from here
    camera.lookAt(look);
  }

  /** Draws fewer pixels when a phone cannot keep up: looks at the mean time of 45 frames. */
  let frames = -30, spent = 0;
  function easeOff(ms: number) {
    if (ms > 250) { frames = -10; spent = 0; return; }      // the page was hidden, or something was being made
    if (++frames <= 0) return;
    spent += ms;
    if (frames < 45) return;
    if (spent / frames > 25 && ratio > 1) { ratio = Math.max(1, ratio - 0.25); renderer.setPixelRatio(ratio); frames = -10; } else frames = 0;
    spent = 0;
  }

  let waiting = false, drawn = 0;   // waiting: the shaders for the lamps are being made, the last picture stays
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    if (waiting) { last = now; return; }
    // An island where only the smoke and the animals move is drawn in every second frame: half the work, and nobody sees it.
    if (goal || speed !== 0 || want !== 0 || turned < 1 || fly < 1 || Math.abs(photo - shot) > 0.01 || Math.abs(near - zoom) > 0.002) busy = now + 3000;
    const still = now > busy;
    if (still && (odd = !odd)) return;
    if (small && !still) easeOff(now - last);
    // The shadows are not made again for every picture: a phone makes them for every third one, and for every second one of a still island.
    if (drawn++ % (small ? (still ? 2 : 3) : (still ? 1 : 2)) === 0) renderer.shadowMap.needsUpdate = true;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; time += dt;
    resize();

    if (goal) drive(dt);
    else {
      speed += (want - speed) * Math.min(1, dt * 1.4);
      if (Math.abs(speed) < 0.005 && want === 0) speed = 0;
      s += speed * dt;
    }
    island.position.y = 0.3 * Math.sin(time * 0.45);
    train.place(track, s);
    island.updateMatrixWorld(true);

    // A thin thread of smoke when the locomotive stands. When it drives, more of it, thicker, and in beats, as from its cylinders.
    const hidden = track.along(tunnelIn, s + CHIMNEY.z) > -0.3 && track.along(s + CHIMNEY.z, tunnelOut) > -0.4;
    track.tangent(s, dir);
    const k = Math.min(1, speed / 3), beat = 1 - k + 2 * k * Math.sin(s * 2.6) ** 2;
    due = hidden ? 0 : due + dt * (11 + 45 * k) * beat * (small ? 0.55 : 1);
    if (due >= 1) island.worldToLocal(train.locomotive.localToWorld(a.copy(CHIMNEY)));
    for (; due >= 1; due--) {
      const back = Math.random() * speed * dt, wide = 0.15 + 0.15 * k;      // the train moved during this frame, so the particles start along that stretch
      b.copy(a).addScaledVector(dir, -back);
      smoke.emit(b, dir.x * speed * 0.3 + (Math.random() - 0.5) * wide, 0.9 + k * (0.6 + Math.random() * 0.5), dir.z * speed * 0.3 + (Math.random() - 0.5) * wide,
        (0.34 + 0.28 * k + Math.random() * 0.2) * (small ? 1.15 : 1), 2.4 + Math.random() * 1.4, 0.5 + 0.14 * k);
    }
    smoke.update(dt);
    if (sound?.on && awake()) {
      train.locomotive.getWorldPosition(a);
      const near = Math.min(1, 16 / camera.position.distanceTo(a));
      sound.update({ speed, s, near: 0.15 + 0.85 * near, side: Math.max(-0.7, Math.min(0.7, a.project(camera).x * 0.6)), tunnel: hidden, night: lightTo.night === 1 });
    }
    // On the way the driver blows the whistle now and then.
    if (speed < 1.5) tootAt = Infinity;
    else if (tootAt === Infinity) tootAt = time + 0.2 + Math.random() * 3;
    else if (time > tootAt) {
      if (sound?.on && awake()) blow();
      tootAt = time + 3.5 + Math.random() * 11;
    }
    scenery.update(time, dt, { front: s + NOSE, length: train.length, speed });

    if (turned < 1) {
      turned = Math.min(1, turned + dt * 0.7);
      light.mix(lightFrom, lightTo, turned * turned * (3 - 2 * turned));
      applyLight();
    }

    if (view === 'orbit' || (view === 'tour' && held && !goal)) controls.update();
    else if (view === 'tour') follow(dt);
    else if (view === 'photos') {
      // The visitor walks along the bridge from one picture to the next.
      const f = scenery.photos.frames, last = f.length - 1;
      shot += (photo - shot) * (1 - Math.exp(-dt * 4));
      const i = Math.min(last - 1, Math.max(0, Math.floor(shot))), k = shot - i;
      zoom += (near - zoom) * (1 - Math.exp(-dt * 6));
      const back = FAR + (STAND - FAR) * zoom;
      a.lerpVectors(f[i].at, f[i + 1].at, k);
      island.localToWorld(b.lerpVectors(f[i].front, f[i + 1].front, k).normalize().multiplyScalar(back).add(a));
      island.localToWorld(a);
      if (fly < 1) {
        // It rises over the island on the side of the pictures, turns to them early, and comes down in front of the first one.
        fly = Math.min(1, fly + dt / FLIGHT);
        flown = fly * fly * fly * (fly * (fly * 6 - 15) + 10);
        const turn = Math.min(1, fly * 1.5), r = 1 - flown;
        via.subVectors(b, a).multiplyScalar(7 / back).add(a).setY(a.y + 3.5);
        camera.position.copy(flyFrom).multiplyScalar(r * r).addScaledVector(via, 2 * r * flown).addScaledVector(b, flown * flown);
        camera.lookAt(a.lerpVectors(flyLook, a, turn * turn * (3 - 2 * turn)));
        lens();
      }
      else { camera.position.copy(b); camera.lookAt(a); }
    }
    else if (view === 'chase') {
      train.locomotive.getWorldPosition(a);
      outward.set(dir.z, 0, -dir.x);
      b.copy(a).addScaledVector(dir, -7).addScaledVector(outward, 4.5).setY(a.y + 3.6);
      camera.position.lerp(b, 1 - Math.exp(-dt * 3.5));
      camera.lookAt(a.addScaledVector(dir, 1).setY(a.y + 0.8));
    }
    else {
      train.locomotive.localToWorld(camera.position.copy(DRIVER));   // the driver leans out of the cab
      camera.lookAt(train.locomotive.localToWorld(a.set(DRIVER.x, DRIVER.y - 0.35, 8)));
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
      el.hidden = view === 'photos' || a.z > 1 || Math.abs(a.x) > 1.2 || Math.abs(a.y) > 1.2;
      el.classList.toggle('far', far);
      const x = Math.min(width - 64, Math.max(64, (a.x + 1) / 2 * width));   // a name near the side of the screen stays whole
      el.style.transform = `translate(${x.toFixed(1)}px,${((1 - a.y) / 2 * height).toFixed(1)}px)`;
    }
  }
  function blow() {
    playWhistle();
    island.worldToLocal(train.locomotive.localToWorld(a.copy(WHISTLE)));
    for (let i = 0; i < 22; i++) {
      smoke.emit(a, (Math.random() - 0.5) * 0.7, 1 + Math.random() * 2, (Math.random() - 0.5) * 0.7, 0.22 + Math.random() * 0.16, 0.8 + Math.random() * 0.7, 0.75);
    }
  }
  let sound: Sound | null = null;
  const sleep = () => hush(document.hidden);
  document.addEventListener('visibilitychange', sleep);

  // The graphics driver makes the shaders in the background; the page stays alive meanwhile.
  let gone = false;
  const begin = () => { if (!gone) { last = performance.now(); frame = requestAnimationFrame(tick); scenery.photos.load(); } };
  resize();
  const ready = renderer.compileAsync(scene, camera).then(begin, begin);

  if (import.meta.env.DEV) Object.assign(window, { camera, controls, train, track, scenery, renderer });   // for looking around from the console
  return {
    ready,
    setSpeed(v) { want = v; goal = null; },
    goTo(id, arrived) {
      const L = track.length, left = ((place(id) - s) % L + L) % L;
      want = 0; held = false; stop = id;
      goal = { s: left > L - 0.05 ? s : s + left, arrived };
    },
    setCover(px) { cover = px; if (width) lens(); },
    setView(v) {
      if (v === view) return;
      if (view === 'orbit') orbitFrom.copy(camera.position);
      if (v === 'photos') {
        // The flight starts where the camera is, looking at what it looks at now. A visitor who wants little motion stands there at once.
        const first = island.localToWorld(a.copy(scenery.photos.frames[photo].at));
        flyFrom.copy(camera.position);
        flyLook.copy(flyFrom).addScaledVector(camera.getWorldDirection(b), flyFrom.distanceTo(first));
        flyFov = camera.fov;
        flyLift = view === 'tour' && cover ? Math.min(cover, height * 0.6) / 2 : 0;
        fly = flown = start.calm ? 1 : 0;
        zoom = near = 0;
      }
      view = v;
      controls.enabled = v === 'orbit' || v === 'tour';
      held = false;
      lens();
      if (v === 'orbit') { controls.target.copy(middleOfIsland); camera.position.copy(orbitFrom); controls.update(); }
      if (v === 'tour') { controls.autoRotate = false; follow(0, true); }
      if (v === 'photos') shot = photo;
    },
    setPhoto(i) { photo = Math.min(scenery.photos.frames.length - 1, Math.max(0, i)); },
    setTime(t) {
      if (lightTo === LIGHT[t]) return;
      lightFrom = light.clone(); lightTo = LIGHT[t]; turned = 0;
      if (!lightTo.lamps || lights) return;
      lights = waiting = true;
      applyLight();
      const go = () => { waiting = false; frames = -10; spent = 0; };
      renderer.compileAsync(scene, camera).then(go, go);
    },
    whistle: blow,
    setSound(on, heard) {
      if (on) sound ??= openSound();
      sound?.turn(on);
      if (on && sound) wake(heard); else if (on) heard();
    },
    dispose() {
      gone = true;
      sound?.turn(false);
      document.removeEventListener('visibilitychange', sleep);
      cancelAnimationFrame(frame);
      controls.removeEventListener('start', stopTurning);
      controls.removeEventListener('change', moved);
      canvas.removeEventListener('wheel', wheel);
      for (const kind of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const) canvas.removeEventListener(kind, finger);
      controls.dispose();
      scene.traverse(o => {
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      });
      renderer.dispose();
    }
  };
}
