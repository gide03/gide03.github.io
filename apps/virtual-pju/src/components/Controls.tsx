import { useRef } from 'react';
import { clock, num } from '../i18n';
import { useLang } from '../lang';
import { SPEEDS, sim, usePaint } from '../sim';
import { useStore } from '../store';

const put = (e: Element | null, text: string) => { if (e && e.textContent !== text) e.textContent = text; };

/** The line under the map, the time of day, night saving, speed and restart. */
export function Controls() {
  const { lang, t } = useLang();
  const status = useStore(sim.status), speed = useStore(sim.speed), saving = useStore(sim.saving);
  const summary = useRef<HTMLParagraphElement>(null), time = useRef<HTMLOutputElement>(null), hour = useRef<HTMLInputElement>(null);

  // These follow the simulated clock, so they are written straight to the page.
  usePaint(scene => {
    put(summary.current, t.summary(scene.routes, scene.nodes.length - 1, scene.on, num(lang, scene.watts / 1000, 2)));
    const text = clock(scene.minute * 60).slice(0, 5);
    put(time.current, text);
    if (hour.current) {
      hour.current.value = String(scene.minute);
      hour.current.setAttribute('aria-valuetext', text);
    }
  });

  return <>
    {status === 'failed' ? <p className="summary">{t.fail}</p> : <p className="summary" id="summary" ref={summary} />}
    <div className="controls">
      <label className="time"><span>{t.time}</span><output id="clock" ref={time}>17:50</output>
        <input type="range" id="hour" ref={hour} min={0} max={1439} step={1} defaultValue={1070} onChange={e => sim.setTime(Number(e.currentTarget.value))} /></label>
      <div className="saving">
        <label className="check"><input type="checkbox" id="saving" checked={saving.on} onChange={e => sim.setSaving(e.currentTarget.checked)} /><span>{t.saving}</span></label>
        <span id="savingState" className="note" role="status">{saving.sent ? t.savingState(saving.confirmed, saving.poles) : ''}</span>
      </div>
      <div className="row">
        <div className="speeds" id="speeds" role="group" aria-label={t.speed}>
          {SPEEDS.map(s => <button type="button" key={s} aria-pressed={s === speed} onClick={() => sim.setSpeed(s)}>{s ? s + '×' : t.pause}</button>)}
        </div>
        <button type="button" className="btn ghost" id="restart" onClick={() => sim.restart()}>{t.restart}</button>
      </div>
    </div>
  </>;
}
