// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* The meter setup tab: edit associations and objects, open and save the meter file. */

let draft = null, draftKey = null, people = null; // object being edited, the one it replaces, association rows
const keyOf = o => o.class + '/' + o.obis;
const copy = x => JSON.parse(JSON.stringify(x));

// Applies a change to a copy of the current file. Returns false when the result is not valid.
function change(f, done) {
  try {
    const m = JSON.parse(exportText());
    f(m);
    useModel(m);
    note('#fileStatus', done);
    syncText();
    return true;
  } catch (e) { note('#fileStatus', () => t().badText + e.message, true); return false; }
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
function edit(o) { draft = copy(o); draftKey = keyOf(o); drawObjects(); drawForm(); }
function drawObjects() {
  const box = $('#sObjects'), top = box.scrollTop;
  box.replaceChildren(...model.objects.map(o => objectButton(o, keyOf(o) === draftKey, `${t().classes[o.class]} (${o.class})${o.source ? ', ' + t().live : ''}`, () => edit(o))));
  box.scrollTop = top;
}
function newObject() {
  draftKey = null;
  draft = { class:1, obis:'', name:'', data:{ type:'uint16', value:0 }, access:Object.fromEntries(model.associations.filter(a => a.auth !== 'none').map(a => [a.client, 'r'])) };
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
  for (const k in draft.access) draft.access[k] = [...draft.access[k]].filter(x => x === 'r' || (x === 'w' ? hasData : c === 70)).join('');
}
const blank = type => INTS[type] || type[0] === 'f' ? 0 : type === 'boolean' ? false : type === 'array' || type === 'structure' ? [] : '';
let typed = null; // text of the value field, checked when the object is saved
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
    rows.push(field(t().type, select(types.map(x => [x, x]), o.data.type, redraw(v => o.data = { type:v, value:blank(v) }))));
  }
  if (o.class === 3) rows.push(
    field(t().scaler, input(o.scaler, v => o.scaler = v === '' ? NaN : Number(v), { type:'number', min:-9, max:9 })),
    field(t().unit, select(Object.keys(UNITS).map(x => [x, x || t().noUnit]), o.unit, v => o.unit = v)),
    field(t().sourceL, select([['', t().fixed], ...SOURCES.map(s => [s, s])], o.source || '', redraw(v => {
      if (v) { o.source = v; for (const k in o.access) o.access[k] = o.access[k].replace('w', ''); } else delete o.source;
    }))));
  const kids = [el('h4', { textContent:draftKey ? o.name : t().newObject }), el('div', { className:'grid' }, ...rows)];
  if (o.data && !o.source) {
    const nested = Array.isArray(o.data.value);
    kids.push(field(t().valueL, el(nested ? 'textarea' : 'input', { value:typed ?? valueText(o.data), spellcheck:false, oninput:e => typed = e.target.value })));
  }
  if (o.class === 3) kids.push(check(t().show, !!o.show, v => o.show = v));
  if (o.class === 70) kids.push(check(t().relayClosed, o.closed, v => o.closed = v));
  const letters = o.class === 70 ? 'rx' : o.data && !o.source ? 'rw' : 'r';
  kids.push(el('fieldset', {}, el('legend', { textContent:t().rights }), ...model.associations.map(a => el('div', { className:'right' }, el('span', { textContent:`${a.name} (${a.client})` }),
    ...[...letters].map(l => check(t()[l], (o.access[a.client] || '').includes(l), on => {
      const have = o.access[a.client] || '';
      o.access[a.client] = [...'rwx'].filter(x => x === l ? on : have.includes(x)).join('');
    }))))));
  kids.push(el('div', { className:'chips' }, el('button', { className:'btn small', textContent:t().saveObject }),
    ...(draftKey ? [el('button', { type:'button', className:'chip', textContent:t().deleteObject, disabled:model.objects.length < 2, onclick:removeObject })] : [])));
  box.replaceChildren(...kids);
}
function saveObject() {
  const o = draft, was = draftKey;
  const ok = change(m => {
    if (o.data && !o.source && typed !== null) {
      try { o.data = parseValue(o.data.type, typed); } catch (e) { throw Error(e.message); }
    }
    const i = m.objects.findIndex(x => keyOf(x) === was);
    if (i < 0) m.objects.push(o);
    else m.objects[i] = o.source && m.objects[i].source === o.source ? { ...o, data:{ ...o.data, value:o.data.type === m.objects[i].data.type ? m.objects[i].data.value : 0 } } : o;
    draftKey = keyOf(o);
  }, () => t().savedObject(o.name));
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
  draft = copy(o); draftKey = keyOf(o); typed = null;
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
