// The train: four models that share one material, placed along the track.
import {
  Box3, Group, Mesh, MeshStandardMaterial, Object3D, SpotLight, SRGBColorSpace, TextureLoader, Vector3,
  type Texture
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { smallScreen } from './island';
import { track } from './progress';
import { RAIL_TOP, type Track } from './track';

// Name and length of each vehicle, front to back. The models face +z, are centred, and stand on y = 0 (tools/split-train.py).
const VEHICLES: [string, number][] = [['locomotive', 5.44], ['tender', 2.6], ['coach', 4.7], ['boxcar', 3.6]];
const GAP = 0.04;
export const TRAIN_LENGTH = VEHICLES.reduce((sum, [, length]) => sum + length + GAP, -GAP);
export const NOSE = VEHICLES[0][1] / 2;   // from the middle of the locomotive, which is where the train is, to its front
const CRANK = 0.13;       // how far the rods sit from the middle of the driving wheels
export const CHIMNEY = new Vector3(0, 2.72, 1.25);   // top of the chimney, in the frame of the locomotive
export const WHISTLE = new Vector3(0, 2.45, -0.2);

export interface TrainAssets { models: Group[]; colour: Texture }

export async function loadTrain(): Promise<TrainAssets> {
  const gltf = new GLTFLoader(), pictures = new TextureLoader();
  const [colour, ...files] = await Promise.all([
    smallScreen() ? track('train-color', 370, () => pictures.loadAsync('models/train-color-2k.webp')) : track('train-color', 920, () => pictures.loadAsync('models/train-color.webp')),
    ...VEHICLES.map(([name]) => track(name, 90, arrived => gltf.loadAsync(`models/${name}.glb`, arrived)))
  ]);
  colour.flipY = false;   // glTF texture coordinates start at the top
  colour.anisotropy = smallScreen() ? 4 : 16;
  colour.colorSpace = SRGBColorSpace;
  return { models: files.map(f => f.scene), colour };
}

export class Train {
  readonly group = new Group();
  readonly locomotive: Group;
  readonly headlight = new SpotLight(0xffe2a8, 0, 26, 0.55, 0.7, 1.4);
  private readonly cars: { model: Group; behind: number; bogie: number }[] = [];
  // The models name their wheels wheel_N and the rods between the driving wheels rod_N.
  private readonly wheels: { part: Object3D; radius: number }[] = [];
  private readonly rods: { part: Object3D; y: number; z: number; lead: number }[] = [];
  private readonly front = new Vector3();
  private readonly rear = new Vector3();

  constructor(assets: TrainAssets) {
    const material = new MeshStandardMaterial({ map: assets.colour, roughness: 0.6, metalness: 0.1 });
    material.color.setScalar(1.15);
    let behind = 0;
    VEHICLES.forEach(([, length], i) => {
      const model = assets.models[i];
      model.traverse(o => {
        if (!(o instanceof Mesh)) return;
        o.material = material;
        o.castShadow = o.receiveShadow = true;
        if (o.name.startsWith('wheel')) {
          const box = new Box3().setFromBufferAttribute(o.geometry.getAttribute('position'));
          this.wheels.push({ part: o, radius: (box.max.y - box.min.y) / 2 });
        }
        // The cranks of the two sides are a quarter turn apart, as on a real locomotive.
        if (o.name.startsWith('rod')) this.rods.push({ part: o, y: o.position.y, z: o.position.z, lead: o.position.x > 0 ? Math.PI / 2 : 0 });
      });
      if (i) behind += length / 2 + GAP;
      this.cars.push({ model, behind, bogie: length * 0.3 });
      behind += length / 2;
      this.group.add(model);
    });
    this.locomotive = this.cars[0].model;
    this.headlight.position.set(0, 1.75, 2.3);
    this.headlight.target.position.set(0, 0.4, 14);
    this.locomotive.add(this.headlight, this.headlight.target);
  }

  /** Puts the middle of the locomotive at distance s along the track. Each vehicle rests on two points, like bogies. */
  place(track: Track, s: number) {
    for (const c of this.cars) {
      track.point(s - c.behind + c.bogie, 0, RAIL_TOP, this.front);
      track.point(s - c.behind - c.bogie, 0, RAIL_TOP, this.rear);
      c.model.position.addVectors(this.front, this.rear).multiplyScalar(0.5);
      c.model.rotation.y = Math.atan2(this.front.x - this.rear.x, this.front.z - this.rear.z);   // the track is level
    }
    // The wheels roll without slipping: a wheel of radius r turns s / r. A rod stays level and goes round with the crank pins.
    for (const w of this.wheels) w.part.rotation.x = s / w.radius;
    const driver = this.wheels.reduce((r, w) => Math.max(r, w.radius), 0);
    for (const r of this.rods) {
      const turn = s / driver + r.lead;
      r.part.position.y = r.y + CRANK * Math.cos(turn);
      r.part.position.z = r.z + CRANK * Math.sin(turn);
    }
  }
}
