import { useEffect, useRef, useState } from 'react';
import { DICT, firstLang, type Lang } from './i18n';
import { loadBridge } from './bridge';
import { loadIsland } from './island';
import { loadStations, type StationId } from './stations';
import { loadTrain } from './train';
import { createWorld, type View, type World } from './world';

const VIEWS: View[] = ['orbit', 'chase', 'cab'];
const KMH = 10;   // km/h shown for one track unit per second
// Each station stands for one kind of project; a station with a demo links to it.
const STATIONS: { id: StationId; demo?: string }[] = [{ id: 'robotics', demo: '../virtual-gimbal/' }, { id: 'metering', demo: '../virtual-meter/' }, { id: 'blog' }];

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const [phase, setPhase] = useState<'loading' | 'running' | 'failed'>('loading');
  const [kmh, setKmh] = useState(30);
  const [moving, setMoving] = useState(true);
  const [view, setView] = useState<View>('orbit');
  const [night, setNight] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  const canvas = useRef<HTMLCanvasElement>(null);
  const world = useRef<World | null>(null);
  const labels = useRef<Partial<Record<StationId, HTMLElement | null>>>({});
  const t = DICT[lang];

  useEffect(() => {
    let gone = false, made: World | null = null;
    Promise.all([loadTrain(), loadIsland(), loadStations(), loadBridge()]).then(([train, island, stations, bridge]) => {
      if (gone) return;
      made = world.current = createWorld(canvas.current!, { train, island, stations, bridge }, { night, calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches }, id => labels.current[id] ?? null);
      made.setSpeed(moving ? kmh / KMH : 0);
      made.setView(view);
      if (import.meta.env.DEV) Object.assign(window, { world: made });
      setPhase('running');
    }).catch(() => { if (!gone) setPhase('failed'); });
    return () => { gone = true; made?.dispose(); world.current = null; };
    // The world is made once; later changes reach it through the handlers below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem('lang', lang); } catch { /* storage can be blocked */ }
  }, [lang]);

  function drive(nextKmh: number, nextMoving: boolean) {
    setKmh(nextKmh);
    setMoving(nextMoving);
    world.current?.setSpeed(nextMoving ? nextKmh / KMH : 0);
  }
  function look(v: View) {
    setView(v);
    world.current?.setView(v);
  }
  function dusk(on: boolean) {
    setNight(on);
    world.current?.setNight(on);
  }

  return (
    <div className={night ? 'app is-night' : 'app'}>
      <div className="sky day" />
      <div className="sky dark" />
      <canvas ref={canvas} role="img" aria-label={t.stage} />
      <header className="top">
        <h1 className="brand">{t.title}</h1>
        <nav aria-label="Main"><a href="../">{t.back}</a></nav>
        <div className="lang" role="group" aria-label={t.language}>
          <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => setLang('en')}>EN</button>
          <button type="button" aria-pressed={lang === 'id'} aria-label="Bahasa Indonesia" onClick={() => setLang('id')}>ID</button>
        </div>
      </header>
      {phase === 'running' && (
        <nav className="stations" aria-label={t.stations}>
          {STATIONS.map(({ id, demo }) => {
            const inner = <><b>{t.station[id].name}</b><span>{t.station[id].project}{demo ? ' \u2192' : ''}</span></>;
            const keep = (el: HTMLElement | null) => { labels.current[id] = el; };
            return demo ? <a key={id} ref={keep} className="station" href={demo}>{inner}</a> : <div key={id} ref={keep} className="station">{inner}</div>;
          })}
        </nav>
      )}
      {phase !== 'running' && <p className="status" role="status">{phase === 'loading' ? t.loading : t.failed}</p>}
      {phase === 'running' && (
        <section className="panel" aria-label={t.controls}>
          {view === 'orbit' && <p className="hint">{t.hint}</p>}
          <div className="row">
            <button type="button" className="chip go" onClick={() => drive(kmh || 30, !moving)}>{moving ? t.stop : t.go}</button>
            <label className="slider">
              <span>{t.speed}</span>
              <input type="range" min={0} max={80} step={5} value={moving ? kmh : 0} onChange={e => drive(Number(e.target.value), Number(e.target.value) > 0)} />
              <output>{moving ? kmh : 0} {t.kmh}</output>
            </label>
          </div>
          <div className="row">
            <div className="seg" role="group" aria-label={t.view}>
              {VIEWS.map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => look(v)}>{t.views[v]}</button>)}
            </div>
            <button type="button" className="chip" aria-pressed={night} onClick={() => dusk(!night)}>{t.night}</button>
            <button type="button" className="chip" onClick={() => world.current?.whistle()}>{t.whistle}</button>
          </div>
        </section>
      )}
    </div>
  );
}
