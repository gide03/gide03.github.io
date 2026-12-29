import { useEffect, useRef, useState } from 'react';
import type { Lang } from './text';
import type { Sighting } from './filter';
import { createScene, MAX_PARTICLES, type FieldScene } from './scene';
import { DEFAULTS, DT, POST_HEIGHT, POSTS, Sim, type Settings } from './sim';
import { findBlobs, HEIGHT, toSightings, WIDTH } from './vision';
import './demo.css';

const HUES = POSTS.map(p => p.hue);
const SURE = 0.6;        // the estimate is drawn when this part of the particles agrees
const SPAN = 300;        // errors shown in the plot: 30 s

const DICT = {
  en: {
    title: 'Particle filter simulation', stage: '3D view of the field with the robot, its particles and both position guesses. Drag to turn it.', camera: 'Robot camera, colour filter',
    pause: 'Pause', play: 'Play', kidnap: 'Kidnap the robot', forget: 'Forget the position', restart: 'Restart', vision: (on: boolean) => `Camera: ${on ? 'on' : 'off'}`,
    truth: 'true robot', filter: 'particle filter', odometry: 'encoders only', cloud: 'particles',
    error: 'Position error, last 30 s', searching: 'not sure', particles: 'Particles', encoder: 'Encoder error', noise: 'Camera error',
    failed: 'The simulation could not start. It needs WebGL.'
  },
  id: {
    title: 'Simulasi particle filter', stage: 'Tampilan 3D lapangan dengan robot, partikel, dan kedua tebakan posisinya. Seret untuk memutar.', camera: 'Kamera robot, filter warna',
    pause: 'Jeda', play: 'Jalankan', kidnap: 'Culik robotnya', forget: 'Lupakan posisi', restart: 'Ulangi', vision: (on: boolean) => `Kamera: ${on ? 'nyala' : 'mati'}`,
    truth: 'robot asli', filter: 'particle filter', odometry: 'encoder saja', cloud: 'partikel',
    error: 'Error posisi, 30 detik terakhir', searching: 'belum yakin', particles: 'Partikel', encoder: 'Error encoder', noise: 'Error kamera',
    failed: 'Simulasi tidak bisa dimulai. Simulasi ini membutuhkan WebGL.'
  }
};

function drawPlot(canvas: HTMLCanvasElement, sim: Sim) {
  const ratio = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight, g = canvas.getContext('2d')!, css = getComputedStyle(canvas);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  const data = sim.errors.slice(-SPAN), top = [1, 2, 4, 6, 12].find(v => data.every(e => e.filter < v && e.odometry < v)) ?? 12;
  const Y = (v: number) => h - 2 - (h - 6) * Math.min(1, v / top);
  g.font = '12px sans-serif'; g.fillStyle = css.getPropertyValue('--mute'); g.strokeStyle = css.getPropertyValue('--line'); g.lineWidth = 1;
  for (const v of [0, top / 2, top]) {
    g.beginPath(); g.moveTo(34, Y(v)); g.lineTo(w, Y(v)); g.stroke();
    g.textBaseline = v === top ? 'top' : v ? 'middle' : 'bottom';
    g.fillText(`${v} m`, 0, v === top ? 0 : v ? Y(v) : h);
  }
  g.lineWidth = 2; g.lineJoin = 'round';
  for (const [key, colour] of [['odometry', '--second'], ['filter', '--accent']] as const) {
    g.strokeStyle = css.getPropertyValue(colour);
    g.beginPath();
    data.forEach((e, i) => g.lineTo(w - (data.length - 1 - i) * (w - 34) / (SPAN - 1), Y(e[key])));
    g.stroke();
  }
}

function drawEye(canvas: HTMLCanvasElement, picture: Uint8ClampedArray<ArrayBuffer>, blobs: ReturnType<typeof findBlobs>, seen: Sighting[]) {
  const g = canvas.getContext('2d')!;
  g.putImageData(new ImageData(picture, WIDTH, HEIGHT), 0, 0);
  g.font = 'bold 12px sans-serif'; g.fillStyle = g.strokeStyle = '#fff';
  for (const b of blobs) {
    g.strokeRect(b.left - 2.5, b.top - 2.5, b.right - b.left + 6, b.bottom - b.top + 6);
    const s = seen.find(o => o.id === b.id);
    if (!s) continue;
    const text = `${s.range.toFixed(1)} m`, wide = g.measureText(text).width;
    g.fillText(text, Math.min(WIDTH - wide - 2, Math.max(2, b.left - 4)), Math.min(HEIGHT - 4, b.bottom + 17));
  }
}

export function Demo({ lang }: { lang: Lang }) {
  const t = DICT[lang];
  const [set, setSet] = useState<Settings>(DEFAULTS);
  const [running, setRunning] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const stage = useRef<HTMLCanvasElement>(null), eye = useRef<HTMLCanvasElement>(null), plot = useRef<HTMLCanvasElement>(null);
  const filterError = useRef<HTMLElement>(null), odometryError = useRef<HTMLElement>(null);
  const sim = useRef<Sim | null>(null);
  const live = useRef({ running, set });

  useEffect(() => { live.current = { running, set }; sim.current?.apply(set); }, [running, set]);

  useEffect(() => {
    const canvas = stage.current!;
    let scene: FieldScene;
    try { scene = createScene(canvas); } catch { setFailed(true); return; }
    const s = sim.current = new Sim(Math.floor(Math.random() * 1e9));
    s.apply(live.current.set);
    let seen: Sighting[] = [], visible = false, frame = 0, before = 0, owed = 0, plotted = -1;

    const dark = matchMedia('(prefers-color-scheme: dark)'), theme = () => scene.setTheme(dark.matches);
    theme();
    dark.addEventListener('change', theme);
    const size = new ResizeObserver(() => scene.resize());
    size.observe(canvas);

    // The camera: draw what the robot sees, find the colours in the pixels, and only that goes to the filter.
    function look() {
      const picture = scene.look(s.truth), blobs = findBlobs(picture, HUES);
      seen = s.see(toSightings(blobs, POST_HEIGHT));
      if (eye.current) drawEye(eye.current, picture, blobs, seen);
    }
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      owed = live.current.running ? owed + Math.min(0.1, (now - before) / 1000) : 0;
      before = now;
      for (; owed >= DT; owed -= DT) if (s.step()) look();
      if (!live.current.set.vision && seen.length) seen = [];
      const sure = s.best.share >= SURE;
      scene.render(s.truth, sure ? s.best : null, s.odometry, s.filter, seen);
      if (plotted === s.time) return;
      plotted = s.time;
      if (plot.current) drawPlot(plot.current, s);
      const last = s.errors.at(-1);
      if (last && filterError.current && odometryError.current) {
        filterError.current.textContent = sure ? `${last.filter.toFixed(2)} m` : filterError.current.dataset.searching!;
        odometryError.current.textContent = `${last.odometry.toFixed(2)} m`;
      }
    }
    // It only runs while it is on the screen.
    const near = new IntersectionObserver(([e]) => {
      if (e.isIntersecting === visible) return;
      visible = e.isIntersecting;
      if (visible) { before = performance.now(); frame = requestAnimationFrame(tick); } else cancelAnimationFrame(frame);
    });
    near.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      near.disconnect(); size.disconnect();
      dark.removeEventListener('change', theme);
      scene.dispose();
      sim.current = null;
    };
  }, [round]);

  const change = (part: Partial<Settings>) => setSet({ ...set, ...part });
  const slider = (label: string, key: 'particles' | 'encoder' | 'camera', min: number, max: number, step: number) => (
    <label>
      <span>{label}</span>
      <output>{key === 'particles' ? set[key] : `${Math.round(set[key] * 100)}%`}</output>
      <input type="range" min={min} max={max} step={step} value={set[key]} onChange={e => change({ [key]: Number(e.target.value) })} />
    </label>
  );

  if (failed) return <p className="stack">{t.failed}</p>;
  return (
    <div className="pf" role="group" aria-label={t.title}>
      <div className="pf-stage">
        <canvas key={round} ref={stage} role="img" aria-label={t.stage} />
      </div>
      <div className="pf-side">
        <figure className={set.vision ? '' : 'is-off'}>
          <canvas ref={eye} width={WIDTH} height={HEIGHT} aria-hidden="true" />
          <figcaption>{t.camera}</figcaption>
        </figure>
        <div className="pf-plot">
          <p>{t.error}</p>
          <canvas ref={plot} aria-hidden="true" />
          <dl>
            <div className="is-filter"><dt>{t.filter}</dt><dd ref={filterError} data-searching={t.searching}>–</dd></div>
            <div className="is-odometry"><dt>{t.odometry}</dt><dd ref={odometryError}>–</dd></div>
          </dl>
        </div>
      </div>
      <ul className="pf-legend">
        <li className="is-truth">{t.truth}</li><li className="is-filter">{t.filter}</li><li className="is-odometry">{t.odometry}</li><li className="is-cloud">{t.cloud}</li>
      </ul>
      <div className="pf-buttons">
        <button type="button" className="main" onClick={() => setRunning(!running)}>{running ? t.pause : t.play}</button>
        <button type="button" onClick={() => { sim.current?.kidnap(); setRunning(true); }}>{t.kidnap}</button>
        <button type="button" onClick={() => { sim.current?.filter.scatter(); setRunning(true); }}>{t.forget}</button>
        <button type="button" aria-pressed={set.vision} onClick={() => change({ vision: !set.vision })}>{t.vision(set.vision)}</button>
        <button type="button" onClick={() => { setSet(DEFAULTS); setRound(round + 1); }}>{t.restart}</button>
      </div>
      <div className="pf-sliders">
        {slider(t.particles, 'particles', 50, MAX_PARTICLES, 50)}
        {slider(t.encoder, 'encoder', 0, 0.1, 0.01)}
        {slider(t.noise, 'camera', 0, 0.3, 0.01)}
      </div>
    </div>
  );
}
