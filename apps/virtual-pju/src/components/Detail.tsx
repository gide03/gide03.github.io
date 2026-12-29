import { ago, num, type RowKey } from '../i18n';
import { useLang } from '../lang';
import { FAULT_ALARM, KEEP_MODE, SILENT_MS, WAITING, sim } from '../sim';
import { useStore } from '../store';

const ROWS: RowKey[] = ['mode', 'light', 'contactor', 'volt', 'amp', 'watt', 'energy', 'hours', 'signal'];

/** The selected pole: what the gateway knows about it, commands, and things to break. */
export function Detail() {
  const { lang, t } = useLang();
  const detail = useStore(sim.detail);
  if (!detail) return <aside className="card" id="detail" aria-live="off" />;

  const { pole, view:v, route } = detail;
  const name = (i: number) => i === 0 ? t.gateway : String(i);
  const values = v.heard ? [
    v.mode ? t.modeText[v.mode] : v.saving ? t.savingMode : t.modeText[0],
    v.lux >= 65535 ? '> 65 klx' : num(lang, v.lux) + ' lx', v.closed ? t.closed : t.open,
    num(lang, v.volt, 1) + ' V', num(lang, v.amp, 3) + ' A', num(lang, v.watt, 1) + ' W',
    num(lang, v.wh / 1000, 2) + ' kWh', num(lang, v.minutes / 60, 1) + ' h', v.rssi + ' dBm'
  ] : [];
  const late = !!v.heard && v.age > SILENT_MS;
  const mode = v.command === WAITING && v.wanted !== KEEP_MODE ? v.wanted : v.mode;
  const state = t.commandState[v.command];

  return <aside className="card" id="detail" aria-live="off">
    <h3>{t.pole(pole)}</h3>
    <p className={'path' + (!v.powered || !route ? ' alarm' : '')}>{!v.powered ? t.noPower : route ? route.map(name).join(' → ') : t.noRoute}</p>
    <table>
      <tbody>
        {ROWS.map((k, n) => <tr key={k}><th scope="row">{t[k]}</th><td>{values[n] || '–'}</td></tr>)}
      </tbody>
    </table>
    <p className={'note' + (late ? ' alarm' : '')}>{!v.heard ? t.never : late ? t.silent(ago(lang, v.age)) : t.lastReport(ago(lang, v.age))}</p>

    <h4>{t.command}</h4>
    <div className="chips">
      {t.modes.map((label, n) => <button type="button" className="chip mode" key={n} aria-pressed={n === mode} onClick={() => sim.command(n)}>{label}</button>)}
    </div>
    <p className="note state">{typeof state === 'function' ? state(v.tries) : state}</p>

    <h4>{t.breakIt}</h4>
    <div className="chips">
      {[1, 2, 3, 4].map(n => <button type="button" className="chip" key={n} aria-pressed={v.fault === n} onClick={() => sim.toggleFault(n)}>{t.faults[n]}</button>)}
      <button type="button" className="chip" aria-pressed={!v.powered} onClick={() => sim.togglePower()}>{t.cut}</button>
    </div>
    <p className="note hint">{!v.fault || !v.powered ? '' : v.alarms & FAULT_ALARM[v.fault] ? t.found : t.waiting[v.fault]}</p>
    <button type="button" className="btn" disabled={!v.fault && !!v.powered && !v.alarms} onClick={() => sim.repair()}>{t.repair}</button>
  </aside>;
}
