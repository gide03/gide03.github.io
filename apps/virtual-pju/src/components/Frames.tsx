import { clock, type Dict } from '../i18n';
import { useLang } from '../lang';
import { BEACON, COMMAND, NO_ROUTE, REPORT, sim, type RadioFrame } from '../sim';
import { useStore } from '../store';

function explain(t: Dict, f: RadioFrame, picked: number) {
  const u16 = (n: number) => f.bytes[n] << 8 | f.bytes[n + 1];
  const name = (i: number) => i === 0 ? t.gateway : String(i);
  if (f.type === BEACON) return u16(8) === NO_ROUTE ? t.retract : t.beacon(u16(8), f.bytes[10], name(u16(11)));
  if (f.type === REPORT) return t.report(u16(6), u16(6) === picked, name(f.dst));
  if (f.type === COMMAND) return t.commandFrame(u16(6), name(f.dst));
  return t.ack(name(f.dst));
}
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');

/** The latest radio frames that the selected pole sent. */
export function Frames() {
  const { t } = useLang();
  const picked = useStore(sim.picked), frames = useStore(sim.frames);
  return <section>
    <h2 id="radioH">{t.radio(picked)}</h2>
    <p className="sub">{t.radioP}</p>
    <div id="frames">
      {frames.length ? frames.map(f => <div className="frame" key={f.id}>
        <time>{clock(f.at * 3600)}</time>
        <span>{explain(t, f, picked)}</span>
        <code>{hex(f.bytes)}</code>
      </div>) : <p className="note">{t.noFrames}</p>}
    </div>
  </section>;
}
