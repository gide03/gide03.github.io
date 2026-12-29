// SPDX-License-Identifier: GPL-2.0-only
/* The client tab: log in, then work only with what the meter reports. */
import { TYPES, plain, type Data } from '../lib/model';
import { isBox } from '../lib/values';
import { beginWrite, logout, pickPreset, readAll, readAttribute, runMethod, selectObject, setEditor, setForm, setGuess, submitLogin, submitWrite } from '../meter/client';
import { toggleOutside } from '../meter/external';
import { pretty } from '../meter/format';
import { useMeter, type SessionView, type WriteView } from '../meter/snapshot';
import { act, type SessionObject } from '../meter/state';
import { Field, ObjectButton, Options, Status } from './common';
import { ValueEditor } from './ValueEditor';
import { Wire } from './Wire';

const GUESS_TYPES = Object.keys(TYPES).filter(x => x !== 'null' && x !== 'bit-string').map(x => [x, x] as const);

function Login() {
  const { form, presets, session, ready, t } = useMeter(), p = t.page;
  return <form id="login" className="login" hidden={!!session} onSubmit={e => { e.preventDefault(); act(submitLogin); }}>
    <div className="chips" id="presets" role="group" aria-label="Associations">
      {presets.map((a, i) => <button key={i} type="button" className="chip" aria-pressed={a.on} onClick={() => act(() => pickPreset(i))}>{`${a.name} (${a.client})`}</button>)}
    </div>
    <div className="fields">
      <Field label={p.fClient}><input id="inClient" type="number" min={1} max={127} required value={form.client} onChange={e => act(() => setForm('client', e.target.value))} /></Field>
      <Field label={p.fMode}><select id="inMode" value={form.mode} onChange={e => act(() => setForm('mode', e.target.value))}><option value="hdlc">HDLC</option><option value="wrapper">{p.mWrapper}</option></select></Field>
      <Field label={p.fAuth}><select id="inAuth" value={form.auth} onChange={e => act(() => setForm('auth', e.target.value))}><option value="none">{p.authNone}</option><option value="low">{p.authLow}</option></select></Field>
      <Field label={p.fPass}><input id="inPass" type="text" maxLength={32} autoComplete="off" spellCheck={false} disabled={form.auth === 'none'} value={form.pass} onChange={e => act(() => setForm('pass', e.target.value))} /></Field>
      <button className="btn" id="doLogin" disabled={!ready}>{p.login}</button>
    </div>
  </form>;
}
function SessionBar({ session }: { session: SessionView | null }) {
  const { t } = useMeter();
  return <div id="session" className="session" hidden={!session}>
    <div><strong id="who">{session && t.who(session.name, session.client)}</strong>
      <p id="deal">{session && t.deal(session.frame, session.pdu, ['GET', 'SET', 'ACTION', t.block].filter((_, i) => session.services[i]).join(', '))}</p></div>
    <button type="button" className="btn ghost small" id="doLogout" onClick={() => act(() => logout())}>{t.page.logout}</button>
  </div>;
}
function External() {
  const { bridge, t } = useMeter(), p = t.page;
  return <details id="external">
    <summary>{p.extH}</summary>
    <p>{p.extP}</p>
    <ol>
      <li><span>{p.ext1a} <a href="bridge.js" download>bridge.js</a> {p.ext1}</span> <code>node bridge.js</code></li>
      <li><span>{p.ext2}</span> <button type="button" className="btn small" id="extConnect" onClick={() => act(toggleOutside)}>{bridge ? t.extStop : t.extStart}</button></li>
      <li><span>{p.ext3}</span> <code>127.0.0.1:4059</code>. <span>{p.ext4}</span></li>
    </ol>
    <Status id="extStatus" from="ext" />
  </details>;
}

/* ---------- A value that was read ---------- */
function Tree({ d }: { d: Data }) {
  if (!Array.isArray(d.value)) return <span><code>{String(d.value)}</code> <small>{d.type}</small></span>;
  return <div><small>{`${d.type} (${d.value.length})`}</small><ul>{d.value.map((x: Data, i: number) => <li key={i}><Tree d={x} /></li>)}</ul></div>;
}
function Value({ o, a, d }: { o: SessionObject; a: number; d: Data }) {
  const { t } = useMeter(), text = pretty(t, o, a, d), list = Array.isArray(d.value) && !(o.class === 3 && a === 3);
  const small = list && JSON.stringify(plain(d)).length < 700;
  return <>
    {text !== null && <span>{text}</span>}
    {list && (small ? <Tree d={d} /> : <details><summary>{`${d.type} (${d.value.length})`}</summary><Tree d={d} /></details>)}
  </>;
}

/* ---------- The selected object ---------- */
// The typed text is kept by the input itself. A redraw of the tab, counted in rev, starts it again from the value.
function WriteForm({ o, index, write, rev, drawnAt }: { o: SessionObject; index: number; write: WriteView; rev: number; drawnAt: number }) {
  const { t } = useMeter(), { a, data:d, guess, clock } = write;
  if (!d) return <p className="meta">{t.nothing}</p>;
  const label = `${t.newValue}: ${t.attrs[o.class][a - 1]} (${clock ? 'UTC' : d.type})`, box = isBox(d.type);
  return <form className="write" onSubmit={e => {
    e.preventDefault();
    const input = e.currentTarget.querySelector<HTMLInputElement>('#newValue');
    act(() => submitWrite(index, box || !input ? null : input.value));
  }}>
    {guess && <Field label={t.type}><select value={d.type} onChange={e => act(() => setGuess(index, e.target.value))}><Options list={GUESS_TYPES} /></select></Field>}
    {box ? <><b>{label}</b>{o.editor && <ValueEditor state={o.editor} onChange={s => act(() => setEditor(index, s))} />}</>
      : <><label htmlFor="newValue">{label}</label>
        <input key={rev} id="newValue" defaultValue={clock ? new Date(drawnAt).toISOString().slice(0, 19).replace('T', ' ') : String(d.value)} spellCheck={false} autoComplete="off" /></>}
    <button className="btn small">{t.write}</button>
  </form>;
}
function Attributes({ o, index, write, rev, drawnAt }: { o: SessionObject; index: number; write: WriteView | null; rev: number; drawnAt: number }) {
  const { t } = useMeter(), names = t.attrs[o.class], ids = Object.keys(o.attrs).map(Number), methods = t.methods[o.class];
  const offered = methods ? Object.keys(o.methods).map(Number).filter(m => o.methods[m] & 1 && methods[m]) : [];
  return <>
    <div className="busbar">
      <div><h4>{o.name}</h4><p className="meta">{`${t.classes[o.class]}, ${o.obis}, v${o.version}`}</p></div>
      <button type="button" className="btn small" onClick={() => act(() => readAll(index))}>{t.readAll}</button>
    </div>
    <table className="attrs">
      <thead><tr>{t.cols.map(c => <th key={c} scope="col">{c}</th>)}<td /></tr></thead>
      <tbody>{ids.map(a => <tr key={a}>
        <th scope="row"><span className="no">{a}</span>{names[a - 1] || '?'}</th>
        <td className="acc">{t.access[o.attrs[a]] ?? o.attrs[a]}</td>
        <td className="val">{o.values[a] && <Value o={o} a={a} d={o.values[a]} />}</td>
        <td><div className="chips acts">
          {!!(o.attrs[a] & 1) && <button type="button" className="chip" onClick={() => act(() => readAttribute(index, a))}>{t.read}</button>}
          {!!(o.attrs[a] & 2) && o.class !== 15 && <button type="button" className="chip" aria-pressed={!!write && write.a === a} onClick={() => act(() => beginWrite(index, a))}>{t.write}</button>}
        </div></td>
      </tr>)}</tbody>
    </table>
    {offered.length > 0 && <div className="chips">
      {offered.map(m => <button key={m} type="button" className="btn small ghost" onClick={() => act(() => runMethod(index, m))}>{`${m} ${methods[m]}`}</button>)}
    </div>}
    {write && <WriteForm o={o} index={index} write={write} rev={rev} drawnAt={drawnAt} />}
    <p className={o.answer && o.answer.bad ? 'bad' : 'good'} role="status">{o.answer ? o.answer.text(t) : ''}</p>
  </>;
}

export function ClientTab() {
  const { session:s, tab, clientRev, drawnAt, t } = useMeter(), sel = s && s.objects[s.sel];
  return <div id="paneClient" role="tabpanel" aria-labelledby="tabClient" hidden={tab !== 'Client'}>
    <Login />
    <SessionBar session={s} />
    <Status id="loginStatus" from="login" />
    <External />
    <div className={'browser' + (s ? '' : ' off')}>
      <div className="objects" id="cObjects" role="group" aria-label="COSEM objects">
        {s ? s.objects.map((o, i) => <ObjectButton key={i} name={o.name} obis={o.obis} sub={`${t.classes[o.class]} (${o.class})`} on={i === s.sel} onClick={() => act(() => selectObject(i))} />)
          : <p className="empty">{t.empty}</p>}
      </div>
      <div className="detail" id="cDetail">{s && sel && <Attributes key={s.sel} o={sel} index={s.sel} write={s.write} rev={clientRev} drawnAt={drawnAt} />}</div>
    </div>
    <Wire />
  </div>;
}
