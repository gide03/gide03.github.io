// The rope bridge from the garden to the foot of the big tree (public/models/rope-bridge.glb), with four picture frames along its far side.
// The model is small and lies along its own x axis, the tree end at -x; here it is put where the old bridge stood.
// tools/cut-tree.py takes the old one out of the island model.
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, SRGBColorSpace, TextureLoader, Vector3, type Texture } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { track } from './progress';

const START = new Vector3(2.7, 0, 1.8), TURN = -21.8 * Math.PI / 180;   // where it meets the trunk; its x axis points away from the tree
const SCALE = 105, ALONG = 2.8, UP = 0;                                 // the size of the model, and where its middle is along the bridge
export const STAND = 0.62;                                                     // how far in front of a picture the visitor stands
const PHOTOS = ['photos/wedding-1.webp', 'photos/wedding-2.webp', 'photos/wedding-3.webp'];
export const FRAMES = 4, FRAME = 10 / 13;                               // how many pictures, and their width over their height

export interface PhotoBridge {
  /** For each frame: where the visitor stands and the middle of the picture, in the frame of the island; and half the height of the picture. */
  frames: { eye: Vector3; at: Vector3 }[];
  half: number;
  setLight(lamps: number, lights: boolean): void;
}

export async function loadRopeBridge(): Promise<Group> {
  const { scene } = await track('rope-bridge', 180, arrived => new GLTFLoader().loadAsync('models/rope-bridge.glb', arrived));
  return scene;
}

/** The last frame has no photo: it shows the date. */
function dateCard(): Texture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 400; c.height = 520;
  g.fillStyle = '#f6efe2'; g.fillRect(0, 0, 400, 520);
  g.strokeStyle = '#b89a6a'; g.lineWidth = 3; g.strokeRect(22, 22, 356, 476);
  g.fillStyle = '#b0503f'; g.textAlign = 'center';
  g.font = '64px Georgia, serif'; g.fillText('\u2665', 200, 190);
  g.fillStyle = '#4a3a2c';
  g.font = '50px Georgia, serif'; g.fillText('20 \u00b7 12 \u00b7 2025', 200, 300);
  return new CanvasTexture(c);
}

export function addRopeBridge(group: Group, model: Group): PhotoBridge {
  const bridge = new Group();
  bridge.name = 'rope-bridge';
  bridge.position.copy(START);
  bridge.rotation.y = TURN;
  model.position.set(ALONG, UP, 0);
  model.scale.setScalar(SCALE);
  bridge.add(model);
  group.add(bridge);
  bridge.updateMatrixWorld(true);

  const glow: MeshStandardMaterial[] = [], lamps: PointLight[] = [], prints: MeshBasicMaterial[] = [];
  const frames: PhotoBridge['frames'] = [];
  let half = 0;
  const loader = new TextureLoader();
  model.traverse(o => {
    if (o.name.startsWith('light_')) {
      const l = new PointLight(0xffc27a, 0, 7, 1.6);
      o.getWorldPosition(l.position);
      group.worldToLocal(l.position);
      lamps.push(l);
    }
    if (!(o instanceof Mesh)) return;
    const n = Number(/^photo_(\d)/.exec(o.name)?.[1] ?? 0);
    if (!n) {
      o.castShadow = o.receiveShadow = true;
      for (const m of [o.material].flat()) if (m instanceof MeshStandardMaterial && m.name === 'lamp_glow' && !glow.includes(m)) glow.push(m);
      return;
    }
    // A picture is shown as it is: no light of the scene falls on it, only the night dims it.
    const print = new MeshBasicMaterial({ color: 0xe9e2d4, toneMapped: false });
    const show = (t: Texture) => { t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = 8; print.map = t; print.needsUpdate = true; };
    if (PHOTOS[n - 1]) loader.load(PHOTOS[n - 1], show); else show(dateCard());
    o.material = print;
    prints.push(print);
    o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox!, at = o.localToWorld(box.getCenter(new Vector3())), front = o.localToWorld(box.getCenter(new Vector3()).setZ(box.max.z + 1)).sub(at).normalize();
    half = (box.max.y - box.min.y) * SCALE / 2;
    frames[n - 1] = { eye: group.worldToLocal(at.clone().addScaledVector(front, STAND)), at: group.worldToLocal(at) };
  });
  for (const l of lamps) group.add(l);

  return {
    frames, half,
    setLight(k, lights) {
      for (const m of glow) m.emissiveIntensity = 0.15 + 2.6 * k;
      for (const l of lamps) { l.intensity = 3.5 * k; l.visible = lights; }
      for (const p of prints) p.color.setScalar(0.92 - 0.3 * k);
    }
  };
}
