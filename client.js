// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* The client tab: log in, then work only with what the meter reports. */

// session: { client, name, objects, sel } while an association is open. Object names are the
// only thing taken from the meter file, because DLMS itself does not carry them.
let session = null, preset = null, log = [], cur = null, picked = null, expanded = false;
const UNIT_NAMES = Object.fromEntries(Object.entries(UNITS).map(([k, v]) => [v, k]));

const notes = {}; // status lines, redrawn when the language changes
function note(where, f, bad) {
  notes[where] = () => { $(where).textContent = f ? f() : ''; $(where).className = 'status' + (bad ? ' bad' : ''); };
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
function login(client, auth, password) {
  if (!eng) return;
  if (session) logout();
  eng.open(client, auth, password);
  const link = record(() => t().link, eng.link());
  if (link.code) { note('#loginStatus', () => t().noReply(client), true); return; }
  const a = record(() => t().associate, eng.associate());
  if (a.code) {
    const d = diagnostic(a);
    note('#loginStatus', () => t().linkOnly + t().rejected(t().diag[d] || a.error), true);
    eng.disconnect(); // leave the link closed, and keep the rejected AARE in view
    return;
  }
  const known = model.associations.find(x => x.client === client);
  session = { client, name:known ? known.name : '', objects:[], sel:null };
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
  record(() => t().disconnect, eng.disconnect());
  session = null;
  if (!quiet) note('#loginStatus', () => t().loggedOut);
  drawClient(); render();
}
function meterRestarted(first) {
  if (session) note('#loginStatus', () => t().restarted);
  session = null;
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
  else { o.values[a] = decode(x.data); o.answer = null; }
  return x;
}
function write(o, text) {
  try {
    const b = encode(parseValue(o.values[2].type, text));
    if (b.length > 100) throw Error('the new value is larger than 100 bytes');
    const x = record(() => `${t().write}: ${o.name}`, eng.set(o, b), { name:o.name });
    if (x.code) o.answer = { bad:true, text:() => t().refused + x.error };
    else {
      const m = model.objects.find(y => y.class === o.class && y.obis === o.obis);
      if (m) m.data = plain(decode(b)); // so that Save file keeps it
      read(o, 2);
      o.answer = { text:() => t().written };
      drawSetup();
    }
  } catch (e) { o.answer = { bad:true, text:() => t().badText + e.message }; }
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
// Turns what was typed into a value of the given type.
function parseValue(type, text) {
  const value = type === 'string' || type === 'octet-string' ? text : type === 'boolean' ? { true:true, false:false }[text.trim()]
    : INTS[type] ? text.trim() : JSON.parse(text);
  return { type, value };
}
const valueText = d => Array.isArray(d.value) ? JSON.stringify(plain(d).value, null, 1) : String(d.value);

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
  $('#deal').textContent = t().deal(eng.info(0), eng.info(1), ['GET', 'SET', 'ACTION', t().block].filter((_, i) => eng.info(i + 2)).join(', '));
  box.replaceChildren(...s.objects.map(o => objectButton(o, o === s.sel, `${t().classes[o.class]} (${o.class})`, () => { s.sel = o; o.answer = null; drawClient(); })));
  box.scrollTop = top;
  drawAttributes(s.sel, det);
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
      el('td', {}, ...(o.attrs[a] & 1 ? [el('button', { type:'button', className:'chip', textContent:t().read, onclick() { read(o, a); drawClient(); } })] : [])));
  });
  const kids = [
    el('div', { className:'busbar' }, el('div', {}, el('h4', { textContent:o.name }), el('p', { className:'meta', textContent:`${t().classes[o.class]}, ${o.obis}, v${o.version}` })),
      el('button', { type:'button', className:'btn small', textContent:t().readAll, onclick() { for (const a of readable) if (!(o.class === 3 && a === 3 && o.values[3])) read(o, a); drawClient(); } })),
    el('table', { className:'attrs' }, el('thead', {}, el('tr', {}, ...t().cols.map(c => el('th', { scope:'col', textContent:c })), el('td'))), el('tbody', {}, ...rows))
  ];
  const run = Object.keys(o.methods).filter(m => o.methods[m] & 1 && t().methods[o.class]);
  const offered = run.filter(m => t().methods[o.class][m]);
  if (offered.length) kids.push(el('div', { className:'chips' }, ...offered.map(m => el('button', { type:'button', className:'btn small ghost', textContent:`${m} ${t().methods[o.class][m]}`, onclick:() => execute(o, +m) }))));
  if (o.attrs[2] & 2 && o.class !== 15) {
    if (!o.values[2]) kids.push(el('p', { className:'meta', textContent:t().nothing }));
    else {
      const nested = Array.isArray(o.values[2].value), input = el(nested ? 'textarea' : 'input', { value:valueText(o.values[2]), spellcheck:false, id:'newValue' });
      kids.push(el('form', { className:'write', onsubmit(e) { e.preventDefault(); write(o, input.value); } },
        el('label', { htmlFor:'newValue', textContent:`${t().newValue} (${o.values[2].type})` }), input, el('button', { className:'btn small', textContent:t().write })));
    }
  }
  const says = el('p', { className:o.answer && o.answer.bad ? 'bad' : 'good', textContent:o.answer ? o.answer.text() : '' });
  says.setAttribute('role', 'status');
  box.replaceChildren(...kids, says);
}

/* ---------- Frame inspector ---------- */
const FEW = 4;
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
$('#login').onsubmit = e => { e.preventDefault(); login(+$('#inClient').value, $('#inAuth').value, $('#inAuth').value === 'none' ? '' : $('#inPass').value); };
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
