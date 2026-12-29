// SPDX-License-Identifier: GPL-2.0-only
/* The frame log: every exchange with the meter, each frame split into labelled fields. */
import { Fragment, useMemo, useState } from 'react';
import { hex } from '../lib/model';
import { toXml } from '../lib/xml';
import { FEW, expandLog, pick, setView, showLog } from '../meter/client';
import { useMeter } from '../meter/snapshot';
import { act, type FrameView, type Part } from '../meter/state';

const traceLine = (p: Part) => `${p.dir ? 'RX' : 'TX'}: ${hex(p.fields.flatMap(f => f.b))}`;
// navigator.clipboard exists only on https and localhost, so there is a fallback.
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
  const box = Object.assign(document.createElement('textarea'), { value:text, readOnly:true, className:'offscreen' }), focus = document.activeElement;
  document.body.append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* reported by the button */ }
  box.remove();
  if (focus instanceof HTMLElement) focus.focus({ preventScroll:true });
  return ok;
}
function CopyButton({ text }: { text: string }) {
  const { t } = useMeter(), [result, setResult] = useState<boolean | null>(null);
  const copy = async () => {
    setResult(await copyText(text));
    setTimeout(() => setResult(null), 1500);
  };
  return <button type="button" className="chip" aria-live="polite" onClick={copy}>{result === null ? t.copy : result ? t.copied : t.copyFail}</button>;
}

export function Wire() {
  const { log, cur: at, picked, expanded, view, t } = useMeter(), cur = at < 0 ? null : log[at];
  const xml = useMemo(() => view === 'xml' && cur ? toXml(cur.frames, cur.ctx || {}, t) : '', [view, cur, t]);
  if (!cur) return <div className="wire" id="wire" hidden />;
  const plain = view !== 'fields', trace = view === 'xml' ? xml : cur.parts.map(traceLine).join('\n');
  const parts = expanded ? cur.parts : cur.parts.slice(0, FEW), hidden = cur.parts.length > parts.length;
  const [head, body] = picked ? cur.parts[picked[0]].fields[picked[1]].d(t) : ['', ''];
  const mode = (label: string, v: FrameView) => <button type="button" className="chip" aria-pressed={view === v} onClick={() => act(() => setView(v))}>{label}</button>;
  return <div className="wire" id="wire">
    <h3>{t.page.wireH}</h3>
    <div className="chips" id="log" role="group" aria-label="Log">
      {log.map((x, i) => <button key={i} type="button" className="chip" aria-pressed={x === cur} onClick={() => act(() => showLog(i))}>{x.title(t) + (x.code ? ` (${t.failed})` : '')}</button>)}
    </div>
    <div className="chips" id="frameMode"><div className="switch">{mode(t.translator, 'fields')}{mode(t.textMode, 'text')}{mode(t.xmlMode, 'xml')}</div>{plain && <CopyButton text={trace} />}</div>
    <div id="frames">
      {plain ? <pre className="trace" key={view} tabIndex={0}>{view === 'xml' ? trace.split(/(<!--[^]*?-->)/).map((s, i) => i % 2 ? <i key={i}>{s}</i> : s) : trace}</pre> : <>
        {parts.map((p, i) => <Fragment key={i}>
          <h4>{p.dir ? t.toClient : t.toMeter}</h4>
          <div className="frame">
            {p.fields.map((f, j) => <button key={j} type="button" className={'k-' + f.k} title={f.d(t)[0]} aria-pressed={!!picked && picked[0] === i && picked[1] === j} onClick={() => act(() => pick(i, j))}>{hex(f.b)}</button>)}
          </div>
        </Fragment>)}
        {hidden && <button type="button" className="chip more" onClick={() => act(expandLog)}>{t.allFrames(cur.parts.length)}</button>}
      </>}
    </div>
    <div className="explain" id="explain" aria-live="polite" hidden={plain}><b>{head}</b><p>{body}</p></div>
    <ul className="legend" id="legend" hidden={plain}>
      <li className="k-link">{t.page.lgLink}</li>
      <li className="k-llc">{t.page.lgLlc}</li>
      <li className="k-apdu">{t.page.lgApdu}</li>
      <li className="k-data">{t.page.lgData}</li>
    </ul>
  </div>;
}
