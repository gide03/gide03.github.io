// SPDX-License-Identifier: GPL-2.0-only
/* The meter setup tab: edit associations and objects, open and save the meter file. */
import { EXAMPLES, INTS, METHODS, canWrite, expandAccess, type Access, type MeterObject, type Mode, type Model } from '../lib/model';
import { editorGet, newEditor, setRootType, type EditorState } from '../lib/tree';
import { blank, isBox, parseValue } from '../lib/values';
import { exportText, loadModel } from './sim';
import { S, note, t, touch, type NoteKey, type Person, type Text } from './state';

export const keyOf = (o: { class: number; obis: string }) => o.class + '/' + o.obis;
const copy = <X>(x: X): X => JSON.parse(JSON.stringify(x));

// Applies a change to a copy of the current file. Returns false when the result is not valid.
function change(f: (m: Model) => void, done: Text, errors: NoteKey = 'file') {
  try {
    const m = JSON.parse(exportText());
    f(m);
    loadModel(m);
    note('file', done);
    syncText();
    return true;
  } catch (e) {
    const { shown, message } = e as Error & { shown?: boolean };
    note(errors, shown ? null : t => t.badText + message, true);
    return false;
  }
}

/* ---------- Redrawing. The fields keep what is typed, so a redraw fills them from the draft again. ---------- */
function drawPeople() { S.peopleRev++; touch(); }
function drawForm() {
  const o = S.draft;
  if (o && o.data && !o.source && isBox(o.data.type)) S.editor ||= newEditor(t(), o.data);
  delete S.notes.form;
  S.formRev++; touch();
}

/* ---------- Associations ---------- */
// What is typed goes to the row without a redraw.
export function typePerson(i: number, key: 'name' | 'client' | 'password', v: string) {
  const a = S.people[i];
  if (key === 'client') a.client = Number(v); else a[key] = v;
}
export function setPersonAuth(i: number, v: string) { S.people[i].auth = v as Person['auth']; drawPeople(); }
export function removePerson(i: number) { S.people.splice(i, 1); drawPeople(); }
export function addPerson() {
  let c = 1; while (S.people.some(p => p.client === c)) c++;
  S.people.push({ name:'Client ' + c, client:c, auth:'low', password:'12345678' }); drawPeople();
}
export function savePeople() {
  const moved = S.people.filter(p => p.was).map(p => [p.was!, p.client]);
  change(m => {
    m.associations = S.people.map(({ was: _was, ...a }) => a);
    for (const o of m.objects) o.access = Object.fromEntries(moved.filter(([w]) => o.access[w]).map(([w, c]) => [c, o.access[w]]));
  }, t => t.savedAssoc);
}

/* ---------- Objects ---------- */
export function edit(i: number) {
  const o = S.model.objects[i];
  S.draft = copy(o); S.draftKey = keyOf(o); S.typed = S.editor = null;
  drawForm();
}
export function newObject() {
  S.typed = S.editor = null;
  S.draftKey = null;
  const draft: MeterObject = S.draft = { class:1, obis:'', name:'', data:{ type:'uint16', value:0 }, access:{} };
  for (const a of S.model.associations) if (a.auth !== 'none') draft.access[a.client] = expandAccess(draft, 'r');
  drawForm();
}
// Keeps the draft consistent when its class changes.
export function setClass(c: number) {
  const draft = S.draft!;
  draft.class = c;
  const hasData = c === 1 || c === 3;
  if (!hasData) delete draft.data; else if (!draft.data || c === 3 && !INTS[draft.data.type]) draft.data = { type:'uint16', value:0 };
  if (c === 3) { draft.scaler ??= 0; draft.unit ??= ''; } else { delete draft.scaler; delete draft.unit; delete draft.source; delete draft.show; }
  if (c === 70) draft.closed ??= true; else delete draft.closed;
  if (c === 8) draft.timeZone ??= 0; else delete draft.timeZone;
  // Attributes differ per class: who could use the object may now read it, nobody else.
  for (const [k, v] of Object.entries(draft.access)) draft.access[+k] = expandAccess(draft, v.methods.length || Object.keys(v.attributes).length ? 'r' : '');
  S.typed = null; drawForm();
}
function setRight(attributes: Access['attributes'], a: number, mode: string) { if (mode) attributes[a] = mode as Mode; else delete attributes[a]; }
export function setDataType(v: string) {
  const o = S.draft!, data = o.data!;
  if (S.editor && isBox(v)) S.editor = setRootType(S.editor, v); else S.editor = null;
  o.data = { type:v, value:isBox(v) && isBox(data.type) ? data.value : blank(v) };
  S.typed = null; drawForm();
}
export function setSource(v: string) {
  const o = S.draft!;
  if (v) { o.source = v; for (const { attributes } of Object.values(o.access)) if (/w/.test(attributes[2])) setRight(attributes, 2, attributes[2].replace('w', '')); } else delete o.source;
  S.typed = null; drawForm();
}
// What is typed goes to the draft without a redraw.
export function typeDraft(key: 'name' | 'obis' | 'scaler' | 'timeZone' | 'unit', v: string) {
  const o = S.draft!;
  if (key === 'name') o.name = v;
  else if (key === 'obis') o.obis = v.trim();
  else if (key === 'unit') o.unit = v;
  else o[key] = v === '' ? NaN : Number(v);
}
export function typeValue(v: string) { S.typed = v; }
export function checkDraft(key: 'show' | 'closed', on: boolean) { S.draft![key] = on; touch(); }
export function setSetupEditor(state: EditorState) { S.editor = state; touch(); }

/* Rights as a table: a row per attribute and method, a column per association. */
const right = (client: number) => S.draft!.access[client] ||= { attributes:{}, methods:[] };
export function setWhole(client: number, access: Access) { S.draft!.access[client] = copy(access); touch(); }
export function setAttributeRight(client: number, a: number, mode: string) { setRight(right(client).attributes, a, mode); touch(); }
export function setMethodRight(client: number, m: number, on: boolean) {
  const r = right(client);
  r.methods = METHODS[S.draft!.class].filter(x => x === m ? on : r.methods.includes(x));
  touch();
}
// The choices for a whole object: none, read all, and full access when that is more than reading.
export function wholeChoices(o: MeterObject, attributeCount: number): [string, Access][] {
  const full: Access = { attributes:Object.fromEntries(Array.from({ length:attributeCount }, (_, i) => [i + 1, canWrite(o, i + 1) ? 'rw' : 'r'])), methods:[...METHODS[o.class]] };
  const none: Access = { attributes:{}, methods:[] }, readAll = expandAccess(o, 'r');
  return [['none', none], ['read', readAll], ...(JSON.stringify(full) === JSON.stringify(readAll) ? [] : [['full', full] as [string, Access]])];
}
export const sorted = (r: Access): Access => ({ attributes:Object.fromEntries(Object.entries(r.attributes)) as Access['attributes'], methods:[...r.methods].sort() });

export function saveObject() {
  const o = S.draft!, was = S.draftKey;
  const ok = change(m => {
    if (o.data && !o.source) {
      if (S.editor) {
        const r = editorGet(t(), S.editor);
        S.editor = r.state;
        if (!r.ok) throw Object.assign(Error(r.state.problem), { shown:true });
        o.data = r.data;
      } else if (S.typed !== null) o.data = parseValue(o.data.type, S.typed);
    }
    const i = m.objects.findIndex(x => keyOf(x) === was);
    if (i < 0) m.objects.push(o);
    else {
      const old = m.objects[i];
      m.objects[i] = o.source && old.source === o.source ? { ...o, data:{ ...o.data!, value:o.data!.type === old.data!.type ? old.data!.value : 0 } } : o;
    }
    S.draftKey = keyOf(o);
  }, t => t.savedObject(o.name), 'form');
  if (!ok) S.draftKey = was;
}
export function removeObject() {
  const { name } = S.draft!, k = S.draftKey;
  change(m => { m.objects = m.objects.filter(o => keyOf(o) !== k); S.draftKey = null; }, t => t.deleted(name));
}

// Redraws the tab from the current model, keeping the selected object when it still exists.
export function drawSetup() {
  const { model } = S;
  S.people = model.associations.map(a => ({ ...a, was:a.client }));
  const o = model.objects.find(x => keyOf(x) === S.draftKey) || model.objects[0];
  S.draft = copy(o); S.draftKey = keyOf(o); S.typed = S.editor = null;
  drawPeople(); drawForm();
}

/* ---------- File ---------- */
export async function openFile(file: File | undefined) {
  if (!file) return;
  try {
    if (file.size > 1e6) throw Error(t().tooBig);
    let raw;
    try { raw = JSON.parse(await file.text()); } catch { throw Error('it is not valid JSON.'); }
    loadModel(raw);
    const { name } = S.model;
    note('file', t => t.opened(name)); syncText();
  } catch (e) { const { message } = e as Error; note('file', t => t.badFile + message, true); }
}
export function saveFile() {
  const name = (S.model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meter') + '.json';
  const url = URL.createObjectURL(new Blob([exportText()], { type:'application/json' }));
  Object.assign(document.createElement('a'), { href:url, download:name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  note('file', t => t.saved(name));
}
function syncText() { if (S.sourceOpen) { S.sourceText = exportText(); touch(); } }
export function toggleSource(open: boolean) { S.sourceOpen = open; syncText(); }
export function typeSource(v: string) { S.sourceText = v; touch(); }
export function loadExample(name: string) {
  S.draftKey = null; loadModel(EXAMPLES[name]);
  const title = S.model.name;
  note('file', t => t.opened(title)); syncText();
}
export function applyText() {
  try { loadModel(JSON.parse(S.sourceText)); note('file', t => t.applied); }
  catch (e) { const { message } = e as Error; note('file', t => t.badText + message, true); }
}
