import { clock } from '../i18n';
import { useLang } from '../lang';
import { sim } from '../sim';
import { useStore } from '../store';

/** What the gateway knows to be wrong. */
export function Alerts() {
  const { t } = useLang();
  const alerts = useStore(sim.alerts);
  const show = (pole: number) => {
    sim.pick(pole);
    document.getElementById('map')?.scrollIntoView({ block:'center' });
  };
  return <section>
    <h2>{t.alertH}</h2>
    <p className="sub">{t.alertP}</p>
    <div id="alerts" aria-live="polite">
      {alerts.length ? alerts.map(a => {
        const [title, text] = t.alerts[a.kind];
        return <div className="alertrow" key={a.pole + '.' + a.kind}>
          <button type="button" className="link" onClick={() => show(a.pole)}>{t.pole(a.pole)}</button>
          <div><strong>{title}</strong><p>{text}</p></div>
          <span className="since">{t.since} {clock(a.at * 3600).slice(0, 5)}</span>
        </div>;
      }) : <p className="note">{t.noAlerts}</p>}
    </div>
  </section>;
}
