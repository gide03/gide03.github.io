// The rope bridge from the garden to the foot of the big tree, with four picture frames along its far side. The bridge is part of the island model;
// this puts the photos (public/photos/) into its frames and lights its lamps. The view "Photos" walks past them.
import { CanvasTexture, Mesh, MeshBasicMaterial, PointLight, SRGBColorSpace, TextureLoader, Vector3, type Group, type Texture } from 'three';
import type { Island } from './island';

export const STAND = 0.62, FAR = 2.2;                                  // how far in front of a picture the visitor stands: close, and at first
const PHOTOS = ['photos/wedding-1.webp', 'photos/wedding-2.webp', 'photos/wedding-3.webp'];
export const FRAMES = 4, FRAME = 10 / 13;                               // how many pictures, and their width over their height

export interface PhotoBridge {
  /** For each frame: the middle of the picture and the direction to the visitor, in the frame of the island; and half the height of the picture. */
  frames: { front: Vector3; at: Vector3 }[];
  half: number;
  setLight(lamps: number, lights: boolean): void;
  /** Fetches the photos. Call it when the island is drawn: they are not needed for the first picture. */
  load(): void;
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

/** Takes the four pictures (`photo_1` to `photo_4`) out of the island and puts them into `group`, which has the frame of the island. `few`: no lamps, for a phone. */
export function addRopeBridge(group: Group, island: Island, few: boolean): PhotoBridge {
  const lamps = (few ? [] : ['light_bridge_1', 'light_bridge_2']).map(name => {
    const l = new PointLight(0xffc27a, 0, 7, 1.6);
    island.at(name, l.position);
    group.add(l);
    return l;
  });
  const prints: MeshBasicMaterial[] = [], frames: PhotoBridge['frames'] = [], waiting: (() => void)[] = [];
  let half = 0;
  for (let n = 1; n <= FRAMES; n++) {
    const o = island.take(`photo_${n}`);
    if (!(o instanceof Mesh)) throw new Error(`photo_${n} is not a mesh`);
    group.add(o);
    o.castShadow = o.receiveShadow = false;
    // A picture is shown as it is: no light of the scene falls on it, only the night dims it.
    const print = new MeshBasicMaterial({ color: 0xe9e2d4, toneMapped: false });
    const show = (t: Texture) => { t.flipY = false; t.colorSpace = SRGBColorSpace; t.anisotropy = 8; print.map = t; print.needsUpdate = true; };
    if (PHOTOS[n - 1]) waiting.push(() => new TextureLoader().load(PHOTOS[n - 1], show)); else show(dateCard());
    o.material = print;
    prints.push(print);
    o.geometry.computeBoundingBox();
    o.updateMatrix();
    const box = o.geometry.boundingBox!, at = box.getCenter(new Vector3()).applyMatrix4(o.matrix), front = box.getCenter(new Vector3()).setZ(box.max.z + 1).applyMatrix4(o.matrix).sub(at).normalize();
    half = (box.max.y - box.min.y) / 2;
    frames.push({ front, at });
  }

  return {
    frames, half,
    setLight(k, lights) {
      for (const l of lamps) { l.intensity = 3.5 * k; l.visible = lights; }
      for (const p of prints) p.color.setScalar(0.92 - 0.3 * k);
    },
    load() { for (const fetch of waiting.splice(0)) fetch(); }
  };
}
