// Handle motion without a phone: drag, arrow keys and a recorded hand.

const RAD = Math.PI / 180;

/** A hand that walks with the gimbal: slow sway, steps and a little tremor. Angles in rad. */
export function recordedHand(t: number): [number, number] {
  const w = 2 * Math.PI * t;
  // The envelope makes the motion come and go, so quiet and busy moments alternate.
  const busy = 0.65 + 0.35 * Math.sin(w * 0.07);
  const roll = 13 * Math.sin(w * 0.23) * Math.sin(w * 0.05 + 1) + busy * (4 * Math.sin(w * 1.8 + 1) + 1.5 * Math.sin(w * 3.1)) + 0.25 * Math.sin(w * 7.3);
  const pitch = 9 * Math.sin(w * 0.17 + 2) + busy * (3.5 * Math.sin(w * 1.8) + 1.2 * Math.sin(w * 2.7 + 0.5)) + 0.25 * Math.sin(w * 6.1 + 1);
  return [roll * RAD, pitch * RAD];
}

const ROLL_MAX = 50 * RAD, PITCH_MAX = 40 * RAD;
const clamp = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

/** The dragged handle. A hand cannot jump, so the handle follows the pointer like a damped spring. */
export class DragHandle {
  private goal: [number, number] = [0, 0];
  private pos: [number, number] = [0, 0];
  private vel: [number, number] = [0, 0];

  moveBy(roll: number, pitch: number) {
    this.goal = [clamp(this.goal[0] + roll, ROLL_MAX), clamp(this.goal[1] + pitch, PITCH_MAX)];
  }
  centre() { this.goal = [0, 0]; }

  /** Advances by dt seconds and returns roll and pitch. */
  advance(dt: number): [number, number] {
    const wn = 16;
    for (let i = 0; i < 2; i++) {
      this.vel[i] += dt * (wn * wn * (this.goal[i] - this.pos[i]) - 2 * wn * this.vel[i]);
      this.pos[i] += dt * this.vel[i];
    }
    return [this.pos[0], this.pos[1]];
  }
}
