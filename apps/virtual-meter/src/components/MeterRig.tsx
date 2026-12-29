// SPDX-License-Identifier: GPL-2.0-only
/* The meter itself: display, reading buttons, phasor diagram, relay button, and the loads. */
import { useEffect, useRef, type CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { pressRelay } from '../meter/client';
import { power, setLoad, setPowerFactor, show } from '../meter/sim';
import { useMeter } from '../meter/snapshot';
import { act } from '../meter/state';

const COLORS = ['--l1', '--l2', '--l3'];

/* ---------- LCD ---------- */
const SEG: Record<string, string> = { 0:'abcdef', 1:'bc', 2:'abged', 3:'abgcd', 4:'fgbc', 5:'afgcd', 6:'afgedc', 7:'abc', 8:'abcdefg', 9:'abcdfg', '-':'g', ' ':'' };
const SHAPE: Record<string, string> = {
  a:'M4 1h14l-3 4H7z', g:'M5 20l2-2h8l2 2-2 2H7z', d:'M7 35h8l3 4H4z',
  f:'M2 3l4 4v9l-3 3-1-1z', b:'M20 3l-4 4v9l3 3 1-1z', e:'M3 21l3 3v9l-4 4V22z', c:'M19 21l-3 3v9l4 4V22z'
};
function Digits({ text }: { text: string }) {
  const cells: { c: string; dot?: boolean }[] = [];
  for (const c of text) if (c === '.') cells[cells.length - 1].dot = true; else cells.push({ c });
  while (cells.length < 8) cells.unshift({ c:' ' });
  return <svg viewBox="0 0 224 42" fill="currentColor">
    {cells.map((d, x) => <g key={x} transform={`translate(${x * 28} 1)`}>
      {Object.keys(SHAPE).map(s => <path key={s} d={SHAPE[s]} opacity={SEG[d.c].includes(s) ? 1 : .07} />)}
      <rect x="22" y="35" width="4" height="4" opacity={d.dot ? 1 : .07} />
    </g>)}
  </svg>;
}
function Phasor({ powerFactor, currents }: { powerFactor: number; currents: number[] }) {
  const phi = Math.acos(powerFactor) * 180 / Math.PI;
  const vec = (key: string, len: number, deg: number, col: string, w: number) => {
    const a = (deg - 90) * Math.PI / 180;
    return <line key={key} x2={(len * Math.cos(a)).toFixed(1)} y2={(len * Math.sin(a)).toFixed(1)} stroke={`var(${col})`} strokeWidth={w} strokeLinecap="round" />;
  };
  return <svg id="phasor" viewBox="-60 -60 120 120" role="img" aria-label="Phasor diagram">
    <circle r="56" fill="none" stroke="var(--case-line)" />
    {[0, 120, 240].map((d, n) => [vec('v' + n, 54, d, COLORS[n], 1.5), currents[n] > .05 && vec('i' + n, 8 + currents[n] * .6, d + phi, COLORS[n], 5)])}
  </svg>;
}
// 1 pulse per Wh, in real time.
function Led() {
  const lamp = useRef<HTMLElement>(null);
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    let wait = 0;
    const timer = setInterval(() => {
      wait += power() * .1 / 3600;
      lamp.current?.classList.toggle('on', wait >= 1 && !calm.matches);
      if (wait >= 1) wait %= 1;
    }, 100);
    return () => clearInterval(timer);
  }, []);
  return <i id="led" ref={lamp} />;
}

export function MeterRig() {
  const { meter, t } = useMeter(), { relay } = meter;
  const onRelay = () => {
    const done = flushSync(() => act(pressRelay));
    if (done) return;
    document.getElementById('lab')?.scrollIntoView();
    document.getElementById('doLogin')?.focus({ preventScroll:true });
  };
  return <div className="rig">
    <div className="meter">
      <div className="lcd">
        <div className="lcd-top"><span id="lcdObis">{meter.obis}</span><span id="lcdRelay">{relay ? relay.closed ? t.isClosed : t.isOpen : ''}</span></div>
        <div className="lcd-main"><div id="digits" aria-hidden="true"><Digits text={meter.digits} /></div><span id="lcdUnit">{meter.unit}</span></div>
        <span className="sr" id="lcdText">{meter.name ? `${meter.name} ${meter.digits} ${meter.unit}` : ''}</span>
      </div>
      <div className="panel">
        <div className="regs" id="regs" role="group" aria-label="Readings">
          {meter.buttons.map(b => <button key={b.index} type="button" aria-pressed={b.on} onClick={() => act(() => show(b.index))}>{b.name}</button>)}
        </div>
        <div className="side">
          <Phasor powerFactor={meter.powerFactor} currents={meter.currents} />
          <span className="led"><Led /><span>1000 imp/kWh</span></span>
        </div>
      </div>
      <button type="button" id="relay" className="relay" hidden={!relay} onClick={onRelay}>
        {relay && (!relay.canSwitch ? t.needLogin : relay.closed ? t.open : t.close)}
      </button>
    </div>
    <div className="loads" id="loads">
      {meter.loads.map((a, n) => <label key={n} style={{ '--p':`var(${COLORS[n]})` } as CSSProperties}>
        <span><b>{'L' + (n + 1)}</b><output>{a + ' A'}</output></span>
        <input type="range" min={0} max={60} value={a} aria-label={`L${n + 1} (A)`} onChange={e => act(() => setLoad(n, +e.target.value))} />
      </label>)}
    </div>
    <label className="pf"><span>{t.page.pf}</span>
      <input type="range" id="pf" min={50} max={100} value={Math.round(meter.powerFactor * 100)} onChange={e => act(() => setPowerFactor(+e.target.value / 100))} />
      <output id="pfOut">{meter.powerFactor.toFixed(2)}</output></label>
    <p className="note">{t.page.simNote}</p>
  </div>;
}
