// The 3D view: handle, two motors, arms and camera from simple shapes, and what the camera sees.
import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshLambertMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, WebGLRenderer, type BufferGeometry
} from 'three';

export interface Pose { handleRoll: number; handlePitch: number; jointRoll: number; jointPitch: number }
export interface GimbalScene {
  render(pose: Pose): void;
  resize(): void;
  setTheme(dark: boolean): void;
  dispose(): void;
}

const GIMBAL_LAYER = 1;     // the camera in the gimbal does not film the gimbal

export function createScene(canvas: HTMLCanvasElement, inset: HTMLElement): GimbalScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.autoClear = false;

  const scene = new Scene();
  const sky = new Color();
  const hemi = new HemisphereLight(0xffffff, 0x556655, 1.5);
  const sun = new DirectionalLight(0xffffff, 1.6);
  sun.position.set(3, 6, 4);
  scene.add(hemi, sun);

  const made: { geometry: BufferGeometry; material: MeshLambertMaterial }[] = [];
  const mesh = (geometry: BufferGeometry, colour: number, parent: Group | Scene, x = 0, y = 0, z = 0, layer = 0) => {
    const material = new MeshLambertMaterial({ color: colour });
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    m.layers.set(layer);
    parent.add(m);
    made.push({ geometry, material });
    return m;
  };

  // The world in front of the camera: ground, a road and a few things with straight edges,
  // so that a tilted picture is easy to see.
  const ground = mesh(new PlaneGeometry(600, 600), 0x9fb59a, scene, 0, -1.6, 0);
  ground.rotation.x = -Math.PI / 2;
  const road = mesh(new PlaneGeometry(3, 300), 0x5d6770, scene, 0, -1.59, -150);
  road.rotation.x = -Math.PI / 2;
  for (let i = 0; i < 8; i++) {
    const dash = mesh(new PlaneGeometry(0.18, 2), 0xf2f2ea, scene, 0, -1.58, -6 - i * 6);
    dash.rotation.x = -Math.PI / 2;
  }
  const houses: [number, number, number, number, number][] = [   // x, z, width, height, colour
    [-7, -18, 5, 5, 0xd9a05b], [6.5, -22, 6, 8, 0x8fa3c4], [-10, -34, 7, 11, 0xc47b6b], [11, -40, 6, 6, 0xdcd3b8], [-4.5, -52, 5, 14, 0x9aa9b5], [4, -60, 8, 9, 0xb98f6a]
  ];
  for (const [x, z, w, h, c] of houses) mesh(new BoxGeometry(w, h, w), c, scene, x, -1.6 + h / 2, z);
  for (const [x, z] of [[-3.2, -9], [3.4, -12], [-3.4, -24], [3.6, -30], [-3.6, -42]]) {
    mesh(new CylinderGeometry(0.12, 0.16, 1.6, 6), 0x6b4f3a, scene, x, -0.8, z);
    mesh(new ConeGeometry(1.1, 2.8, 7), 0x3f7d4e, scene, x, 1.2, z);
  }
  for (const z of [-7, -19, -31]) {       // lamp posts: thin and vertical
    mesh(new CylinderGeometry(0.06, 0.06, 5, 6), 0x39434d, scene, 2.1, 0.9, z);
    mesh(new BoxGeometry(0.9, 0.08, 0.2), 0x39434d, scene, 1.7, 3.4, z);
  }

  // The gimbal. Frame: x right, y up, z towards the viewer; the camera films towards -z.
  // Chain: handle -> roll motor (axis z) -> arm -> pitch motor (axis x) -> camera.
  const G = GIMBAL_LAYER;
  const DARK = 0x2b333b, MID = 0x56626d, MOTOR = 0x1b569f, BODY = 0xe8e4da;
  const handle = new Group();
  handle.position.set(0, -1.15, 0);      // turns about the hand, at the bottom of the grip
  scene.add(handle);
  mesh(new CylinderGeometry(0.15, 0.17, 1.15, 16), DARK, handle, 0, 0.6, 0, G);
  mesh(new CylinderGeometry(0.17, 0.17, 0.1, 16), MID, handle, 0, 1.2, 0, G);
  mesh(new BoxGeometry(0.09, 0.2, 0.03), 0xff8f3d, handle, 0, 0.95, 0.155, G);   // button: shows the front of the grip
  mesh(new BoxGeometry(0.16, 0.1, 0.75), MID, handle, 0, 1.3, 0.3, G);           // arm from the grip back to the roll motor
  mesh(new BoxGeometry(0.16, 0.6, 0.1), MID, handle, 0, 1.55, 0.67, G);
  const rollStator = mesh(new CylinderGeometry(0.2, 0.2, 0.14, 20), MOTOR, handle, 0, 1.85, 0.67, G);
  rollStator.rotation.x = Math.PI / 2;

  const rollArm = new Group();
  rollArm.position.set(0, 1.85, 0.55);
  handle.add(rollArm);
  const rollRotor = mesh(new CylinderGeometry(0.17, 0.17, 0.1, 20), DARK, rollArm, 0, 0, 0, G);
  rollRotor.rotation.x = Math.PI / 2;
  mesh(new BoxGeometry(0.72, 0.1, 0.08), MID, rollArm, 0.3, 0, -0.02, G);
  mesh(new BoxGeometry(0.08, 0.1, 0.6), MID, rollArm, 0.64, 0, -0.3, G);
  const pitchStator = mesh(new CylinderGeometry(0.16, 0.16, 0.14, 20), MOTOR, rollArm, 0.64, 0, -0.55, G);
  pitchStator.rotation.z = Math.PI / 2;

  const cameraBody = new Group();
  cameraBody.position.set(0, 0, -0.55);
  rollArm.add(cameraBody);
  mesh(new BoxGeometry(0.1, 0.12, 0.12), DARK, cameraBody, 0.52, 0, 0, G);
  mesh(new BoxGeometry(0.9, 0.52, 0.34), BODY, cameraBody, 0, 0, 0, G);
  mesh(new BoxGeometry(0.3, 0.1, 0.24), DARK, cameraBody, -0.1, 0.31, 0, G);     // viewfinder hump: shows which way is up
  const lens = mesh(new CylinderGeometry(0.19, 0.21, 0.3, 20), DARK, cameraBody, 0.08, -0.01, -0.3, G);
  lens.rotation.x = Math.PI / 2;
  mesh(new BoxGeometry(0.5, 0.3, 0.01), 0x10161c, cameraBody, -0.05, 0, 0.176, G); // screen on the back

  const view = new PerspectiveCamera(34, 1, 0.1, 800);
  view.layers.enable(GIMBAL_LAYER);
  const lensView = new PerspectiveCamera(58, 4 / 3, 0.3, 800);
  lensView.position.set(0.08, 0, -0.46);
  cameraBody.add(lensView);

  let width = 0, height = 0;
  let box = { x: 0, y: 0, w: 0, h: 0 };

  function resize() {
    const r = canvas.getBoundingClientRect();
    width = Math.max(1, Math.round(r.width));
    height = Math.max(1, Math.round(r.height));
    renderer.setSize(width, height, false);
    const i = inset.getBoundingClientRect();
    box = { x: i.left - r.left, y: r.bottom - i.bottom, w: i.width, h: i.height };
    // Keep the whole gimbal in the picture. On a narrow screen the camera view covers the right
    // part, so the gimbal moves to the left and the viewpoint moves back until it fits.
    const beside = box.w > 0.3 * width;
    const free = beside ? width - box.w : width;
    const tan = 2 * Math.tan(view.fov * Math.PI / 360);
    const d = Math.max(3.0 / (tan * 0.92), 1.9 * height / (tan * free));
    view.aspect = width / height;
    view.position.set(-0.42 * d, 0.05 + 0.24 * d, 0.875 * d);
    view.lookAt(0, 0.05, 0);
    if (beside) view.setViewOffset(width, height, box.w / 2, -0.03 * height, width, height);
    else view.clearViewOffset();
    view.updateProjectionMatrix();
    lensView.aspect = box.w / Math.max(1, box.h);
    lensView.updateProjectionMatrix();
  }

  return {
    render(pose) {
      handle.rotation.set(pose.handlePitch, 0, pose.handleRoll);
      rollArm.rotation.z = pose.jointRoll;
      cameraBody.rotation.x = pose.jointPitch;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.setClearColor(sky);
      renderer.clear();
      renderer.render(scene, view);
      if (box.w > 4) {
        renderer.setScissorTest(true);
        renderer.setScissor(box.x, box.y, box.w, box.h);
        renderer.setViewport(box.x, box.y, box.w, box.h);
        renderer.clear();
        renderer.render(scene, lensView);
      }
    },
    resize,
    setTheme(dark) {
      sky.set(dark ? 0x1a2a3a : 0xc9dcec);
      ground.material.color.set(dark ? 0x2c3a33 : 0x9fb59a);
      hemi.intensity = dark ? 1.0 : 1.5;
      sun.intensity = dark ? 1.1 : 1.6;
    },
    dispose() {
      for (const m of made) { m.geometry.dispose(); m.material.dispose(); }
      renderer.dispose();
    }
  };
}
