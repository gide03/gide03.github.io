// The light of the four times of the day. The sky behind the island is dark in all of them (style.css).
import { Color, Vector3 } from 'three';

export type Time = 'morning' | 'day' | 'evening' | 'night';
export const TIMES: Time[] = ['morning', 'day', 'evening', 'night'];

const FROM: [number, Time][] = [[5, 'morning'], [10, 'day'], [15, 'evening'], [18, 'night']];     // the hour at which each begins

/** The time of the day on the clock of the visitor. */
export function timeNow(hour = new Date().getHours()): Time {
  return FROM.filter(([from]) => hour >= from).at(-1)?.[1] ?? 'night';
}

/** All that differs between the times of the day. */
export class Light {
  constructor(
    readonly sky: Color, readonly ground: Color, public around: number,      // light from all sides, and how strong it is
    readonly sun: Color, public strength: number, readonly from: Vector3,    // the sun or the moon, and where it stands
    public lamps: number,        // the lamps and the headlight, from 0 to 1
    public night: number,        // the fireflies and the birds; 0 or 1
    readonly cloud: Color, readonly smokeLit: Color, readonly smokeShade: Color
  ) {
    from.setLength(67);
  }

  clone() {
    return new Light(this.sky.clone(), this.ground.clone(), this.around, this.sun.clone(), this.strength, this.from.clone(), this.lamps, this.night, this.cloud.clone(), this.smokeLit.clone(), this.smokeShade.clone());
  }

  /** The light on the way from a to b. */
  mix(a: Light, b: Light, k: number) {
    for (const c of ['sky', 'ground', 'sun', 'cloud', 'smokeLit', 'smokeShade'] as const) this[c].lerpColors(a[c], b[c], k);
    for (const n of ['around', 'strength', 'lamps', 'night'] as const) this[n] = a[n] + (b[n] - a[n]) * k;
    this.from.lerpVectors(a.from, b.from, k).setLength(67);
  }
}

const rgb = (r: number, g: number, b: number) => new Color(r, g, b);
export const LIGHT: Record<Time, Light> = {
  // A low, pale gold sun and cool, misty shadows.
  morning: new Light(new Color(0xc4d8f5), new Color(0x9c93a0), 1.05, new Color(0xffd9a0), 2.7, new Vector3(50, 27, 30), 0, 0,
    new Color(0xffe9dc), rgb(1.2, 1.08, 0.98), rgb(0.32, 0.34, 0.47)),
  day: new Light(new Color(0xd6ecff), new Color(0xb3a78f), 1.2, new Color(0xfff0d8), 2.8, new Vector3(30, 52, 22), 0, 0,
    new Color(0xffffff), rgb(1.15, 1.15, 1.17), rgb(0.3, 0.33, 0.43)),
  // A low orange sun from the other side; the first lamps burn.
  evening: new Light(new Color(0xc9b4d6), new Color(0x94706a), 1.15, new Color(0xff9a4d), 3, new Vector3(20, 25, -52), 0.4, 0,
    new Color(0xffbf9a), rgb(1.2, 0.86, 0.64), rgb(0.3, 0.22, 0.34)),
  night: new Light(new Color(0x3c518c), new Color(0x1b1d2b), 0.8, new Color(0x9db9ff), 1.4, new Vector3(30, 52, 22), 1, 1,
    new Color(0.65, 0.65, 0.65), rgb(0.4, 0.45, 0.62), rgb(0.07, 0.08, 0.14))
};
