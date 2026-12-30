import { useEffect, useRef, useState } from 'react';
import { DICT, firstLang, type Lang } from './i18n';
import { loadBridge } from './bridge';
import { timeNow, TIMES, type Time } from './daylight';
import { loadIsland } from './island';
import { FRAMES, loadRopeBridge } from './ropebridge';
import { onProgress } from './progress';
import { loadStations, type StationId } from './stations';
import { loadTrain } from './train';
import { createWorld, type View, type World } from './world';

const VIEWS: Exclude<View, 'tour' | 'photos'>[] = ['orbit', 'chase', 'cab'];
const KMH = 10;   // km/h shown for one track unit per second
// The stops of the tour, in the order in which the train reaches them. A station with a page links to it; one without is marked as still being made.
const STATIONS: { id: StationId; demo?: string }[] = [{ id: 'blog', demo: '../blog/' }, { id: 'metering', demo: '../virtual-meter/' }, { id: 'robotics', demo: '../particle-filter/' }];

// The sound is on until the visitor turns it off.
function firstLoud() {
  try { return localStorage.getItem('steam-island-sound') !== 'off'; } catch { return true; }
}

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const [phase, setPhase] = useState<'loading' | 'running' | 'failed'>('loading');
  const [share, setShare] = useState(0);        // of the download
  const [kmh, setKmh] = useState(30);
  const [moving, setMoving] = useState(false);
  const [step, setStep] = useState(0);          // the stop where the train is, or to which it drives
  const [riding, setRiding] = useState(true);    // the page opens with the train on its way to the first stop
  const [view, setView] = useState<View>('tour');
  const [before, setBefore] = useState<View>('tour');   // the view from which the visitor went to the pictures on the rope bridge
  const [shot, setShot] = useState(0);                  // the picture in front of the visitor
  const [clock, setClock] = useState(timeNow);              // the time of the day where the visitor is
  const [chosen, setChosen] = useState<Time | null>(null);  // another one, for this visit only
  const time = chosen ?? clock;
  const [loud, setLoud] = useState(firstLoud);
  const [heard, setHeard] = useState(false);    // the browser lets the page play; most wait for the first click
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLElement>(null);
  const world = useRef<World | null>(null);
  const labels = useRef<Partial<Record<StationId, HTMLElement | null>>>({});
  const t = DICT[lang], tour = view === 'tour', stop = STATIONS[step], next = (step + 1) % STATIONS.length;

  useEffect(() => {
    let gone = false, made: World | null = null;
    onProgress(arrived => { if (!gone) setShare(before => Math.max(before, arrived)); });
    Promise.all([loadTrain(), loadIsland(), loadStations(), loadBridge(), loadRopeBridge()]).then(async ([train, island, stations, bridge, ropeBridge]) => {
      // Making the world keeps the page busy for a moment, so the full bar is painted first.
      await new Promise(done => { setTimeout(done, 80); });
      if (gone) return;
      made = world.current = createWorld(canvas.current!, { train, island, stations, bridge, ropeBridge }, { time, calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches, at: STATIONS[0].id }, id => labels.current[id] ?? null);
      made.setSpeed(moving ? kmh / KMH : 0);
      made.goTo(STATIONS[0].id, () => setRiding(false));
      made.setView(view);
      if (import.meta.env.DEV) Object.assign(window, { world: made });
      await made.ready;
      if (gone) return;
      if (loud) made.setSound(true, () => setHeard(true));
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

  useEffect(() => {
    const look = setInterval(() => setClock(timeNow()), 30000);
    return () => clearInterval(look);
  }, []);
  useEffect(() => { world.current?.setTime(time); }, [time, phase]);

  useEffect(() => {
    try { localStorage.setItem('steam-island-sound', loud ? 'on' : 'off'); } catch { /* storage can be blocked */ }
  }, [loud]);

  // A browser that did not let the page play at once does so from the first click, tap or key. The sound button answers for itself.
  useEffect(() => {
    if (phase !== 'running' || !loud || heard) return;
    const first = (e: Event) => {
      if (!(e.target instanceof Element && e.target.closest('.sound'))) world.current?.setSound(true, () => setHeard(true));
    };
    const kinds = ['pointerup', 'click', 'keydown'];
    for (const kind of kinds) document.addEventListener(kind, first, true);
    return () => { for (const kind of kinds) document.removeEventListener(kind, first, true); };
  }, [phase, loud, heard]);

  // The world keeps the train above the card.
  useEffect(() => {
    const el = card.current;
    if (!el || !tour) return;
    const seen = new ResizeObserver(() => world.current?.setCover(el.offsetHeight));
    seen.observe(el);
    return () => seen.disconnect();
  }, [phase, tour]);

  function rideTo(i: number) {
    setStep(i); setRiding(true); setMoving(false);
    world.current?.goTo(STATIONS[i].id, () => setRiding(false));
  }
  function explore(on: boolean) {
    look(on ? 'orbit' : 'tour');
    if (on) { setRiding(false); drive(kmh || 30, true); } else rideTo(step);
  }
  function drive(nextKmh: number, nextMoving: boolean) {
    setKmh(nextKmh);
    setMoving(nextMoving);
    world.current?.setSpeed(nextMoving ? nextKmh / KMH : 0);
  }
  function look(v: View) {
    setView(v);
    world.current?.setView(v);
  }

  function show(i: number) {
    setShot(i);
    world.current?.setPhoto(i);
  }
  function album() {
    setBefore(view); show(0); look('photos');
  }

  function listen(on: boolean) {
    setLoud(on);
    world.current?.setSound(on, () => setHeard(true));
  }

  const sound = (
    <button type="button" className="chip sound" aria-pressed={loud && heard} onClick={() => listen(!(loud && heard))}>{loud && !heard ? t.tapForSound : t.sound}</button>
  );
  const sky = (
    <select className="chip" aria-label={t.sky} value={chosen ?? ''} onChange={e => setChosen(TIMES.find(x => x === e.target.value) ?? null)}>
      <option value="">{t.auto(t.times[clock])}</option>
      {TIMES.map(x => <option key={x} value={x}>{t.times[x]}</option>)}
    </select>
  );

  const photos = <button type="button" className="chip" aria-label={t.album} onClick={album}>{"\u2665"}<span className="wide"> {t.photos}</span></button>;

  const foot = <footer className="foot">© 2026 Gidion</footer>;

  return (
    <div className={tour ? 'app touring' : 'app'} data-time={time}>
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
      {phase === 'failed' && <p className="status" role="status">{t.failed}</p>}
      {phase === 'loading' && (
        <div className="status loading">
          <p role="status">{share < 1 ? t.loading : t.building}</p>
          <div className={share < 1 ? 'bar' : 'bar last'} role="progressbar" aria-label={t.loading} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
            <i style={{ transform: `scaleX(${share < 1 ? 0.03 + share * 0.82 : 1})` }} />
          </div>
        </div>
      )}
      {phase === 'running' && tour && (
        <section className="panel" ref={card} aria-label={t.tour}>
          <div className="card">
            <ol className="steps" aria-label={t.stations}>
              {STATIONS.map(({ id }, i) => <li key={id} aria-current={i === step ? 'step' : undefined}>{t.station[id].name}</li>)}
            </ol>
            <div aria-live="polite">
              {riding ? <><h2>{t.heading(t.station[stop.id].name)}</h2><p>{t.enjoy}</p></> : <>
                <h2>{t.station[stop.id].title}{!stop.demo && <span className="badge">{t.ongoing}</span>}</h2>
                <p>{t.station[stop.id].about}</p>
              </>}
            </div>
            <div className="actions">
              {!riding && stop.demo && <a className="btn" href={stop.demo}>{stop.id === 'blog' ? t.openBlog : t.openDemo}</a>}
              <button type="button" className="btn main" disabled={riding} onClick={() => rideTo(next)}>{riding ? t.onTheWay : next ? t.next(t.station[STATIONS[next].id].name) : t.again(t.station[STATIONS[0].id].name)}</button>
            </div>
          </div>
          <div className="row">
            {sky}
            {sound}
            {photos}
            <button type="button" className="chip" onClick={() => explore(true)}>{t.explore}</button>
          </div>
          {foot}
        </section>
      )}
      {phase === 'running' && view === 'photos' && (
        <section className="panel" aria-label={t.album}>
          <p className="caption" aria-live="polite">{t.wedding} <span>{shot + 1} / {FRAMES}</span></p>
          <div className="row">
            <button type="button" className="chip" aria-label={t.prevPhoto} disabled={!shot} onClick={() => show(shot - 1)}>{'\u2190'}</button>
            <button type="button" className="chip" aria-label={t.nextPhoto} disabled={shot === FRAMES - 1} onClick={() => show(shot + 1)}>{'\u2192'}</button>
            <button type="button" className="chip" onClick={() => look(before)}>{t.closeAlbum}</button>
          </div>
          {foot}
        </section>
      )}
      {phase === 'running' && !tour && view !== 'photos' && (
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
            {sky}
            {sound}
            <button type="button" className="chip" onClick={() => world.current?.whistle()}>{t.whistle}</button>
            {photos}
            <button type="button" className="chip" onClick={() => explore(false)}>{t.back2tour}</button>
          </div>
          {foot}
        </section>
      )}
    </div>
  );
}
