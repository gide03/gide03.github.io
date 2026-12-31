// The train: the locomotive, the tender and the carriages of the island model, placed along the track.
import { Box3, Group, MeshStandardMaterial, PointLight, SpotLight, Vector3, type Object3D } from 'three';
import { buildGlare } from './glow';
import type { Island } from './island';
import { SCALE } from './island';
import { RAIL_TOP, type Track } from './track';

// Between two vehicles: behind the locomotive, and behind the others.
const GAP = [0.1, 0.02];
const CRANK = 0.1;       // how far the rods go round the middle of the driving wheels
export const CHIMNEY = new Vector3(0, 1.68, 0.8);    // top of the chimney, in the frame of the locomotive
export const WHISTLE = new Vector3(0, 1.4, -0.25);   // the dome behind it
/** Where the driver leans out of the cab. */
export const DRIVER = new Vector3(0.78, 1.05, -0.5);

interface Car { model: Object3D; /** From the middle of the locomotive back to the origin of this vehicle. */ behind: number; /** Its first and last axle, along its own z. */ first: number; last: number }

export class Train {
  readonly group = new Group();
  readonly locomotive: Object3D;
  /** From the front of the locomotive to the end of the last carriage. */
  readonly length: number;
  /** From the origin of the locomotive, which is where the train is, to its front. */
  readonly nose: number;
  // The headlight: a wide soft cone on the track ahead, a glow on the things around it, and the glare of the lamp itself.
  private readonly beam = new SpotLight(0xffe2a8, 0, 15, 1.05, 1, 1.2);
  private readonly spill = new PointLight(0xffd08a, 0, 8, 1.3);
  private readonly glare = buildGlare(0.6);
  private readonly cars: Car[] = [];
  // The model gives each axle its radius; the rods of the locomotive are one node.
  private readonly wheels: { part: Object3D; radius: number }[] = [];
  private readonly rods: { part: Object3D; y: number; z: number }[] = [];
  private readonly glow: [MeshStandardMaterial | undefined, number, number][];
  private readonly front = new Vector3();
  private readonly rear = new Vector3();

  /** Takes the vehicles out of the island: the nodes below `train`, front to back. `few`: only the beam of the headlight, for a phone. */
  constructor(island: Island, few = false) {
    const names = island.node('train').children.map(c => c.userData.name as string), box = new Box3();
    let behind = 0, back = 0, nose = 0;
    names.forEach((name, i) => {
      const model = island.take(name);
      // Its length, measured where it stands at the origin and looks along +z.
      model.position.set(0, 0, 0); model.quaternion.identity(); model.updateMatrixWorld(true);
      box.setFromObject(model);
      const axles: number[] = [];
      for (const part of model.children) {
        const radius: unknown = part.userData.wheel_radius;
        if (typeof radius === 'number') { this.wheels.push({ part, radius: radius * SCALE }); axles.push(part.position.z); }
        if (part.userData.name?.endsWith('side_rods')) this.rods.push({ part, y: part.position.y, z: part.position.z });
      }
      if (i) behind += back + GAP[Math.min(i, GAP.length) - 1] + box.max.z;
      this.cars.push({ model, behind, first: Math.max(...axles), last: Math.min(...axles) });
      back = -box.min.z;
      if (!i) nose = box.max.z;
      this.group.add(model);
    });
    this.nose = nose;
    this.length = nose + behind + back;
    this.locomotive = this.cars[0].model;
    this.glow = [[island.glow.get('headlamp_glow'), 0.4, 6], [island.glow.get('window_glow'), 1, 7]];

    const lamp = this.locomotive.getObjectByName('light_headlamp')?.position ?? new Vector3(0, 1.3, 1.1);
    this.beam.position.copy(lamp);
    this.beam.target.position.set(0, 0, lamp.z + 5);
    this.spill.position.set(0, lamp.y + 0.4, lamp.z + 0.7);
    this.glare.mesh.position.copy(lamp);
    this.locomotive.add(this.beam, this.beam.target, this.glare.mesh);
    if (!few) this.locomotive.add(this.spill);
  }

  /** The headlight and the windows, from 0 to 1. `lights`: whether the lamps take part at all (see setNight of the stations). */
  setLamp(k: number, lights: boolean) {
    this.beam.intensity = 30 * k;
    this.spill.intensity = 5 * k;
    this.beam.visible = this.spill.visible = lights;
    this.glare.setPower(k);
    for (const [m, day, night] of this.glow) if (m) m.emissiveIntensity = day + (night - day) * k;
  }

  /** Puts the origin of the locomotive at distance s along the track. Each vehicle rests on its first and its last axle. */
  place(track: Track, s: number) {
    for (const c of this.cars) {
      track.point(s - c.behind + c.first, 0, RAIL_TOP, this.front);
      track.point(s - c.behind + c.last, 0, RAIL_TOP, this.rear);
      const k = c.first / (c.first - c.last);       // where the origin lies between the two axles
      c.model.position.lerpVectors(this.front, this.rear, k);
      c.model.rotation.set(0, Math.atan2(this.front.x - this.rear.x, this.front.z - this.rear.z), 0);   // the track is level
    }
    // The wheels roll without slipping: a wheel of radius r turns s / r. The rods stay level and go round with the wheels.
    for (const w of this.wheels) w.part.rotation.x = s / w.radius;
    const driver = this.wheels.reduce((r, w) => Math.max(r, w.radius), 0);
    for (const r of this.rods) {
      r.part.position.y = r.y + CRANK * Math.cos(s / driver);
      r.part.position.z = r.z + CRANK * Math.sin(s / driver);
    }
  }
}
