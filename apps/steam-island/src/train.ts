// The train: four models that share one material, placed along the track, and the smoke of the locomotive.
import {
  Box3, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, SpotLight, SRGBColorSpace, TextureLoader, Vector2, Vector3,
  type Texture
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { smallScreen } from './island';
import { RAIL_TOP, type Track } from './track';

// Name and length of each vehicle, front to back. The models face +z, are centred, and stand on y = 0 (tools/split-train.py).
const VEHICLES: [string, number][] = [['locomotive', 5.44], ['tender', 2.6], ['coach', 4.7], ['boxcar', 3.6]];
const GAP = 0.04;
export const TRAIN_LENGTH = VEHICLES.reduce((sum, [, length]) => sum + length + GAP, -GAP);
export const NOSE = VEHICLES[0][1] / 2;   // from the middle of the locomotive, which is where the train is, to its front
const CRANK = 0.13;       // how far the rods sit from the middle of the driving wheels
export const CHIMNEY = new Vector3(0, 2.72, 1.25);   // top of the chimney, in the frame of the locomotive
export const WHISTLE = new Vector3(0, 2.45, -0.2);

export interface TrainAssets { models: Group[]; colour: Texture; normal: Texture }

export async function loadTrain(): Promise<TrainAssets> {
  const gltf = new GLTFLoader(), pictures = new TextureLoader();
  const [colour, normal, ...files] = await Promise.all([
    pictures.loadAsync(smallScreen() ? 'models/train-color-2k.webp' : 'models/train-color.webp'), pictures.loadAsync('models/train-normal.webp'),
    ...VEHICLES.map(([name]) => gltf.loadAsync(`models/${name}.glb`))
  ]);
  for (const t of [colour, normal]) { t.flipY = false; t.anisotropy = 16; }   // glTF texture coordinates start at the top
  colour.colorSpace = SRGBColorSpace;
  return { models: files.map(f => f.scene), colour, normal };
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
    // The models have no tangents, so the green channel of the normal map is turned, as GLTFLoader does.
    const material = new MeshStandardMaterial({ map: assets.colour, normalMap: assets.normal, normalScale: new Vector2(1, -1), roughness: 0.72, metalness: 0.15 });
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

const PUFFS = 72;

export class Smoke {
  readonly mesh: InstancedMesh;
  private readonly p = new Float32Array(PUFFS * 3);
  private readonly v = new Float32Array(PUFFS * 3);
  private readonly age = new Float32Array(PUFFS).fill(1e9);
  private readonly life = new Float32Array(PUFFS).fill(1);
  private readonly size = new Float32Array(PUFFS);
  private readonly dummy = new Object3D();
  private next = 0;

  constructor() {
    this.mesh = new InstancedMesh(new IcosahedronGeometry(1, 1), new MeshStandardMaterial({ color: 0xf3f3f3, roughness: 1, flatShading: true, transparent: true, opacity: 0.9 }), PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.update(0);
  }

  emit(at: Vector3, vx: number, vy: number, vz: number, size: number, life: number) {
    const i = this.next;
    this.next = (i + 1) % PUFFS;
    at.toArray(this.p, i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.age[i] = 0; this.life[i] = life; this.size[i] = size;
  }

  update(dt: number) {
    const { p, v, dummy } = this, slow = Math.exp(-dt * 0.9);
    for (let i = 0; i < PUFFS; i++) {
      const t = (this.age[i] += dt) / this.life[i], o = i * 3;
      if (t >= 1) dummy.scale.setScalar(0);
      else {
        v[o] = v[o] * slow + 0.25 * dt; v[o + 1] = v[o + 1] * slow + 0.5 * dt; v[o + 2] *= slow;   // slows down, rises, drifts with the wind
        p[o] += v[o] * dt; p[o + 1] += v[o + 1] * dt; p[o + 2] += v[o + 2] * dt;
        const grow = Math.min(1, t / 0.45), fade = t < 0.6 ? 1 : 1 - ((t - 0.6) / 0.4) ** 2;
        dummy.scale.setScalar(this.size[i] * (0.3 + 0.7 * grow * (2 - grow)) * fade);
      }
      dummy.position.fromArray(p, o);
      dummy.rotation.set(i, this.age[i] * 0.4, i * 2);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
