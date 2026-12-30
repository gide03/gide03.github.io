// The song of the island: a slow swamp folk tune in G for a picked guitar, an upright bass, a foot on the porch, and a harmonica. No sound files: each note is computed.
type Audio = BaseAudioContext;
type Chord = { bass: [number, number]; tones: [number, number, number] };

const BEAT = 60 / 78, SWING = 0.61;      // seconds; where in the beat the second half falls
export const BAR = BEAT * 4;
const G: Chord = { bass: [43, 50], tones: [55, 59, 62] }, C: Chord = { bass: [48, 43], tones: [55, 60, 64] }, E: Chord = { bass: [40, 47], tones: [55, 59, 64] }, D: Chord = { bass: [50, 45], tones: [57, 62, 66] };
/** The chords: one a bar, or two. */
const SONG: Chord[][] = [[G], [G], [C], [G], [G], [E], [C, D], [G], [E], [C], [G], [D], [E], [C], [G, D], [G]];
/** The tune, bar by bar: beat, note, beats long. */
const TUNE: [number, number, number][][] = [
  [[0, 71, 1], [1, 74, 1.5], [2.5, 71, 0.5], [3, 69, 1]], [[0, 67, 2.5]], [[0, 64, 1], [1, 67, 1], [2, 69, 1], [3, 67, 1]], [[0, 71, 3]],
  [[0, 74, 1], [1, 76, 1.5], [2.5, 74, 0.5], [3, 71, 1]], [[0, 67, 1], [1, 71, 1], [2, 69, 1], [3, 67, 1]], [[0, 64, 1], [1, 67, 1], [2, 69, 2]], [[0, 67, 3]],
  [[0, 76, 2], [2, 74, 1], [3, 71, 1]], [[0, 67, 1], [1, 69, 0.5], [1.5, 67, 0.5], [2, 64, 2]], [[0, 67, 1], [1, 71, 1], [2, 74, 2]], [[0, 69, 3]],
  [[0, 71, 1], [1, 74, 1], [2, 76, 2]], [[0, 74, 1.5], [1.5, 72, 0.5], [2, 67, 2]], [[0, 71, 1], [1, 70, 0.5], [1.5, 69, 0.5], [2, 69, 2]], [[0, 67, 3.5]]
];
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** A plucked string (Karplus-Strong): a burst of noise goes round and round in a short loop and gets softer and duller. */
function pluck(audio: Audio, note: number, seconds: number) {
  const rate = audio.sampleRate, n = Math.ceil(rate * seconds), buffer = audio.createBuffer(1, n, rate), out = buffer.getChannelData(0);
  const period = rate / hertz(note) - 0.5, size = Math.floor(period), part = period - size, loop = new Float32Array(size + 1), keep = 0.9965 ** (110 / hertz(note) + 0.4);
  let soft = 0, sum = 0;
  for (let i = 0; i <= size; i++) { soft += (Math.random() * 2 - 1 - soft) * 0.42; loop[i] = soft; sum += soft; }      // a thumb, not a pick
  for (let i = 0; i <= size; i++) loop[i] -= sum / (size + 1);
  let at = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const next = (at + 1) % (size + 1), x = loop[at] * part + loop[next] * (1 - part);      // the period is not a whole number of samples
    out[i] = x * Math.min(1, (n - i) / (rate * 0.08));
    loop[at] = (x + last) * 0.5 * keep;
    last = x; at = next;
  }
  return buffer;
}

export class Music {
  private readonly strings = new Map<number, AudioBuffer>();
  private readonly dry: GainNode;
  private readonly noise: AudioBuffer;

  constructor(private readonly audio: Audio, out: AudioNode) {
    // The room: a wooden porch, with a short soft echo.
    const n = Math.ceil(audio.sampleRate * 1.3), room = audio.createBuffer(2, n, audio.sampleRate), echo = audio.createConvolver(), wet = audio.createGain();
    for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); let soft = 0; for (let i = 0; i < n; i++) { soft += (Math.random() * 2 - 1 - soft) * 0.35; d[i] = soft * (1 - i / n) ** 3.2; } }
    echo.buffer = room;
    wet.gain.value = 0.22;
    this.dry = audio.createGain();
    this.dry.connect(out);
    this.dry.connect(echo).connect(wet).connect(out);
    this.noise = audio.createBuffer(1, audio.sampleRate / 2, audio.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  /** Puts one bar on the clock, starting at time `at`. Bars below 0 are the opening, without the tune. */
  bar(index: number, at: number) {
    const here = ((index % 16) + 16) % 16, round = Math.floor(index / 16), chords = SONG[here], tune = index < 0 ? [] : TUNE[here];
    const time = (beat: number) => at + (Math.floor(beat) + (beat % 1 ? SWING : 0)) * BEAT + Math.random() * 0.012;
    for (let beat = 0; beat < 4; beat++) {
      const { bass, tones } = chords[Math.floor(beat / 4 * chords.length)], low = bass[beat % 2];
      this.string(low, time(beat), beat % 2 ? 0.2 : 0.27, -0.12);
      if (beat === 0) this.string(tones[2], time(0), 0.13, 0.15);
      if (Math.random() > 0.14) this.string(tones[[1, 2, 0, 1][beat]], time(beat + 0.5), 0.12 + Math.random() * 0.05, 0.15);
      if (beat % 2 === 0) { this.upright(bass[beat / 2 % 2] - 12 < 28 ? bass[0] - 12 : bass[beat / 2 % 2] - 12, time(beat)); this.foot(time(beat)); }
      else this.brush(time(beat));
    }
    // By turns the harmonica has the tune, and the guitar.
    for (const [beat, note, long] of tune) {
      if (round % 2 === 0) this.harp(note, time(beat), long * BEAT * 0.94);
      else this.string(note, time(beat), 0.27, 0.25);
    }
  }

  private play(source: AudioScheduledSourceNode, gain: AudioNode, side: number) {
    const pan = this.audio.createStereoPanner();
    pan.pan.value = side;
    gain.connect(pan).connect(this.dry);
    source.onended = () => pan.disconnect();
  }

  private string(note: number, at: number, loud: number, side: number) {
    let buffer = this.strings.get(note);
    if (!buffer) this.strings.set(note, buffer = pluck(this.audio, note, 2.4));
    const s = this.audio.createBufferSource(), g = this.audio.createGain();
    s.buffer = buffer;
    g.gain.value = loud * (0.9 + Math.random() * 0.2) * 1.5;
    s.connect(g);
    this.play(s, g, side);
    s.start(at);
  }

  private upright(note: number, at: number) {
    const o = this.audio.createOscillator(), g = this.audio.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(hertz(note) * 1.02, at);
    o.frequency.exponentialRampToValueAtTime(hertz(note), at + 0.05);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.2, at + 0.015);
    g.gain.exponentialRampToValueAtTime(0.002, at + BEAT * 1.7);
    o.connect(g);
    this.play(o, g, 0);
    o.start(at); o.stop(at + BEAT * 1.75);
  }

  private foot(at: number) {
    const o = this.audio.createOscillator(), g = this.audio.createGain();
    o.frequency.setValueAtTime(95, at);
    o.frequency.exponentialRampToValueAtTime(48, at + 0.09);
    g.gain.setValueAtTime(0.16, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
    o.connect(g);
    this.play(o, g, -0.05);
    o.start(at); o.stop(at + 0.22);
  }

  private brush(at: number) {
    const s = this.audio.createBufferSource(), f = this.audio.createBiquadFilter(), g = this.audio.createGain();
    s.buffer = this.noise;
    f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.5;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.022, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0006, at + 0.16);
    s.connect(f).connect(g);
    this.play(s, g, 0.1);
    s.start(at, 0, 0.2);
  }

  /** The harmonica: two reeds a little out of tune, a note that slides up from below, and a hand that waves when the note is long. */
  private harp(note: number, at: number, long: number) {
    const { audio } = this, f = audio.createBiquadFilter(), g = audio.createGain(), wave = audio.createOscillator(), depth = audio.createGain(), end = at + long;
    f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.8;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(0.036, at + 0.07);
    g.gain.setValueAtTime(0.036, Math.max(at + 0.07, end - 0.12));
    g.gain.linearRampToValueAtTime(0, end + 0.05);
    wave.frequency.value = 5.2;
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(long > 0.9 ? 11 : 3, at + Math.min(long, 0.8));
    wave.connect(depth);
    const reeds = [-5, 5].map(cents => {
      const o = audio.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hertz(note);
      o.detune.setValueAtTime(cents - 55, at);
      o.detune.linearRampToValueAtTime(cents, at + 0.09);
      depth.connect(o.detune);
      o.connect(f);
      o.start(at); o.stop(end + 0.06);
      return o;
    });
    f.connect(g);
    this.play(reeds[0], g, 0.05);
    wave.start(at); wave.stop(end + 0.06);
  }
}
