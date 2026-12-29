// SPDX-License-Identifier: GPL-2.0-only
/* The client tab: log in, then work only with what the meter reports. */
import type { Exchange } from '../engine';
import type { Dict } from '../i18n';
import { dissect, type Ctx } from '../lib/frames';
import { MAX_VALUE_BYTES, UNITS, UNIT_NAMES, decode, encode, plain, u, type Association, type Data } from '../lib/model';
import { editorGet, newEditor, type EditorState } from '../lib/tree';
import { blank, dots, fromDateTime, isBox, parseValue } from '../lib/values';
import { human } from './format';
import { drawSetup } from './setup';
import { closed, sample } from './sim';
import { S, note, t, touch, type FrameView, type LogEntry, type SessionObject, type TabName, type Text } from './state';

export const canSwitch = () => !!S.session && !!S.relayObj && S.session.objects.some(o => o.class === 70 && o.obis === S.relayObj!.obis && o.methods[1]);

/* ---------- Log of exchanges ---------- */
export function record(title: Text, x: Exchange, ctx: Ctx = {}): LogEntry {
  const cont: Record<string, boolean> = {};
  const parts = x.frames.map(([dir, b]) => {
    const { fields, seg } = dissect(b, ctx, cont[String(dir)]);
    cont[String(dir)] = seg;
    return { dir, fields };
  });
  const entry: LogEntry = { ...x, title, parts, ctx };
  if (parts.length) { S.log.unshift(entry); S.log = S.log.slice(0, 8); openLog(entry); }
  return entry;
}

/* ---------- Session ---------- */
// Over HDLC a link is opened first. The TCP wrapper starts with the association.
export function login(client: number, auth: string, password: string, wrapper = false) {
  const { eng } = S;
  if (!eng) return;
  if (S.outside.link) { note('login', t => t.extBusy, true); return; }
  if (S.session) logout();
  eng.open(client, auth, password, wrapper);
  const silent = (x: Exchange) => !x.frames.some(f => f[0]);
  if (!wrapper && silent(record(t => t.link, eng.link()))) { note('login', t => t.noReply(client), true); return; }
  const a = record(t => t.associate, eng.associate());
  if (silent(a)) { note('login', t => t.noReply(client), true); return; }
  if (a.code) {
    const d = diagnostic(a);
    note('login', t => (wrapper ? '' : t.linkOnly) + t.rejected(t.diag[d] || a.error), true);
    if (wrapper) eng.unlink(); else eng.disconnect(); // leave the link closed, and keep the rejected AARE in view
    return;
  }
  const known = S.model.associations.find(x => x.client === client);
  const session = S.session = { client, wrapper, name:known ? known.name : '', objects:[] as SessionObject[], sel:null as SessionObject | null };
  const self: SessionObject = { class:15, version:0, obis:'0.0.40.0.0.255', name:t().classes[15], attrs:{}, methods:{}, values:{} };
  const list = record(t => `${t.read}: ${t.attrs[15][1]}`, eng.get(self, 2), self);
  if (list.code) { note('login', t => t.refused + list.error, true); logout(true); return; }
  const data = decode(list.data);
  session.objects = data.value.map(fromList);
  session.objects[0].values[2] = data;
  session.sel = session.objects[0];
  const count = session.objects.length;
  note('login', t => t.loggedIn(count));
  drawClient();
}
// The byte after A3 05 A1/A2 03 02 01 in the AARE says why a login failed.
function diagnostic(x: Exchange) {
  const b = x.frames.at(-1)![1], i = b.findIndex((_, k) => b[k] === 0xA3 && b[k + 1] === 5 && b[k + 4] === 2);
  return i < 0 ? 0 : b[i + 6];
}
// One element of the object list: class, version, logical name, access rights.
function fromList(d: Data): SessionObject {
  const [cls, version, ln, rights] = d.value as Data[], obis = dots(ln.value);
  const modes = (l: Data): Record<number, number> => Object.fromEntries(l.value.map((r: Data) => [r.value[0].value, r.value[1].value]));
  const known = S.model.objects.find(o => o.class === cls.value && o.obis === obis);
  const n = cls.value === 15 && obis.split('.')[4];
  return { class:cls.value, version:version.value, obis, name:known ? known.name : cls.value === 15 ? n === '0' ? t().current : t().classes[15] + ' ' + n : t().unnamed,
    attrs:modes(rights.value[0]), methods:modes(rights.value[1]), values:{} };
}
export function logout(quiet = false) {
  const { eng, session } = S;
  if (!session || !eng) return;
  record(t => t.release, eng.release());
  if (session.wrapper) eng.unlink(); // the client would now close the TCP connection
  else record(t => t.disconnect, eng.disconnect());
  S.session = null;
  if (!quiet) note('login', t => t.loggedOut);
  drawClient();
}
export function meterRestarted(first: boolean) {
  const { model, outside, preset } = S;
  if (S.session) note('login', t => t.restarted);
  S.session = null;
  outside.link = outside.more = false; outside.last = null;
  if (!model.associations.some(a => a === preset)) choose(model.associations.find(a => preset && a.client === preset.client) || model.associations.at(first ? -1 : 0)!);
  S.log = []; S.cur = null;
  drawClient();
}

/* ---------- Requests ---------- */
export function read(o: SessionObject, a: number): LogEntry {
  if (o.class === 3 && a === 2 && !o.values[3] && o.attrs[3] & 1) read(o, 3); // the scaler is needed to show the value
  const s = o.values[3], scale = o.class === 3 && a === 2 && s ? (t: Dict, v: unknown) => t.scaled(v, s.value[0].value, human(s, v)) : null;
  const x = record(t => `${t.read}: ${o.name}, ${t.attrs[o.class][a - 1]}`, S.eng!.get(o, a), { name:o.name, scale });
  if (x.code) o.answer = { bad:true, text:t => t.refused + x.error };
  else { o.values[a] = decode(x.data); o.answer = null; if (a === writing(o)) o.editor = null; }
  return x;
}
// get returns the new value, or throws when what was typed is not valid.
function write(o: SessionObject, a: number, get: () => Data) {
  try {
    const d = get(), b = encode(d);
    if (b.length > MAX_VALUE_BYTES) throw Error(`the new value is larger than ${MAX_VALUE_BYTES} bytes`);
    if (o.class === 3 && a === 3) checkScaler(d);
    if (o.class === 8 && a === 3 && !(Math.abs(d.value) <= 840)) throw Error('the time zone must be -840 to 840 minutes');
    const x = record(t => `${t.write}: ${o.name}, ${t.attrs[o.class][a - 1]}`, S.eng!.set(o, a, b), { name:o.name });
    if (x.code) o.answer = { bad:true, text:t => t.refused + x.error };
    else {
      keep(o, a, plain(decode(b)));
      o.editor = null;
      delete o.values[a];
      if (o.class === 3 && a === 3) { delete o.values[2]; sample(); }
      if (o.attrs[a] & 1) read(o, a);
      o.answer = { text:t => t.written };
      drawSetup();
    }
  } catch (e) {
    const { shown, message } = e as Error & { shown?: boolean };
    o.answer = shown ? null : { bad:true, text:t => t.badText + message };
    if (shown) { touch(); return; } // redrawing would clear what was typed; the editor shows the message itself
  }
  drawClient();
}
export function execute(o: SessionObject, method: number) {
  const x = record(t => `${o.name}: ${t.methods[o.class][method]}`, S.eng!.action(o, method), { name:o.name });
  o.answer = x.code ? { bad:true, text:t => t.refused + x.error } : { text:t => t.done };
  if (S.relayObj) S.relayObj.closed = S.eng!.relay(S.relayObj);
  for (const a in o.values) if (Number(a) > 1) delete o.values[a];
  S.session!.sel = o;
  sample(); drawClient();
}
// The meter file can only hold units it knows.
function checkScaler(d: Data) {
  const [s, unit] = d.value.map((x: Data) => x.value);
  if (d.value.length !== 2 || !Number.isInteger(s) || Math.abs(s) > 9) throw Error('the scaler must be -9 to 9');
  if (UNIT_NAMES[unit] === undefined) throw Error(`unit ${unit} is not one of: ${Object.entries(UNITS).map(([n, c]) => `${c} ${n || '-'}`).join(', ')}`);
}
// Copies a written value to the model, so that Save file keeps it. The clock itself is not saved.
export function keep(o: { class: number; obis: string }, a: number, d: Data) {
  const m = S.model.objects.find(y => y.class === o.class && y.obis === o.obis);
  if (!m) return;
  if (o.class === 3 && a === 3) { m.scaler = d.value[0].value; m.unit = UNIT_NAMES[d.value[1].value]; }
  else if (o.class === 8 && a === 3) m.timeZone = d.value;
  else if (m.data) m.data = d;
}

/* ---------- The form to write an attribute ---------- */
// The attribute being written: the one chosen, or the first that may be written.
export const writing = (o: SessionObject) => o.class === 15 ? 0 : o.edit || Object.keys(o.attrs).map(Number).find(a => o.attrs[a] & 2) || 0;
// A write-only attribute cannot be read first, so its type is the standard one or is chosen by hand.
const STANDARD: Record<string, Data> = { '3/3':{ type:'structure', value:[u('int8', 0), u('enum', 255)] }, '8/2':u('octet-string', ''), '8/3':u('int16', 0) };
// The value that the form starts from, or null when it has to be read first.
export function writeData(o: SessionObject, a: number, make = false): Data | null {
  const readable = o.attrs[a] & 1;
  return o.values[a] || (readable ? null : STANDARD[o.class + '/' + a] || (make ? o.guess ||= u('uint16', 0) : o.guess || null));
}
export const isClock = (o: SessionObject, a: number) => o.class === 8 && a === 2;

/* ---------- Drawing ---------- */
export function choose(a: Association) {
  S.preset = a;
  S.form.client = String(a.client); S.form.auth = a.auth; S.form.pass = a.password || '';
  touch();
}
// Called wherever the client tab has to show something new. It also makes what the write form needs.
export function drawClient() {
  const o = S.session && S.session.sel, a = o ? writing(o) : 0;
  if (o && a) {
    const d = writeData(o, a, true);
    if (d && isBox(d.type)) o.editor ||= newEditor(t(), d);
  }
  S.clientRev++; S.drawnAt = Date.now();
  touch();
}

/* ---------- Frame inspector ---------- */
export const FEW = 4;
export function openLog(x: LogEntry) {
  S.cur = x; S.expanded = false; S.picked = null;
  const parts = x.parts.slice(0, FEW);
  parts.forEach((p, i) => p.fields.forEach((f, j) => { if (f.main) S.picked = [i, j]; }));
  touch();
}

/* ---------- Controls: what the components call ---------- */
const obj = (i: number) => S.session!.objects[i];
export function setForm(key: keyof typeof S.form, v: string) { S.form[key] = v; touch(); }
export function pickPreset(i: number) { choose(S.model.associations[i]); drawClient(); }
export function submitLogin() {
  const f = S.form;
  login(+f.client, f.auth, f.auth === 'none' ? '' : f.pass, f.mode === 'wrapper');
}
export function selectObject(i: number) { const o = obj(i); S.session!.sel = o; o.answer = null; drawClient(); }
export function readAttribute(i: number, a: number) { read(obj(i), a); drawClient(); }
export function readAll(i: number) {
  const o = obj(i);
  for (const a of Object.keys(o.attrs).map(Number).filter(a => o.attrs[a] & 1)) if (!(o.class === 3 && a === 3 && o.values[3])) read(o, a);
  drawClient();
}
export function beginWrite(i: number, a: number) {
  const o = obj(i);
  o.edit = a; o.editor = null; o.answer = null;
  if (!o.values[a] && o.attrs[a] & 1) read(o, a);
  drawClient();
}
export function setGuess(i: number, type: string) { const o = obj(i); o.guess = u(type, blank(type)); o.editor = null; drawClient(); }
export function setEditor(i: number, state: EditorState) { obj(i).editor = state; touch(); }
// typed is the text of the input, or null when the value is in the tree editor.
export function submitWrite(i: number, typed: string | null) {
  const o = obj(i), a = writing(o), d = writeData(o, a);
  if (!d) return;
  write(o, a, () => {
    if (typed !== null) return isClock(o, a) ? fromDateTime(typed) : parseValue(d.type, typed);
    const r = editorGet(t(), o.editor!);
    o.editor = r.state;
    if (!r.ok) throw Object.assign(Error(r.state.problem), { shown:true });
    return r.data;
  });
}
export function runMethod(i: number, method: number) { execute(obj(i), method); }
// The relay button on the meter. Returns false when nobody is logged in who may switch it.
export function pressRelay() {
  if (!canSwitch()) { S.tab = 'Client'; touch(); return false; }
  execute(S.session!.objects.find(o => o.class === 70 && o.obis === S.relayObj!.obis)!, closed() ? 1 : 2);
  return true;
}
export function setTab(name: TabName) { S.tab = name; touch(); }
export function showLog(i: number) { openLog(S.log[i]); }
export function setView(view: FrameView) { S.view = view; touch(); }
export function expandLog() { S.expanded = true; touch(); }
export function pick(i: number, j: number) { S.picked = [i, j]; touch(); }
