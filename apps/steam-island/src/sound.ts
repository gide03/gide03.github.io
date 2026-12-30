// All sound of the island, made with the Web Audio API: the whistle, the train, the animals of the swamp, and the song (music.ts).
import { BAR, Music } from './music';

// The whistle: three notes and some breath. Each time it is another signal: seconds of each blow.
const SIGNALS = [[0.3, 0.95], [1.3], [0.2, 0.2, 0.75], [0.6, 0.6], [0.18, 0.18], [0.95, 0.25], [0.45]], PAUSE = 0.13;
let signal = 0;
let ctx: AudioContext | null = null;

function toot(audio: AudioContext, start: number, length: number, pitch: number) {
  const out = audio.createGain(), low = audio.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.value = 2200;
  out.gain.setValueAtTime(0, start);
  out.gain.linearRampToValueAtTime(0.16, start + 0.05);
  out.gain.setValueAtTime(0.16, start + length - 0.12);
  out.gain.linearRampToValueAtTime(0, start + length);
  low.connect(out).connect(audio.destination);
  for (const f of [392 * pitch, 466 * pitch, 587 * pitch]) {
    const osc = audio.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f * 0.95, start);
    osc.frequency.linearRampToValueAtTime(f, start + 0.1);
    osc.frequency.setValueAtTime(f, start + length - 0.15);
    osc.frequency.linearRampToValueAtTime(f * 0.97, start + length);
    osc.connect(low);
    osc.start(start); osc.stop(start + length);
  }
  const hiss = audio.createBufferSource(), buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * length), audio.sampleRate), data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const band = audio.createBiquadFilter(), quiet = audio.createGain();
  band.type = 'bandpass'; band.frequency.value = 2600; band.Q.value = 0.6;
  quiet.gain.value = 0.35;
  hiss.buffer = buffer;
  hiss.connect(band).connect(quiet).connect(out);
  hiss.start(start);
}

export function whistle() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    signal = (signal + 1 + Math.floor(Math.random() * (SIGNALS.length - 1))) % SIGNALS.length;      // never the same twice in a row
    const pitch = 0.96 + Math.random() * 0.08;
    let at = ctx.currentTime + 0.02;
    for (const blow of SIGNALS[signal]) {
      const long = blow * (0.85 + Math.random() * 0.35);
      toot(ctx, at, long, pitch);
      at += long + PAUSE;
    }
  } catch { /* no sound on this device */ }
}

/** What the train does at this moment. */
export interface TrainNow { speed: number; s: number; near: number; side: number; tunnel: boolean; night: boolean }

/** The sounds that go on by themselves. */
export class Sound {
  on = false;
  private readonly audio: BaseAudioContext;
  private readonly all: GainNode;
  private readonly train: GainNode;
  private readonly side: StereoPannerNode;
  private readonly walls: BiquadFilterNode;
  private readonly rumble: GainNode;
  private readonly hiss: GainNode;
  private readonly noise: AudioBuffer;
  private readonly music: Music;
  private stroke = 0; private joint = 0; private told = -1;
  private bar = -2; private barAt = 0; private animalAt = 0; private cricketAt = 0;

  constructor(audio: BaseAudioContext) {
    this.audio = audio;
    const guard = audio.createDynamicsCompressor(), song = audio.createGain();
    guard.threshold.value = -10; guard.ratio.value = 6;
    this.all = audio.createGain();
    this.all.gain.value = 0;
    this.all.connect(guard).connect(audio.destination);
    song.gain.value = 0.62;
    song.connect(this.all);
    this.music = new Music(audio, song);

    this.noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.train = audio.createGain(); this.side = audio.createStereoPanner(); this.walls = audio.createBiquadFilter();
    this.walls.type = 'lowpass'; this.walls.frequency.value = 9000;
    this.train.gain.value = 0;
    this.train.connect(this.walls).connect(this.side).connect(this.all);
    this.rumble = this.steady('lowpass', 170);
    this.hiss = this.steady('highpass', 3500);
  }

  /** Noise that never stops, for the wheels and for the steam. */
  private steady(type: BiquadFilterType, hertz: number) {
    const s = this.audio.createBufferSource(), f = this.audio.createBiquadFilter(), g = this.audio.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.frequency.value = hertz;
    g.gain.value = 0;
    s.connect(f).connect(g).connect(this.train);
    s.start();
    return g;
  }

  /** A short piece of noise. */
  private burst(at: number, hertz: number, q: number, loud: number, rise: number, fall: number, to: AudioNode = this.train) {
    const s = this.audio.createBufferSource(), f = this.audio.createBiquadFilter(), g = this.audio.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = hertz; f.Q.value = q;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(loud, at + rise);
    g.gain.exponentialRampToValueAtTime(loud * 0.01, at + rise + fall);
    s.connect(f).connect(g).connect(to);
    s.onended = () => g.disconnect();
    s.start(at, Math.random() * 1.5, rise + fall);
  }

  /** A tone that slides from one pitch to another. */
  private call(at: number, type: OscillatorType, from: number, to: number, long: number, loud: number, side: number, flutter = 0) {
    const o = this.audio.createOscillator(), g = this.audio.createGain(), p = this.audio.createStereoPanner(), f = this.audio.createBiquadFilter();
    o.type = type;
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + long);
    f.type = 'lowpass'; f.frequency.value = type === 'sine' ? 12000 : 700;
    g.gain.setValueAtTime(0, at);
    if (flutter) for (let t = 0; t < long - 0.01; t += 1 / flutter) { g.gain.linearRampToValueAtTime(loud, at + t + 0.35 / flutter); g.gain.linearRampToValueAtTime(loud * 0.12, at + t + 0.95 / flutter); }
    else g.gain.linearRampToValueAtTime(loud, at + long * 0.3);
    g.gain.linearRampToValueAtTime(0, at + long + 0.02);
    p.pan.value = side;
    o.connect(f).connect(g).connect(p).connect(this.all);
    o.onended = () => p.disconnect();
    o.start(at); o.stop(at + long + 0.03);
  }

  turn(on: boolean) {
    const now = this.audio.currentTime;
    this.on = on;
    this.all.gain.cancelScheduledValues(now);
    this.all.gain.setTargetAtTime(on ? 2 : 0, now, 0.25);
    if (on && this.barAt < now) { this.bar = -2; this.barAt = now + 0.4; }
    this.animalAt = this.cricketAt = now + 1;
  }

  /** Call it in every frame. */
  update(t: TrainNow) {
    if (!this.on) return;
    const now = this.audio.currentTime, k = Math.min(1, t.speed / 3);

    // One beat for each stroke of the pistons, the first of four a little stronger; at speed they get shorter and softer.
    const stroke = Math.floor(t.s * 2.6 / Math.PI), joint = Math.floor(t.s / 3.4);
    if (stroke !== this.stroke && t.speed > 0.15) {
      const loud = (stroke % 4 ? 0.34 : 0.5) * (1 - 0.35 * Math.min(1, t.speed / 8)), fall = Math.max(0.09, 0.3 - t.speed * 0.028);
      this.burst(now, 520 + Math.random() * 60, 0.8, loud, 0.018, fall);
      this.burst(now, 1900, 0.6, loud * 0.3, 0.02, fall * 0.8);
    }
    // The wheels over a rail joint: click-clack.
    if (joint !== this.joint && t.speed > 0.15) for (const [wait, loud] of [[0, 0.2], [Math.min(0.2, 0.62 / t.speed), 0.15]]) {
      this.burst(now + wait, 240, 3, loud * 1.6, 0.003, 0.07);
      this.burst(now + wait, 1500, 4, loud * 0.4, 0.002, 0.03);
    }
    this.stroke = stroke; this.joint = joint;

    if (now - this.told > 0.1) {
      this.told = now;
      this.train.gain.setTargetAtTime(t.near, now, 0.15);
      this.side.pan.setTargetAtTime(t.side, now, 0.15);
      this.walls.frequency.setTargetAtTime(t.tunnel ? 650 : 9000, now, 0.15);
      this.rumble.gain.setTargetAtTime(0.4 * Math.min(1, t.speed / 7), now, 0.2);
      this.hiss.gain.setTargetAtTime(0.012 + 0.006 * k, now, 0.4);
    }

    while (this.barAt < now + 0.6) {      // a page that slept does not play the bars it missed
      if (this.barAt < now - 0.05) this.barAt = now + 0.1;
      this.music.bar(this.bar++, this.barAt);
      this.barAt += BAR;
    }
    if (now > this.animalAt) {
      const side = Math.random() * 1.6 - 0.8, at = now + 0.05;
      if (t.night) {      // a frog, now and then answered by another
        const low = 85 + Math.random() * 50, times = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < times; i++) this.call(at + i * 0.42, 'sawtooth', low, low * 1.25, 0.26, 0.09, side, 30);
        if (Math.random() < 0.5) this.call(at + times * 0.42 + 0.2, 'sawtooth', low * 1.5, low * 1.8, 0.2, 0.06, -side, 34);
        this.animalAt = now + 2.5 + Math.random() * 5;
      } else {      // a bird
        const high = 2300 + Math.random() * 1100, times = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < times; i++) this.call(at + i * 0.15, 'sine', high * (1 + 0.12 * (i % 2)), high * 1.3, 0.08, 0.022, side);
        this.animalAt = now + 3 + Math.random() * 6;
      }
    }
    if (t.night && now > this.cricketAt) {
      for (let i = 0; i < 3; i++) this.call(now + 0.03 + i * 0.055, 'sine', 4300, 4350, 0.035, 0.009, 0.5);
      this.cricketAt = now + 0.62 + Math.random() * 0.25;
    }
  }
}

/** The sound of this page, or null when the device has none. It can stay silent at first: see `wake`. */
export function openSound(): Sound | null {
  try {
    ctx ??= new AudioContext();
    return new Sound(ctx);
  } catch { return null; }
}

/** Starts the sound and calls `heard` when it really plays. Most browsers allow that only after a click or a key; call it again from one. */
export function wake(heard: () => void) {
  if (!ctx) return;
  const audio = ctx, tell = () => { if (audio.state === 'running') heard(); };
  audio.onstatechange = tell;
  tell();
  if (!document.hidden) void audio.resume();
}

/** Whether the browser lets this page play now. Sounds made before that would all come at once later. */
export const awake = () => ctx?.state === 'running';

/** A page that nobody looks at is silent. */
export function hush(quiet: boolean) {
  if (ctx) void (quiet ? ctx.suspend() : ctx.resume());
}
