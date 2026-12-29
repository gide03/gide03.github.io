// The whistle, made with the Web Audio API: three notes and some breath, twice.
let ctx: AudioContext | null = null;

function toot(audio: AudioContext, start: number, length: number) {
  const out = audio.createGain(), low = audio.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.value = 2200;
  out.gain.setValueAtTime(0, start);
  out.gain.linearRampToValueAtTime(0.16, start + 0.05);
  out.gain.setValueAtTime(0.16, start + length - 0.12);
  out.gain.linearRampToValueAtTime(0, start + length);
  low.connect(out).connect(audio.destination);
  for (const f of [392, 466, 587]) {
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
    toot(ctx, ctx.currentTime + 0.02, 0.3);
    toot(ctx, ctx.currentTime + 0.45, 0.95);
  } catch { /* no sound on this device */ }
}
