// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* The meter setup tab: edit associations and objects, open and save the meter file. */

let draft = null, draftKey = null, people = null; // object being edited, the one it replaces, association rows
const keyOf = o => o.class + '/' + o.obis;
const copy = x => JSON.parse(JSON.stringify(x));

// Applies a change to a copy of the current file. Returns false when the result is not valid.
function change(f, done, errors = '#fileStatus') {
  try {
    const m = JSON.parse(exportText());
    f(m);
    useModel(m);
    note('#fileStatus', done);
    syncText();
    return true;
  } catch (e) { note(errors, e.shown ? null : () => t().badText + e.message, true); return false; }
}

/* ---------- Form helpers ---------- */
const field = (label, input) => el('label', {}, el('span', { textContent:label }), input);
const input = (value, set, props = {}) => el('input', { value, spellcheck:false, autocomplete:'off', oninput:e => set(e.target.value), ...props });
function select(options, value, set) {
  const s = el('select', { onchange:e => set(e.target.value) }, ...options.map(([v, n]) => el('option', { value:v, textContent:n })));
  s.value = value;
  return s;
}
const check = (label, on, set) => el('label', { className:'check' }, el('input', { type:'checkbox', checked:on, onchange:e => set(e.target.checked) }), el('span', { textContent:label }));

/* ---------- Associations ---------- */
function drawPeople() {
  const row = a => el('div', { className:'person' },
    field(t().name, input(a.name, v => a.name = v, { maxLength:40 })),
    field(t().clientL, input(a.client, v => a.client = Number(v), { type:'number', min:1, max:127 })),
    field(t().authL, select([['none', t().authNone], ['low', t().authLow]], a.auth, v => { a.auth = v; drawPeople(); })),
    field(t().passL, input(a.auth === 'low' ? a.password || '' : '', v => a.password = v, { maxLength:32, disabled:a.auth !== 'low', placeholder:a.auth === 'low' ? '' : t().noPass })),
    el('button', { type:'button', className:'chip', textContent:t().deleteObject, disabled:people.length < 2, onclick() { people = people.filter(x => x !== a); drawPeople(); } }));
  $('#assocs').replaceChildren(...people.map(row), el('div', { className:'chips' },
    el('button', { type:'button', className:'btn small', textContent:t().saveAssoc, onclick:savePeople }),
    el('button', { type:'button', className:'chip', textContent:t().addAssoc, disabled:people.length >= 8, onclick() {
      let c = 1; while (people.some(p => p.client === c)) c++;
      people.push({ name:'Client ' + c, client:c, auth:'low', password:'12345678' }); drawPeople();
    } })));
}
function savePeople() {
  const moved = people.filter(p => p.was).map(p => [p.was, p.client]);
  change(m => {
    m.associations = people.map(({ was, ...a }) => a);
    for (const o of m.objects) o.access = Object.fromEntries(moved.filter(([w]) => o.access[w]).map(([w, c]) => [c, o.access[w]]));
  }, () => t().savedAssoc);
}

/* ---------- Objects ---------- */
function edit(o) { draft = copy(o); draftKey = keyOf(o); typed = editor = null; drawObjects(); drawForm(); }
function drawObjects() {
  const box = $('#sObjects'), top = box.scrollTop;
  box.replaceChildren(...model.objects.map(o => objectButton(o, keyOf(o) === draftKey, `${t().classes[o.class]} (${o.class})${o.source ? ', ' + t().live : ''}`, () => edit(o))));
  box.scrollTop = top;
}
function newObject() {
  typed = editor = null;
  draftKey = null;
  draft = { class:1, obis:'', name:'', data:{ type:'uint16', value:0 }, access:{} };
  for (const a of model.associations) if (a.auth !== 'none') draft.access[a.client] = expandAccess(draft, 'r');
  drawObjects(); drawForm();
  $('#sDetail input').focus();
}
// Keeps the draft consistent when its class changes.
function setClass(c) {
  draft.class = c;
  const hasData = c === 1 || c === 3;
  if (!hasData) delete draft.data; else if (!draft.data || c === 3 && !INTS[draft.data.type]) draft.data = { type:'uint16', value:0 };
  if (c === 3) { draft.scaler ??= 0; draft.unit ??= ''; } else for (const k of ['scaler', 'unit', 'source', 'show']) delete draft[k];
  if (c === 70) draft.closed ??= true; else delete draft.closed;
  if (c === 8) draft.timeZone ??= 0; else delete draft.timeZone;
  // Attributes differ per class: who could use the object may now read it, nobody else.
  for (const [k, v] of Object.entries(draft.access)) draft.access[k] = expandAccess(draft, v.methods.length || Object.keys(v.attributes).length ? 'r' : '');
}
function setRight(attributes, a, mode) { if (mode) attributes[a] = mode; else delete attributes[a]; }
/* Rights as a table: a row per attribute and method, a column per association. */
function accessTable(o) {
  const names = t().attrs[o.class], people = model.associations;
  const right = p => o.access[p.client] ||= { attributes:{}, methods:[] };
  const cell = (row, p, options, value, set) => {
    const s = select(options, value, set);
    s.setAttribute('aria-label', `${row}, ${p.name}`);
    s.dataset.right = value;
    return el('td', {}, s);
  };
  const label = { '':t().access[0], r:t().access[1], w:t().access[2], rw:t().access[3] };
  // Rebuilds only this table, so that nothing typed elsewhere in the form is lost.
  const again = f => v => {
    const at = [...wrap.querySelectorAll('select')].indexOf(document.activeElement);
    f(v);
    const next = accessTable(o);
    wrap.replaceWith(next);
    if (at >= 0) next.querySelectorAll('select')[at].focus();
  };
  const row = (no, name, cells) => el('tr', {}, el('th', { scope:'row' }, el('span', { className:'no', textContent:no }), name), ...cells);
  const full = { attributes:Object.fromEntries(names.map((_, i) => [i + 1, canWrite(o, i + 1) ? 'rw' : 'r'])), methods:[...METHODS[o.class]] };
  const none = { attributes:{}, methods:[] }, readAll = expandAccess(o, 'r');
  const whole = [['none', t().access[0], none], ['read', t().readOnly, readAll], ...(sameAccess(full, readAll) ? [] : [['full', t().fullAccess, full]])];
  const wrap = el('div', { className:'matrix' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', { scope:'col', textContent:t().rights }), ...people.map(p => el('th', { scope:'col' }, p.name, el('small', { textContent:` ${p.client}` }))))),
    el('tbody', {},
      row('', t().wholeObject, people.map(p => {
        const now = whole.find(w => sameAccess(w[2], sorted(right(p)))), list = whole.map(w => [w[0], w[1]]);
        return cell(t().wholeObject, p, now ? list : [['custom', t().custom], ...list], now ? now[0] : 'custom', again(v => { const w = whole.find(x => x[0] === v); if (w) o.access[p.client] = copy(w[2]); }));
      })),
      ...names.map((n, i) => row(i + 1, n, people.map(p => cell(n, p, (canWrite(o, i + 1) ? ['', 'r', 'w', 'rw'] : ['', 'r']).map(m => [m, label[m]]), right(p).attributes[i + 1] || '', again(v => setRight(right(p).attributes, i + 1, v)))))),
      ...METHODS[o.class].map(m => row(m, `${t().method}: ${t().methods[o.class][m]}`, people.map(p => cell(t().methods[o.class][m], p, [['', t().access[0]], ['x', t().x]], right(p).methods.includes(m) ? 'x' : '', again(v => {
        const r = right(p); r.methods = METHODS[o.class].filter(x => x === m ? v : r.methods.includes(x));
      }))))))));
  return wrap;
}
const sorted = r => ({ attributes:Object.fromEntries(Object.entries(r.attributes)), methods:[...r.methods].sort() });
const blank = type => INTS[type] || type[0] === 'f' ? 0 : type === 'boolean' ? false : type === 'array' || type === 'structure' ? [] : '';
// The value being edited, checked when the object is saved: typed text for a simple
// value, an editor for an array or structure.
let typed = null, editor = null;
function drawForm() {
  const o = draft, box = $('#sDetail');
  if (!o) { box.replaceChildren(); return; }
  const redraw = f => v => { f(v); typed = null; drawForm(); };
  const rows = [
    field(t().name, input(o.name, v => o.name = v, { maxLength:60 })),
    field(t().clsL, select([1, 3, 8, 70].map(c => [c, `${t().classes[c]} (${c})`]), o.class, redraw(v => setClass(+v)))),
    field(t().obisL, input(o.obis, v => o.obis = v.trim(), { placeholder:'1.0.1.8.0.255' }))
  ];
  if (o.data) {
    const types = Object.keys(TYPES).filter(x => o.class === 3 ? INTS[x] : x !== 'null' && x !== 'bit-string');
    rows.push(field(t().type, select(types.map(x => [x, x]), o.data.type, redraw(v => {
      if (editor && isBox(v)) editor.setType(v); else editor = null;
      o.data = { type:v, value:isBox(v) && isBox(o.data.type) ? o.data.value : blank(v) };
    }))));
  }
  if (o.class === 3) rows.push(
    field(t().scaler, input(o.scaler, v => o.scaler = v === '' ? NaN : Number(v), { type:'number', min:-9, max:9 })),
    field(t().unit, select(Object.keys(UNITS).map(x => [x, x || t().noUnit]), o.unit, v => o.unit = v)),
    field(t().sourceL, select([['', t().fixed], ...SOURCES.map(s => [s, s])], o.source || '', redraw(v => {
      if (v) { o.source = v; for (const { attributes } of Object.values(o.access)) if (/w/.test(attributes[2])) setRight(attributes, 2, attributes[2].replace('w', '')); } else delete o.source;
    }))));
  if (o.class === 8) rows.push(field(t().zone, input(o.timeZone, v => o.timeZone = v === '' ? NaN : Number(v), { type:'number', min:-840, max:840 })));
  const kids = [el('h4', { textContent:draftKey ? o.name : t().newObject }), el('div', { className:'grid' }, ...rows)];
  if (o.data && !o.source) {
    if (isBox(o.data.type)) {
      editor ||= valueEditor(o.data);
      kids.push(el('div', { className:'boxed' }, el('span', { className:'meta', textContent:t().valueL }), editor.el));
    } else kids.push(field(t().valueL, input(typed ?? String(o.data.value), v => typed = v)));
  }
  if (o.class === 3) kids.push(check(t().show, !!o.show, v => o.show = v));
  if (o.class === 70) kids.push(check(t().relayClosed, o.closed, v => o.closed = v));
  kids.push(accessTable(o));
  kids.push(el('div', { className:'chips' }, el('button', { className:'btn small', textContent:t().saveObject }),
    ...(draftKey ? [el('button', { type:'button', className:'chip', textContent:t().deleteObject, disabled:model.objects.length < 2, onclick:removeObject })] : [])));
  kids.push(el('p', { id:'formStatus' }));
  box.replaceChildren(...kids);
}
function saveObject() {
  const o = draft, was = draftKey;
  const ok = change(m => {
    if (o.data && !o.source) {
      if (editor) o.data = editor.get();
      else if (typed !== null) o.data = parseValue(o.data.type, typed);
    }
    const i = m.objects.findIndex(x => keyOf(x) === was);
    if (i < 0) m.objects.push(o);
    else m.objects[i] = o.source && m.objects[i].source === o.source ? { ...o, data:{ ...o.data, value:o.data.type === m.objects[i].data.type ? m.objects[i].data.value : 0 } } : o;
    draftKey = keyOf(o);
  }, () => t().savedObject(o.name), '#formStatus');
  if (!ok) draftKey = was;
}
function removeObject() {
  const { name } = draft, k = draftKey;
  change(m => { m.objects = m.objects.filter(o => keyOf(o) !== k); draftKey = null; }, () => t().deleted(name));
}

// Redraws the tab from the current model, keeping the selected object when it still exists.
function drawSetup() {
  $('#modelName').textContent = model.name;
  people = model.associations.map(a => ({ ...a, was:a.client }));
  const o = model.objects.find(x => keyOf(x) === draftKey) || model.objects[0];
  draft = copy(o); draftKey = keyOf(o); typed = editor = null;
  drawPeople(); drawObjects(); drawForm();
}

/* ---------- File ---------- */
async function openFile(file) {
  if (!file) return;
  try {
    if (file.size > 1e6) throw Error(t().tooBig);
    let raw;
    try { raw = JSON.parse(await file.text()); } catch { throw Error('it is not valid JSON.'); }
    useModel(raw);
    note('#fileStatus', () => t().opened(model.name)); syncText();
  } catch (e) { note('#fileStatus', () => t().badFile + e.message, true); }
}
function saveFile() {
  const name = (model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meter') + '.json';
  const url = URL.createObjectURL(new Blob([exportText()], { type:'application/json' }));
  el('a', { href:url, download:name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  note('#fileStatus', () => t().saved(name));
}
const syncText = () => { if ($('#source').open) $('#sourceText').value = exportText(); };
$('#openFile').onclick = () => $('#fileInput').click();
$('#fileInput').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('#saveFile').onclick = saveFile;
$('#addObject').onclick = newObject;
$('#sDetail').onsubmit = e => { e.preventDefault(); saveObject(); };
document.querySelectorAll('[data-example]').forEach(b => b.onclick = () => { draftKey = null; useModel(EXAMPLES[b.dataset.example]); note('#fileStatus', () => t().opened(model.name)); syncText(); });
$('#source').ontoggle = syncText;
$('#applyText').onclick = () => {
  try { useModel(JSON.parse($('#sourceText').value)); note('#fileStatus', () => t().applied); }
  catch (e) { note('#fileStatus', () => t().badText + e.message, true); }
};
