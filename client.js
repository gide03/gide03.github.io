// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* The client tab: log in, then work only with what the meter reports. */

// session: { client, name, objects, sel } while an association is open. Object names are the
// only thing taken from the meter file, because DLMS itself does not carry them.
let session = null, preset = null, log = [], cur = null, picked = null, expanded = false;
const UNIT_NAMES = Object.fromEntries(Object.entries(UNITS).map(([k, v]) => [v, k]));

const notes = {}; // status lines, redrawn when the language changes
function note(where, f, bad) {
  notes[where] = () => { if (!$(where)) return; $(where).textContent = f ? f() : ''; $(where).className = 'status' + (bad ? ' bad' : ''); };
  notes[where]();
}
const canSwitch = () => !!session && !!relayObj && session.objects.some(o => o.class === 70 && o.obis === relayObj.obis && o.methods[1]);

/* ---------- Log of exchanges ---------- */
function record(title, x, ctx = {}) {
  const cont = {};
  x.title = title;
  x.parts = x.frames.map(([dir, b]) => {
    const { fields, seg } = dissect(b, ctx, cont[dir]);
    cont[dir] = seg;
    return { dir, fields };
  });
  if (x.parts.length) { log.unshift(x); log = log.slice(0, 8); openLog(x); }
  return x;
}

/* ---------- Session ---------- */
// Over HDLC a link is opened first. The TCP wrapper starts with the association.
function login(client, auth, password, wrapper = false) {
  if (!eng) return;
  if (outside.link) { note('#loginStatus', () => t().extBusy, true); return; }
  if (session) logout();
  eng.open(client, auth, password, wrapper);
  const silent = x => !x.frames.some(f => f[0]);
  if (!wrapper && silent(record(() => t().link, eng.link()))) { note('#loginStatus', () => t().noReply(client), true); return; }
  const a = record(() => t().associate, eng.associate());
  if (silent(a)) { note('#loginStatus', () => t().noReply(client), true); return; }
  if (a.code) {
    const d = diagnostic(a);
    note('#loginStatus', () => (wrapper ? '' : t().linkOnly) + t().rejected(t().diag[d] || a.error), true);
    if (wrapper) eng.unlink(); else eng.disconnect(); // leave the link closed, and keep the rejected AARE in view
    return;
  }
  const known = model.associations.find(x => x.client === client);
  session = { client, wrapper, name:known ? known.name : '', objects:[], sel:null };
  const self = { class:15, obis:'0.0.40.0.0.255', name:t().classes[15], attrs:{}, methods:{}, values:{} };
  const list = record(() => `${t().read}: ${t().attrs[15][1]}`, eng.get(self, 2), self);
  if (list.code) { note('#loginStatus', () => t().refused + list.error, true); logout(true); return; }
  const data = decode(list.data);
  session.objects = data.value.map(fromList);
  session.objects[0].values[2] = data;
  session.sel = session.objects[0];
  note('#loginStatus', () => t().loggedIn(session ? session.objects.length : 0));
  drawClient(); render();
}
// The byte after A3 05 A1/A2 03 02 01 in the AARE says why a login failed.
function diagnostic(x) {
  const b = x.frames.at(-1)[1], i = b.findIndex((_, k) => b[k] === 0xA3 && b[k + 1] === 5 && b[k + 4] === 2);
  return i < 0 ? 0 : b[i + 6];
}
// One element of the object list: class, version, logical name, access rights.
function fromList(d) {
  const [cls, version, ln, rights] = d.value, obis = dots(ln.value);
  const modes = l => Object.fromEntries(l.value.map(r => [r.value[0].value, r.value[1].value]));
  const known = model.objects.find(o => o.class === cls.value && o.obis === obis);
  const n = cls.value === 15 && obis.split('.')[4];
  return { class:cls.value, version:version.value, obis, name:known ? known.name : cls.value === 15 ? n === '0' ? t().current : t().classes[15] + ' ' + n : t().unnamed,
    attrs:modes(rights.value[0]), methods:modes(rights.value[1]), values:{} };
}
function logout(quiet) {
  if (!session) return;
  record(() => t().release, eng.release());
  if (session.wrapper) eng.unlink(); // the client would now close the TCP connection
  else record(() => t().disconnect, eng.disconnect());
  session = null;
  if (!quiet) note('#loginStatus', () => t().loggedOut);
  drawClient(); render();
}
function meterRestarted(first) {
  if (session) note('#loginStatus', () => t().restarted);
  session = null;
  outside.link = outside.more = false; outside.last = null;
  if (!model.associations.some(a => a === preset)) choose(model.associations.find(a => preset && a.client === preset.client) || model.associations.at(first ? -1 : 0));
  log = []; cur = null;
  drawClient(); drawFrames();
}

/* ---------- Requests ---------- */
function read(o, a) {
  if (o.class === 3 && a === 2 && !o.values[3] && o.attrs[3] & 1) read(o, 3); // the scaler is needed to show the value
  const s = o.values[3], scale = o.class === 3 && a === 2 && s ? v => t().scaled(v, s.value[0].value, human(o, v)) : null;
  const x = record(() => `${t().read}: ${o.name}, ${t().attrs[o.class][a - 1]}`, eng.get(o, a), { name:o.name, scale });
  if (x.code) o.answer = { bad:true, text:() => t().refused + x.error };
  else { o.values[a] = decode(x.data); o.answer = null; if (a === writing(o)) o.editor = null; }
  return x;
}
// get returns the new value, or throws when what was typed is not valid.
function write(o, a, get) {
  try {
    const d = get(), b = encode(d);
    if (b.length > MAX_VALUE_BYTES) throw Error(`the new value is larger than ${MAX_VALUE_BYTES} bytes`);
    if (o.class === 3 && a === 3) checkScaler(d);
    if (o.class === 8 && a === 3 && !(Math.abs(d.value) <= 840)) throw Error('the time zone must be -840 to 840 minutes');
    const x = record(() => `${t().write}: ${o.name}, ${t().attrs[o.class][a - 1]}`, eng.set(o, a, b), { name:o.name });
    if (x.code) o.answer = { bad:true, text:() => t().refused + x.error };
    else {
      keep(o, a, plain(decode(b)));
      o.editor = null;
      delete o.values[a];
      if (o.class === 3 && a === 3) { delete o.values[2]; sample(); }
      if (o.attrs[a] & 1) read(o, a);
      o.answer = { text:() => t().written };
      render(); drawSetup();
    }
  } catch (e) {
    o.answer = e.shown ? null : { bad:true, text:() => t().badText + e.message };
    if (e.shown) return; // redrawing would clear the editor's message
  }
  drawClient();
}
function execute(o, method) {
  const x = record(() => `${o.name}: ${t().methods[o.class][method]}`, eng.action(o, method), { name:o.name });
  o.answer = x.code ? { bad:true, text:() => t().refused + x.error } : { text:() => t().done };
  if (relayObj) relayObj.closed = eng.relay(relayObj);
  for (const a in o.values) if (a > 1) delete o.values[a];
  session.sel = o;
  sample(); render(); drawClient();
}
// The meter file can only hold units it knows.
function checkScaler(d) {
  const [s, unit] = d.value.map(x => x.value);
  if (d.value.length !== 2 || !Number.isInteger(s) || Math.abs(s) > 9) throw Error('the scaler must be -9 to 9');
  if (UNIT_NAMES[unit] === undefined) throw Error(`unit ${unit} is not one of: ${Object.entries(UNITS).map(([n, c]) => `${c} ${n || '-'}`).join(', ')}`);
}
// Copies a written value to the model, so that Save file keeps it. The clock itself is not saved.
function keep(o, a, d) {
  const m = model.objects.find(y => y.class === o.class && y.obis === o.obis);
  if (!m) return;
  if (o.class === 3 && a === 3) { m.scaler = d.value[0].value; m.unit = UNIT_NAMES[d.value[1].value]; }
  else if (o.class === 8 && a === 3) m.timeZone = d.value;
  else if (m.data) m.data = d;
}
// Turns what was typed into a value of the given type.
function parseValue(type, text) {
  const value = type === 'string' || type === 'octet-string' ? text : type === 'boolean' ? { true:true, false:false }[text.trim()]
    : INTS[type] ? Number.isSafeInteger(Number(text.trim() || NaN)) ? Number(text) : text.trim()
    : type === 'float32' || type === 'float64' ? Number(text.trim() || NaN) : JSON.parse(text);
  return { type, value };
}

/* ---------- Value formatting ---------- */
// Conformance block, first bit first, with the names used in IEC 62056-5-3.
const CONFORMANCE = ['', 'general-protection', 'general-block-transfer', 'read', 'write', 'unconfirmed-write', 'delta-value-encoding', '', 'attribute0-set', 'priority-mgmt', 'attribute0-get',
  'block-transfer-get', 'block-transfer-set', 'block-transfer-action', 'multiple-references', 'information-report', 'data-notification', 'access', 'parameterized-access', 'get', 'set', 'selective-access', 'event-notification', 'action'];
const dots = h => h.split(' ').map(x => parseInt(x, 16)).join('.');
function human(o, raw) {
  const [s, unit] = o.values[3].value.map(x => x.value), name = UNIT_NAMES[unit];
  return (Number(raw) * 10 ** s).toFixed(Math.max(0, -s)) + (name === undefined ? ` (${unit})` : name && ' ' + name);
}
function dateTime(h) { // COSEM date-time: 12 bytes
  const b = h.split(' ').map(x => parseInt(x, 16)), two = n => String(n).padStart(2, '0');
  return b.length === 12 ? `${b[0] << 8 | b[1]}-${two(b[2])}-${two(b[3])} ${two(b[5])}:${two(b[6])}:${two(b[7])} UTC` : h;
}
// "2026-12-28 10:30:00", in UTC, to a COSEM date-time.
function fromDateTime(s) {
  const p = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)( UTC)?$/.exec(s.trim()), n = p ? p.slice(1, 7).map(Number) : [];
  const d = p && new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4], n[5]));
  if (!p || d.toISOString().slice(0, 19) !== `${p[1]}-${p[2]}-${p[3]}T${p[4]}:${p[5]}:${p[6]}` || n[0] < 2000 || n[0] > 2037) throw Error('the time must look like 2026-12-28 10:30:00, from 2000 to 2037');
  return { type:'octet-string', value:hex([n[0] >> 8, n[0] & 255, n[1], n[2], d.getUTCDay() || 7, n[3], n[4], n[5], 0, 0, 0, 0]) };
}
function pretty(o, a, d) {
  if (a === 1) return dots(d.value);
  if (o.class === 3 && a === 2 && o.values[3]) return human(o, d.value);
  if (o.class === 3 && a === 3) return `10^${d.value[0].value}, ${UNIT_NAMES[d.value[1].value] || '-'} (${d.value[1].value})`;
  if (o.class === 8 && a === 2) return dateTime(d.value);
  if (o.class === 15 && a === 2) return t().elements(d.value.length);
  if (o.class === 15 && a === 9) return dots(d.value);
  if (o.class === 15 && a === 3) return t().partners(d.value[0].value, d.value[1].value);
  if (o.class === 15 && a === 4) return t().contexts[d.value.slice(-2)] || d.value;
  if (o.class === 15 && a === 5) return [...d.value[0].value].map((b, i) => b === '1' ? CONFORMANCE[i] : '').filter(Boolean).join(', ');
  if (o.class === 15 && a === 6) return t().mechanisms[d.value.slice(-2)] || d.value;
  if (o.class === 15 && a === 8) return t().assocStates[d.value] || String(d.value);
  if (o.class === 70 && a === 3) return t().relayStates[d.value] || String(d.value);
  return Array.isArray(d.value) ? null : String(d.value);
}
function tree(d) {
  if (!Array.isArray(d.value)) return el('span', {}, el('code', { textContent:String(d.value) }), ' ', el('small', { textContent:d.type }));
  return el('div', {}, el('small', { textContent:`${d.type} (${d.value.length})` }), el('ul', {}, ...d.value.map(x => el('li', {}, tree(x)))));
}

/* ---------- Drawing ---------- */
function choose(a) {
  preset = a;
  $('#inClient').value = a.client; $('#inAuth').value = a.auth; $('#inPass').value = a.password || '';
  $('#inPass').disabled = a.auth === 'none';
}
function objectButton(o, on, sub, onclick) {
  return press(el('button', { type:'button', onclick }, el('b', { textContent:o.name }), el('code', { textContent:o.obis }), el('small', { textContent:sub })), on);
}
function drawClient() {
  const s = session;
  $('#login').hidden = !!s; $('#session').hidden = !s;
  $('#doLogin').disabled = !eng;
  $('#presets').replaceChildren(...model.associations.map(a => press(el('button', { type:'button', className:'chip', textContent:`${a.name} (${a.client})`, onclick() { choose(a); drawClient(); } }), a === preset)));
  const box = $('#cObjects'), det = $('#cDetail'), top = box.scrollTop;
  box.parentElement.classList.toggle('off', !s);
  if (!s) { box.replaceChildren(el('p', { className:'empty', textContent:t().empty })); det.replaceChildren(); return; }
  $('#who').textContent = t().who(s.name, s.client);
  $('#deal').textContent = t().deal(s.wrapper ? 0 : eng.info(0), eng.info(1), ['GET', 'SET', 'ACTION', t().block].filter((_, i) => eng.info(i + 2)).join(', '));
  box.replaceChildren(...s.objects.map(o => objectButton(o, o === s.sel, `${t().classes[o.class]} (${o.class})`, () => { s.sel = o; o.answer = null; drawClient(); })));
  box.scrollTop = top;
  drawAttributes(s.sel, det);
}
// The attribute being written: the one chosen, or the first that may be written.
const writing = o => o.class === 15 ? 0 : o.edit || Object.keys(o.attrs).map(Number).find(a => o.attrs[a] & 2) || 0;
// A write-only attribute cannot be read first, so its type is the standard one or is chosen by hand.
const STANDARD = { '3/3':{ type:'structure', value:[u('int8', 0), u('enum', 255)] }, '8/2':u('octet-string', ''), '8/3':u('int16', 0) };
function writeForm(o, a) {
  const readable = o.attrs[a] & 1, d = o.values[a] || (readable ? null : STANDARD[o.class + '/' + a] || (o.guess ||= u('uint16', 0)));
  if (!d) return el('p', { className:'meta', textContent:t().nothing });
  const clock = o.class === 8 && a === 2;
  const label = `${t().newValue}: ${t().attrs[o.class][a - 1]} (${clock ? 'UTC' : d.type})`, form = el('form', { className:'write' });
  if (d === o.guess) form.append(field(t().type, select(Object.keys(TYPES).filter(x => x !== 'null' && x !== 'bit-string').map(x => [x, x]), d.type, v => { o.guess = u(v, blank(v)); o.editor = null; drawClient(); })));
  let get;
  if (isBox(d.type)) {
    o.editor ||= valueEditor(d);
    o.editor.redraw();
    form.append(el('b', { textContent:label }), o.editor.el);
    get = o.editor.get;
  } else {
    const box = el('input', { value:clock ? new Date().toISOString().slice(0, 19).replace('T', ' ') : String(d.value), spellcheck:false, autocomplete:'off', id:'newValue' });
    form.append(el('label', { htmlFor:'newValue', textContent:label }), box);
    get = () => clock ? fromDateTime(box.value) : parseValue(d.type, box.value);
  }
  form.append(el('button', { className:'btn small', textContent:t().write }));
  form.onsubmit = e => { e.preventDefault(); write(o, a, get); };
  return form;
}
function drawAttributes(o, box) {
  const names = t().attrs[o.class], ids = Object.keys(o.attrs).map(Number);
  const readable = ids.filter(a => o.attrs[a] & 1);
  const rows = ids.map(a => {
    const d = o.values[a], val = el('td', { className:'val' });
    if (d) {
      const p = pretty(o, a, d);
      if (p !== null) val.append(el('span', { textContent:p }));
      if (Array.isArray(d.value) && !(o.class === 3 && a === 3)) {
        const small = JSON.stringify(plain(d)).length < 700;
        val.append(small ? tree(d) : el('details', {}, el('summary', { textContent:`${d.type} (${d.value.length})` }), tree(d)));
      }
    }
    return el('tr', {}, el('th', { scope:'row' }, el('span', { className:'no', textContent:a }), names[a - 1] || '?'),
      el('td', { className:'acc', textContent:t().access[o.attrs[a]] ?? o.attrs[a] }), val,
      el('td', {}, el('div', { className:'chips acts' },
        ...(o.attrs[a] & 1 ? [el('button', { type:'button', className:'chip', textContent:t().read, onclick() { read(o, a); drawClient(); } })] : []),
        ...(o.attrs[a] & 2 && o.class !== 15 ? [press(el('button', { type:'button', className:'chip', textContent:t().write, onclick() {
          o.edit = a; o.editor = null; o.answer = null;
          if (!o.values[a] && o.attrs[a] & 1) read(o, a);
          drawClient();
        } }), writing(o) === a)] : []))));
  });
  const kids = [
    el('div', { className:'busbar' }, el('div', {}, el('h4', { textContent:o.name }), el('p', { className:'meta', textContent:`${t().classes[o.class]}, ${o.obis}, v${o.version}` })),
      el('button', { type:'button', className:'btn small', textContent:t().readAll, onclick() { for (const a of readable) if (!(o.class === 3 && a === 3 && o.values[3])) read(o, a); drawClient(); } })),
    el('table', { className:'attrs' }, el('thead', {}, el('tr', {}, ...t().cols.map(c => el('th', { scope:'col', textContent:c })), el('td'))), el('tbody', {}, ...rows))
  ];
  const run = Object.keys(o.methods).filter(m => o.methods[m] & 1 && t().methods[o.class]);
  const offered = run.filter(m => t().methods[o.class][m]);
  if (offered.length) kids.push(el('div', { className:'chips' }, ...offered.map(m => el('button', { type:'button', className:'btn small ghost', textContent:`${m} ${t().methods[o.class][m]}`, onclick:() => execute(o, +m) }))));
  if (writing(o)) kids.push(writeForm(o, writing(o)));
  const says = el('p', { className:o.answer && o.answer.bad ? 'bad' : 'good', textContent:o.answer ? o.answer.text() : '' });
  says.setAttribute('role', 'status');
  box.replaceChildren(...kids, says);
}

/* ---------- Frame inspector ---------- */
const FEW = 4;
let asText = false; // plain TX and RX lines instead of the translator
const traceLine = p => `${p.dir ? 'RX' : 'TX'}: ${hex(p.fields.flatMap(f => f.b))}`;
// navigator.clipboard exists only on https and localhost, so there is a fallback.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
  const box = el('textarea', { value:text, readOnly:true, className:'offscreen' }), focus = document.activeElement;
  document.body.append(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* reported by the button */ }
  box.remove();
  focus?.focus({ preventScroll:true });
  return ok;
}
function copyButton(label, text) {
  const b = el('button', { type:'button', className:'chip', textContent:label, async onclick() {
    b.textContent = await copyText(text) ? t().copied : t().copyFail;
    setTimeout(() => b.textContent = label, 1500);
  } });
  b.setAttribute('aria-live', 'polite');
  return b;
}
function openLog(x) {
  cur = x; expanded = false; picked = null;
  const parts = x.parts.slice(0, FEW);
  parts.forEach((p, i) => p.fields.forEach((f, j) => { if (f.main) picked = [i, j]; }));
  drawFrames();
}
function drawFrames() {
  $('#wire').hidden = !cur;
  if (!cur) return;
  $('#log').replaceChildren(...log.map(x => press(el('button', { type:'button', className:'chip', textContent:x.title() + (x.code ? ` (${t().failed})` : ''), onclick:() => openLog(x) }), x === cur)));
  const mode = (label, on) => press(el('button', { type:'button', className:'chip', textContent:label, onclick() { asText = on; drawFrames(); } }), asText === on);
  const trace = cur.parts.map(traceLine).join('\n');
  $('#frameMode').replaceChildren(el('div', { className:'switch' }, mode(t().translator, false), mode(t().textMode, true)), ...(asText ? [copyButton(t().copy, trace)] : []));
  $('#explain').hidden = $('#legend').hidden = asText;
  if (asText) { $('#frames').replaceChildren(el('pre', { className:'trace', textContent:trace })); return; }
  const parts = expanded ? cur.parts : cur.parts.slice(0, FEW), hidden = cur.parts.length > parts.length;
  $('#frames').replaceChildren(...parts.flatMap((p, i) => [
    el('h4', { textContent:p.dir ? t().toClient : t().toMeter }),
    el('div', { className:'frame' }, ...p.fields.map((f, j) => press(el('button', { type:'button', className:'k-' + f.k, textContent:hex(f.b), title:f.d()[0], onclick() { picked = [i, j]; mark(); } }), false)))
  ]), ...(hidden ? [el('button', { type:'button', className:'chip more', textContent:t().allFrames(cur.parts.length), onclick() { expanded = true; drawFrames(); } })] : []));
  mark();
}
function mark() {
  document.querySelectorAll('#frames .frame').forEach((fr, i) => [...fr.children].forEach((b, j) => press(b, !!picked && picked[0] === i && picked[1] === j)));
  const [h, p] = picked ? cur.parts[picked[0]].fields[picked[1]].d() : ['', ''];
  $('#explain').replaceChildren(el('b', { textContent:h }), el('p', { textContent:p }));
}

/* ---------- Controls ---------- */
$('#login').onsubmit = e => { e.preventDefault(); login(+$('#inClient').value, $('#inAuth').value, $('#inAuth').value === 'none' ? '' : $('#inPass').value, $('#inMode').value === 'wrapper'); };
$('#inAuth').onchange = e => { $('#inPass').disabled = e.target.value === 'none'; };
$('#doLogout').onclick = () => logout();
function tab(name) {
  for (const n of ['Client', 'Setup']) {
    $('#pane' + n).hidden = n !== name;
    $('#tab' + n).setAttribute('aria-selected', n === name);
    $('#tab' + n).tabIndex = n === name ? 0 : -1;
  }
}
for (const n of ['Client', 'Setup']) {
  $('#tab' + n).onclick = () => tab(n);
  $('#tab' + n).onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const o = n === 'Client' ? 'Setup' : 'Client'; tab(o); $('#tab' + o).focus(); } };
}
