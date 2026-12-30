import { useEffect, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { loadEngine, P } from './engine';
import { DICT, firstLang, type Dict, type Lang } from './i18n';
import type { Tab } from './plots';
import { Rig, type Mode, type StepResult } from './rig';
import type { SensorProblem } from './sensors';

// Defaults of the firmware (firmware/gimbal.c) and the plant (sim/plant.c).
const DEFAULTS = { kp: 20, ki: 30, kd: 0.1, delay: 8, kalman: false };
type Settings = typeof DEFAULTS;
const TABS: Tab[] = ['motion', 'filter', 'step'];
const MODES: Mode[] = ['phone', 'drag', 'demo'];

/** A phone or tablet: it has a touch screen as its main pointer and knows the motion event. */
const likelyPhone = () => typeof DeviceMotionEvent !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

function pageUrl(lang: Lang) {
  return location.origin + location.pathname + (lang === 'id' ? '?lang=id' : '');
}

function Qr({ text, label }: { text: string; label: string }) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return (
    <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label={label}>
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

function Slider(p: { label: string; unit?: string; value: number; min: number; max: number; step: number; digits?: number; onChange(v: number): void }) {
  return (
    <label className="slider">
      <span>{p.label}</span>
      <input type="range" min={p.min} max={p.max} step={p.step} value={p.value} onChange={e => p.onChange(Number(e.target.value))} />
      <output>{p.value.toFixed(p.digits ?? 0)}{p.unit ? ` ${p.unit}` : ''}</output>
    </label>
  );
}

function stepText(t: Dict, r: StepResult | null, on: boolean) {
  if (!on) return t.stepOff;
  if (!r) return t.stepNone;
  const settle = r.settle < 0 ? t.never : `${t.settling} ${Math.round(r.settle * 1000)} ms`;
  return `${t.overshoot} ${r.overshoot.toFixed(1)} %, ${settle}, ${t.error} ${r.error.toFixed(2)}°`;
}

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const [phase, setPhase] = useState<'loading' | 'intro' | 'running'>('loading');
  const [mode, setMode] = useState<Mode>('demo');
  const [problem, setProblem] = useState<SensorProblem | null>(null);
  const [stab, setStab] = useState(true);
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [tab, setTab] = useState<Tab>('motion');
  const [tune, setTune] = useState(false);
  const [about, setAbout] = useState(false);
  const [result, setResult] = useState<StepResult | null>(null);
  const [invert, setInvert] = useState(false);
  const [diag, setDiag] = useState({ fps: 0, rate: 0, sign: 1, map: 'xyz', checked: false, angle: 0 });

  const stage = useRef<HTMLCanvasElement>(null);
  const inset = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLCanvasElement>(null);
  const handleOut = useRef<HTMLElement>(null);
  const cameraOut = useRef<HTMLElement>(null);
  const rig = useRef<Rig | null>(null);
  const t = DICT[lang];

  useEffect(() => {
    let gone = false, made: Rig | null = null;
    loadEngine().then(engine => {
      if (gone) return;
      made = new Rig(engine, { stage: stage.current!, inset: inset.current!, plot: plot.current!, handleOut: handleOut.current!, cameraOut: cameraOut.current! });
      made.onStep = setResult;
      made.setMode('demo');     // something moves behind the start screen
      rig.current = made;
      if (new URLSearchParams(location.search).has('debug')) (window as unknown as { gimbal: Rig }).gimbal = made;
      setPhase('intro');
    });
    return () => { gone = true; made?.destroy(); rig.current = null; };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('lang', lang); } catch { /* storage can be blocked */ }
    rig.current?.setLabels(DICT[lang].plot);
  }, [lang, phase]);

  useEffect(() => {
    if (!about) return;
    const read = () => {
      const r = rig.current;
      if (r) setDiag({ fps: Math.round(r.fps), rate: r.sensor.info.rate, sign: r.sensor.info.accelSign, map: r.sensor.info.gyroMap, checked: r.sensor.info.gyroChecked, angle: r.sensor.info.angle });
    };
    read();
    const timer = setInterval(read, 500);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbout(false); };
    window.addEventListener('keydown', onKey);
    return () => { clearInterval(timer); window.removeEventListener('keydown', onKey); };
  }, [about]);

  // Nobody touches the screen while tilting, so keep it from going dark. The lock ends when the
  // page is hidden, so it is asked for again when the page comes back.
  useEffect(() => {
    if (mode !== 'phone') return;
    const keep = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); };
    keep();
    document.addEventListener('visibilitychange', keep);
    return () => document.removeEventListener('visibilitychange', keep);
  }, [mode]);

  function chooseMode(next: Mode) {
    const r = rig.current;
    if (!r) return;
    setPhase('running');
    if (next !== 'phone') {
      r.setMode(next);
      setMode(next);
      return;
    }
    // This runs inside the tap, which iOS needs for its permission prompt.
    r.sensor.start().then(fault => {
      if (fault) {
        r.setMode('demo');
        setMode('demo');
        setProblem(fault);
        return;
      }
      r.setMode('phone');
      setMode('phone');
      setProblem(null);
    });
  }

  function change(next: Partial<Settings>) {
    const s = { ...settings, ...next }, r = rig.current;
    setSettings(s);
    if (!r) return;
    r.set(P.kp, s.kp);
    r.set(P.ki, s.ki);
    r.set(P.kd, s.kd);
    r.set(P.delayMs, s.delay);
    r.set(P.filter, s.kalman ? 1 : 0);
  }

  function stabilise(on: boolean) {
    setStab(on);
    rig.current?.set(P.enabled, on ? 1 : 0);
  }

  function step() {
    rig.current?.step();
    rig.current?.setTab('step');
    setTab('step');
    setResult(null);
  }

  function showTab(next: Tab) {
    setTab(next);
    rig.current?.setTab(next);
  }

  function flip(on: boolean) {
    setInvert(on);
    if (rig.current) {
      rig.current.sensor.invert = on;
      rig.current.centre();
    }
  }

  const phone = likelyPhone();
  const legend = tab === 'motion'
    ? <><i className="k second" />{t.legend.handle}<i className="k accent" />{t.legend.camera}</>
    : tab === 'filter'
      ? <><i className="k faint" />{t.legend.accel}<i className="k second" />{t.legend.gyro}<i className="k accent" />{t.legend.filter}{mode !== 'phone' && <><i className="k dash" />{t.legend.truth}</>}</>
      : stepText(t, result, stab);

  return (
    <div className={`app${tune ? ' tuning' : ''}`}>
      <a className="skip" href="#controls">{t.skip}</a>
      <header className="top">
        <span className="brand">Virtual Gimbal</span>
        <nav aria-label="Main"><a href="../">{t.back}</a></nav>
        <div className="lang" role="group" aria-label={t.language}>
          <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => setLang('en')}>EN</button>
          <button type="button" aria-pressed={lang === 'id'} aria-label="Bahasa Indonesia" onClick={() => setLang('id')}>ID</button>
        </div>
      </header>

      <section className="stage">
        <canvas ref={stage} tabIndex={0} role="img" aria-label={t.stage} />
        <div className="inset" ref={inset}><span>{t.cameraView}</span><i /></div>
        <dl className="readout" title={t.rollPitch}>
          <dt>{t.handle}</dt><dd ref={handleOut} />
          <dt>{t.camera}</dt><dd ref={cameraOut} />
        </dl>
        <div className="under">
          {problem
            ? <p className="toast" role="status">{t.problem[problem]} <button type="button" className="link" onClick={() => setProblem(null)}>{t.dismiss}</button></p>
            : <p className="hint">{t.hint[mode]}</p>}
          <div className="modes">
            <div className="seg" role="group" aria-label={t.mode}>
              {MODES.map(m => <button key={m} type="button" aria-pressed={mode === m} onClick={() => chooseMode(m)}>{t.modes[m]}</button>)}
            </div>
            <button type="button" className="chip" onClick={() => rig.current?.centre()}>{t.centre}</button>
          </div>
        </div>
      </section>

      <section className="panel" id="controls" aria-label={t.plots}>
        <div className="seg tabs" role="group" aria-label={t.plots}>
          {TABS.map(k => <button key={k} type="button" aria-pressed={tab === k} onClick={() => showTab(k)}>{t.tabs[k]}</button>)}
        </div>
        <canvas ref={plot} className="plot" />
        <p className="legend" aria-live={tab === 'step' ? 'polite' : 'off'}>{legend}</p>
        <div className="tune">
          <p className="note">{t.tuneHint}</p>
          <Slider label={t.kp} value={settings.kp} min={0} max={150} step={1} onChange={kp => change({ kp })} />
          <Slider label={t.ki} value={settings.ki} min={0} max={300} step={5} onChange={ki => change({ ki })} />
          <Slider label={t.kd} value={settings.kd} min={0} max={3} step={0.05} digits={2} onChange={kd => change({ kd })} />
          <Slider label={t.delay} unit={t.ms} value={settings.delay} min={0} max={30} step={1} onChange={delay => change({ delay })} />
          <div className="row">
            <div className="seg" role="group" aria-label={t.filterLabel}>
              <button type="button" aria-pressed={!settings.kalman} onClick={() => change({ kalman: false })}>{t.complementary}</button>
              <button type="button" aria-pressed={settings.kalman} onClick={() => change({ kalman: true })}>{t.kalman}</button>
            </div>
            <button type="button" className="chip" onClick={() => change(DEFAULTS)}>{t.reset}</button>
          </div>
        </div>
      </section>

      <div className="bar">
        <button type="button" role="switch" aria-checked={stab} className="switch" onClick={() => stabilise(!stab)}>
          <span>{t.stabilise}</span><b>{stab ? t.on : t.off}</b>
        </button>
        <button type="button" className="btn" disabled={!stab} title={t.stepTitle} onClick={step}>{t.step}</button>
        <button type="button" className="btn ghost tune-toggle" aria-pressed={tune} onClick={() => setTune(!tune)}>{t.tune}</button>
        <button type="button" className="btn ghost" onClick={() => setAbout(true)}>{t.about}</button>
      </div>
      <footer className="foot">© 2026 Gidion</footer>

      {about && (
        <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="aboutH">
          <div className="sheet-head">
            <h2 id="aboutH">{t.aboutH}</h2>
            <button type="button" className="btn ghost" autoFocus onClick={() => setAbout(false)}>{t.close}</button>
          </div>
          <p>{t.about1}</p>
          <p>{t.about2}</p>
          <p>{t.about3}</p>
          <h3>{t.simH}</h3>
          <ul>{t.sim.map(line => <li key={line}>{line}</li>)}</ul>
          <h3>{t.sensorH}</h3>
          <p className="mono">{mode === 'phone' ? t.sensorLine(diag.rate, diag.sign, diag.map, diag.checked, diag.angle) : t.sensorNone} {t.fps(diag.fps)}</p>
          <label className="check"><input type="checkbox" checked={invert} onChange={e => flip(e.target.checked)} /><span>{t.invert}</span></label>
          <h3>{t.phoneH}</h3>
          <Qr text={pageUrl(lang)} label={t.qrAlt} />
          <p className="note">{t.source}: <a href="firmware/gimbal.c">{t.srcControl}</a> · <a href="firmware/fusion.c">{t.srcFusion}</a> · <a href="sim/plant.c">{t.srcPlant}</a></p>
        </div>
      )}

      {phase !== 'running' && (
        <div className="intro" role="dialog" aria-modal="true" aria-labelledby="introH">
          <div className="card">
            <h1 id="introH">{t.introH}</h1>
            <p>{t.introP}</p>
            <p className="note">{t.introReal}</p>
            {phase === 'loading' ? <p className="note" role="status">{t.loading}</p> : phone ? (
              <>
                <button type="button" className="btn big" autoFocus onClick={() => chooseMode('phone')}>{t.startPhone}</button>
                <button type="button" className="btn ghost big" onClick={() => chooseMode('drag')}>{t.startDrag}</button>
                <p className="note">{t.introAsk}</p>
              </>
            ) : (
              <>
                <div className="scan"><Qr text={pageUrl(lang)} label={t.qrAlt} /><p className="note">{t.introQr}</p></div>
                <button type="button" className="btn big" autoFocus onClick={() => chooseMode('drag')}>{t.startDrag}</button>
                <button type="button" className="btn ghost big" onClick={() => chooseMode('phone')}>{t.startPhone}</button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
