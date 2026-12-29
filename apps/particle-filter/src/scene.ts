// The 3D view: field, posts, the true robot, the two guesses and the particles, plus the picture of the robot's camera.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Float32BufferAttribute, Group, HemisphereLight, InstancedMesh, Line,
  LineBasicMaterial, Material, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer, WebGLRenderTarget
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { ParticleFilter, Pose, Sighting } from './filter';
import { FIELD, POST_HEIGHT, POSTS } from './sim';
import { HEIGHT, VIEW_ANGLE, WIDTH } from './vision';

const HIDDEN = 1;            // layer of what the robot's camera must not see: the robots, particles and lines
export const MAX_PARTICLES = 2000;
export const TINT = { filter: 0x3d8bff, odometry: 0xff8f3d };

export interface FieldScene {
  render(truth: Pose, best: Pose | null, odometry: Pose, filter: ParticleFilter, seen: Sighting[]): void;
  /** What the robot sees: RGBA, rows from top to bottom. */
  look(truth: Pose): Uint8ClampedArray<ArrayBuffer>;
  resize(): void;
  setTheme(dark: boolean): void;
  dispose(): void;
}

function lines(): CanvasTexture {
  const S = 128, c = document.createElement('canvas');
  c.width = FIELD.w * S; c.height = FIELD.h * S;
  const g = c.getContext('2d')!;
  for (let i = 0; i < FIELD.w; i++) { g.fillStyle = i % 2 ? '#3f8a4f' : '#46945a'; g.fillRect(i * S, 0, S, c.height); }
  g.strokeStyle = '#eef3ee'; g.lineWidth = 7;
  g.strokeRect(0.3 * S, 0.3 * S, 8.4 * S, 5.4 * S);
  g.beginPath(); g.moveTo(4.5 * S, 0.3 * S); g.lineTo(4.5 * S, 5.7 * S); g.stroke();
  g.beginPath(); g.arc(4.5 * S, 3 * S, 0.9 * S, 0, 7); g.stroke();
  g.strokeRect(0.3 * S, 1.6 * S, 1.1 * S, 2.8 * S); g.strokeRect(7.6 * S, 1.6 * S, 1.1 * S, 2.8 * S);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function createScene(canvas: HTMLCanvasElement): FieldScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene(), trash: { dispose(): void }[] = [];
  const sky = new Color();
  scene.background = sky;
  const hemi = new HemisphereLight(0xffffff, 0x667766, 2), sun = new DirectionalLight(0xffffff, 1.8);
  sun.position.set(-3, 8, 5);
  scene.add(hemi, sun);

  const mesh = (geometry: BufferGeometry, material: Material, parent: Group | Scene, x = 0, y = 0, z = 0, layer = 0) => {
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    m.layers.set(layer);
    parent.add(m);
    trash.push(geometry, material);
    return m;
  };

  const grass = lines();
  trash.push(grass);
  const apron = new MeshLambertMaterial({ color: 0x2f6b40 });
  mesh(new BoxGeometry(FIELD.w + 1.2, 0.2, FIELD.h + 1.2), apron, scene, 0, -0.112, 0);
  mesh(new PlaneGeometry(FIELD.w, FIELD.h), new MeshLambertMaterial({ map: grass }), scene).rotation.x = -Math.PI / 2;
  // The posts give their own light, so their colour is the same from every side. That is what makes a simple colour filter work here.
  for (const p of POSTS) mesh(new CylinderGeometry(0.11, 0.11, POST_HEIGHT, 20), new MeshBasicMaterial({ color: p.colour }), scene, p.x, POST_HEIGHT / 2, -p.y);

  // A robot looks along its own +x.
  function robot(material: (colour: number) => Material, body: number) {
    const g = new Group();
    mesh(new CylinderGeometry(0.2, 0.22, 0.16, 28), material(body), g, 0, 0.15, 0, HIDDEN);
    mesh(new CylinderGeometry(0.13, 0.17, 0.09, 28), material(0x2b333b), g, 0, 0.27, 0, HIDDEN);
    for (const z of [-0.2, 0.2]) mesh(new CylinderGeometry(0.09, 0.09, 0.05, 20), material(0x20262c), g, 0, 0.09, z, HIDDEN).rotation.x = Math.PI / 2;
    mesh(new BoxGeometry(0.06, 0.12, 0.08), material(0x2b333b), g, 0.06, 0.36, 0, HIDDEN);
    mesh(new BoxGeometry(0.09, 0.08, 0.13), material(body), g, 0.08, 0.43, 0, HIDDEN);
    mesh(new CylinderGeometry(0.03, 0.03, 0.04, 14), material(0x10161c), g, 0.14, 0.43, 0, HIDDEN).rotation.z = Math.PI / 2;
    scene.add(g);
    return g;
  }
  const ghost = (tint: number) => robot(() => new MeshLambertMaterial({ color: tint, transparent: true, opacity: 0.45, depthWrite: false }), tint);
  const real = robot(c => new MeshLambertMaterial({ color: c }), 0xf4f1ea);
  const guess = ghost(TINT.filter), encoders = ghost(TINT.odometry);

  const arrow = new BufferGeometry();
  arrow.setAttribute('position', new Float32BufferAttribute([0.14, 0, 0, -0.07, 0, -0.06, -0.07, 0, 0.06], 3));
  const cloudMaterial = new MeshBasicMaterial({ color: 0xd6e8ff, side: 2 });
  const cloud = new InstancedMesh(arrow, cloudMaterial, MAX_PARTICLES);
  cloud.frustumCulled = false;
  cloud.layers.set(HIDDEN);
  scene.add(cloud);
  trash.push(arrow, cloudMaterial, cloud);

  const beams = POSTS.map(p => {
    const geometry = new BufferGeometry(), material = new LineBasicMaterial({ color: p.colour });
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(6), 3));
    const l = new Line(geometry, material);
    l.frustumCulled = false; l.visible = false;
    l.layers.set(HIDDEN);
    scene.add(l);
    trash.push(geometry, material);
    return l;
  });

  const view = new PerspectiveCamera(36, 1, 0.1, 100);
  view.layers.enable(HIDDEN);
  const orbit = new OrbitControls(view, canvas);
  orbit.enableZoom = orbit.enablePan = false;       // the wheel belongs to the page
  orbit.minPolarAngle = 0.05; orbit.maxPolarAngle = 1.35;
  canvas.style.touchAction = 'pan-y';               // so does a vertical swipe
  view.position.set(0, 9, 9);

  const eye = new PerspectiveCamera(VIEW_ANGLE, WIDTH / HEIGHT, 0.05, 40);
  const target = new WebGLRenderTarget(WIDTH, HEIGHT);
  trash.push(target, orbit);
  const raw = new Uint8Array(WIDTH * HEIGHT * 4), picture = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  const bright = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * (i / 255) ** (1 / 2.2)));   // a render target holds linear light

  const place = (g: Group, p: Pose, y = 0) => { g.position.set(p.x, y, -p.y); g.rotation.y = p.a; };
  const matrix = new Matrix4();

  return {
    render(truth, best, odometry, filter, seen) {
      place(real, truth);
      place(encoders, odometry, 0.002);
      guess.visible = !!best;
      if (best) place(guess, best, 0.004);
      const heavy = Math.max(...filter.w) || 1;
      for (let i = 0; i < filter.n; i++) {
        const c = Math.cos(filter.a[i]), s = Math.sin(filter.a[i]), k = 0.6 + 0.6 * filter.w[i] / heavy;    // a heavier particle is larger
        matrix.set(c * k, 0, s * k, filter.x[i], 0, 1, 0, 0.02, -s * k, 0, c * k, -filter.y[i], 0, 0, 0, 1);
        cloud.setMatrixAt(i, matrix);
      }
      cloud.count = filter.n;
      cloud.instanceMatrix.needsUpdate = true;
      beams.forEach((l, id) => {
        const s = seen.find(o => o.id === id);
        l.visible = !!s;
        if (!s) return;
        const to = truth.a + s.bearing, at = l.geometry.getAttribute('position');
        at.setXYZ(0, truth.x, 0.43, -truth.y);
        at.setXYZ(1, truth.x + s.range * Math.cos(to), 0.43, -truth.y - s.range * Math.sin(to));
        at.needsUpdate = true;
      });
      renderer.render(scene, view);
    },
    look(truth) {
      eye.position.set(truth.x, 0.43, -truth.y);
      eye.rotation.set(0, truth.a - Math.PI / 2, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.readRenderTargetPixels(target, 0, 0, WIDTH, HEIGHT, raw);
      renderer.setRenderTarget(null);
      const row = WIDTH * 4;
      for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < row; x += 4) {
        const from = (HEIGHT - 1 - y) * row + x, to = y * row + x;
        picture[to] = bright[raw[from]]; picture[to + 1] = bright[raw[from + 1]]; picture[to + 2] = bright[raw[from + 2]]; picture[to + 3] = 255;
      }
      return picture;
    },
    resize() {
      const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
      renderer.setSize(w, h, false);
      view.aspect = w / h;
      // Far enough to keep the whole field in the picture, at the angle the visitor chose.
      const tan = Math.tan(view.fov * Math.PI / 360);
      view.position.setLength(Math.max(5.9 / (tan * view.aspect) + 1.5, 3.6 / tan));
      view.updateProjectionMatrix();
      orbit.update();
    },
    setTheme(dark) {
      sky.set(dark ? 0x18232c : 0xdfe8ee);
      hemi.intensity = dark ? 1.3 : 2;
      sun.intensity = dark ? 1.2 : 1.8;
    },
    dispose() {
      for (const t of trash) t.dispose();
      renderer.dispose();
    }
  };
}
