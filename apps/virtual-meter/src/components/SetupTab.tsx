// SPDX-License-Identifier: GPL-2.0-only
/* The meter setup tab: edit associations and objects, open and save the meter file. */
import { useRef } from 'react';
import { flushSync } from 'react-dom';
import { INTS, METHODS, SOURCES, TYPES, UNITS, canWrite, sameAccess, type Access, type Association, type MeterObject } from '../lib/model';
import { isBox } from '../lib/values';
import {
  addPerson, applyText, checkDraft, edit, newObject, openFile, removeObject, removePerson, saveFile, saveObject, savePeople, setAttributeRight, setClass, setDataType,
  setMethodRight, setPersonAuth, setSetupEditor, setSource, setWhole, sorted, toggleSource, typeDraft, typePerson, typeSource, typeValue, loadExample, wholeChoices
} from '../meter/setup';
import { useMeter } from '../meter/snapshot';
import { act } from '../meter/state';
import { Field, ObjectButton, Options, Status } from './common';
import { ValueEditor } from './ValueEditor';

const plainInput = { spellCheck:false, autoComplete:'off' } as const;
// A number field shows nothing for a number that was cleared.
const shown = (n: number | undefined) => n === undefined || Number.isNaN(n) ? '' : n;

/* ---------- Associations ----------
 * The fields keep what is typed. A redraw, counted in rev, fills them from the rows again. */
function Associations() {
  const { setup:{ people, peopleRev:rev }, t } = useMeter();
  return <div id="assocs">
    {people.map((a, i) => <div className="person" key={i}>
      <Field label={t.name}><input key={rev} {...plainInput} defaultValue={a.name} maxLength={40} onChange={e => typePerson(i, 'name', e.target.value)} /></Field>
      <Field label={t.clientL}><input key={rev} {...plainInput} type="number" min={1} max={127} defaultValue={a.client} onChange={e => typePerson(i, 'client', e.target.value)} /></Field>
      <Field label={t.authL}><select value={a.auth} onChange={e => act(() => setPersonAuth(i, e.target.value))}><option value="none">{t.authNone}</option><option value="low">{t.authLow}</option></select></Field>
      <Field label={t.passL}><input key={rev} {...plainInput} defaultValue={a.auth === 'low' ? a.password || '' : ''} maxLength={32} disabled={a.auth !== 'low'} placeholder={a.auth === 'low' ? '' : t.noPass}
        onChange={e => typePerson(i, 'password', e.target.value)} /></Field>
      <button type="button" className="chip" disabled={people.length < 2} onClick={() => act(() => removePerson(i))}>{t.deleteObject}</button>
    </div>)}
    <div className="chips">
      <button type="button" className="btn small" onClick={() => act(savePeople)}>{t.saveAssoc}</button>
      <button type="button" className="chip" disabled={people.length >= 8} onClick={() => act(addPerson)}>{t.addAssoc}</button>
    </div>
  </div>;
}

/* ---------- Rights as a table: a row per attribute and method, a column per association ---------- */
const NONE: Access = { attributes:{}, methods:[] };
function AccessTable({ o, people }: { o: MeterObject; people: Association[] }) {
  const { t } = useMeter(), names = t.attrs[o.class], methods = METHODS[o.class];
  const right = (p: Association) => o.access[p.client] || NONE;
  const label: Record<string, string> = { '':t.access[0], r:t.access[1], w:t.access[2], rw:t.access[3] };
  const wholeLabel: Record<string, string> = { none:t.access[0], read:t.readOnly, full:t.fullAccess };
  const whole = wholeChoices(o, names.length);
  const cell = (row: string, p: Association, options: (readonly [string, string])[], value: string, set: (v: string) => void) =>
    <td key={p.client}><select aria-label={`${row}, ${p.name}`} data-right={value} value={value} onChange={e => act(() => set(e.target.value))}><Options list={options} /></select></td>;
  return <div className="matrix"><table>
    <thead><tr><th scope="col">{t.rights}</th>{people.map(p => <th key={p.client} scope="col">{p.name}<small>{` ${p.client}`}</small></th>)}</tr></thead>
    <tbody>
      <tr><th scope="row"><span className="no" />{t.wholeObject}</th>{people.map(p => {
        const now = whole.find(w => sameAccess(w[1], sorted(right(p)))), list = whole.map(w => [w[0], wholeLabel[w[0]]] as const);
        return cell(t.wholeObject, p, now ? list : [['custom', t.custom], ...list], now ? now[0] : 'custom', v => { const w = whole.find(x => x[0] === v); if (w) setWhole(p.client, w[1]); });
      })}</tr>
      {names.map((n, i) => <tr key={'a' + i}><th scope="row"><span className="no">{i + 1}</span>{n}</th>
        {people.map(p => cell(n, p, (canWrite(o, i + 1) ? ['', 'r', 'w', 'rw'] : ['', 'r']).map(m => [m, label[m]] as const), right(p).attributes[i + 1] || '', v => setAttributeRight(p.client, i + 1, v)))}</tr>)}
      {methods.map(m => <tr key={'m' + m}><th scope="row"><span className="no">{m}</span>{`${t.method}: ${t.methods[o.class][m]}`}</th>
        {people.map(p => cell(t.methods[o.class][m], p, [['', t.access[0]], ['x', t.x]], right(p).methods.includes(m) ? 'x' : '', v => setMethodRight(p.client, m, !!v)))}</tr>)}
    </tbody>
  </table></div>;
}

/* ---------- The object being edited ---------- */
function ObjectForm() {
  const { setup:{ draft:o, draftKey, typed, editor, formRev:rev, objects, associations }, notes, t } = useMeter(), status = notes.form;
  const saved = objects.find(x => x.key === draftKey); // the heading keeps the saved name while a new one is typed
  const types = Object.keys(TYPES).filter(x => o.class === 3 ? INTS[x] : x !== 'null' && x !== 'bit-string');
  return <form className="detail" id="sDetail" onSubmit={e => { e.preventDefault(); act(saveObject); }}>
    <h4>{saved ? saved.name : t.newObject}</h4>
    <div className="grid">
      <Field label={t.name}><input key={rev} {...plainInput} defaultValue={o.name} maxLength={60} onChange={e => typeDraft('name', e.target.value)} /></Field>
      <Field label={t.clsL}><select value={o.class} onChange={e => act(() => setClass(+e.target.value))}><Options list={[1, 3, 8, 70].map(c => [c, `${t.classes[c]} (${c})`] as const)} /></select></Field>
      <Field label={t.obisL}><input key={rev} {...plainInput} defaultValue={o.obis} placeholder="1.0.1.8.0.255" onChange={e => typeDraft('obis', e.target.value)} /></Field>
      {o.data && <Field label={t.type}><select value={o.data.type} onChange={e => act(() => setDataType(e.target.value))}><Options list={types.map(x => [x, x] as const)} /></select></Field>}
      {o.class === 3 && <>
        <Field label={t.scaler}><input key={rev} {...plainInput} type="number" min={-9} max={9} defaultValue={shown(o.scaler)} onChange={e => typeDraft('scaler', e.target.value)} /></Field>
        <Field label={t.unit}><select defaultValue={o.unit} key={rev} onChange={e => typeDraft('unit', e.target.value)}><Options list={Object.keys(UNITS).map(x => [x, x || t.noUnit] as const)} /></select></Field>
        <Field label={t.sourceL}><select value={o.source || ''} onChange={e => act(() => setSource(e.target.value))}><Options list={[['', t.fixed], ...SOURCES.map(s => [s, s] as const)]} /></select></Field>
      </>}
      {o.class === 8 && <Field label={t.zone}><input key={rev} {...plainInput} type="number" min={-840} max={840} defaultValue={shown(o.timeZone)} onChange={e => typeDraft('timeZone', e.target.value)} /></Field>}
    </div>
    {o.data && !o.source && (isBox(o.data.type)
      ? <div className="boxed"><span className="meta">{t.valueL}</span>{editor && <ValueEditor state={editor} onChange={s => act(() => setSetupEditor(s))} />}</div>
      : <Field label={t.valueL}><input key={rev} {...plainInput} defaultValue={typed ?? String(o.data.value)} onChange={e => typeValue(e.target.value)} /></Field>)}
    {o.class === 3 && <label className="check"><input type="checkbox" checked={!!o.show} onChange={e => act(() => checkDraft('show', e.target.checked))} /><span>{t.show}</span></label>}
    {o.class === 70 && <label className="check"><input type="checkbox" checked={!!o.closed} onChange={e => act(() => checkDraft('closed', e.target.checked))} /><span>{t.relayClosed}</span></label>}
    <AccessTable o={o} people={associations} />
    <div className="chips">
      <button className="btn small">{t.saveObject}</button>
      {draftKey && <button type="button" className="chip" disabled={objects.length < 2} onClick={() => act(removeObject)}>{t.deleteObject}</button>}
    </div>
    <p id="formStatus" className={status ? 'status' + (status.bad ? ' bad' : '') : undefined}>{status && status.f ? status.f(t) : ''}</p>
  </form>;
}

export function SetupTab() {
  const { setup, tab, t } = useMeter(), p = t.page, file = useRef<HTMLInputElement>(null);
  const add = () => {
    flushSync(() => act(newObject));
    document.querySelector<HTMLInputElement>('#sDetail input')?.focus();
  };
  return <div id="paneSetup" role="tabpanel" aria-labelledby="tabSetup" hidden={tab !== 'Setup'}>
    <div className="busbar"><strong id="modelName">{setup.name}</strong>
      <div className="chips"><button type="button" className="btn small" id="openFile" onClick={() => file.current?.click()}>{p.openFile}</button>
        <button type="button" className="btn small ghost" id="saveFile" onClick={() => act(saveFile)}>{p.saveFile}</button></div>
      <input type="file" id="fileInput" accept=".json,application/json" hidden ref={file} onChange={e => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
    <p className="meta">{p.setupP}</p>
    <Status id="fileStatus" from="file" />
    <h3>{p.assocH}</h3>
    <Associations />
    <h3>{p.objH}</h3>
    <div className="browser"><div><div className="objects" id="sObjects" role="group" aria-label="COSEM objects">
      {setup.objects.map((o, i) => <ObjectButton key={o.key} name={o.name} obis={o.obis} sub={`${t.classes[o.class]} (${o.class})${o.live ? ', ' + t.live : ''}`} on={o.key === setup.draftKey} onClick={() => act(() => edit(i))} />)}
    </div>
      <button type="button" className="add" id="addObject" onClick={add}>{p.addObject}</button></div>
      <ObjectForm /></div>
    <div className="chips examples"><span>{p.examples}</span>
      <button type="button" className="chip" onClick={() => act(() => loadExample('three'))}>{p.exThree}</button>
      <button type="button" className="chip" onClick={() => act(() => loadExample('single'))}>{p.exSingle}</button></div>
    <details id="source" onToggle={e => { const { open } = e.currentTarget; act(() => toggleSource(open)); }}><summary>{p.editText}</summary>
      <textarea id="sourceText" spellCheck={false} aria-label="JSON" value={setup.sourceText} onChange={e => act(() => typeSource(e.target.value))} />
      <button type="button" className="btn small" id="applyText" onClick={() => act(applyText)}>{p.apply}</button></details>
  </div>;
}
