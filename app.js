// SPDX-License-Identifier: GPL-2.0-only
'use strict';
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const press = (e, on) => { e.setAttribute('aria-pressed', on); return e; };

let model, eng, relayObj, shown = null, picked = null, selected = null, answer = null;

/* ---------- Load simulation: the analogue side of the meter ---------- */
const COLORS = ['--l1', '--l2', '--l3'];
const sim = { set:[0, 0, 0], pf:1, wh:0, v:[230, 230, 230], i:[0, 0, 0], f:50, p:0 };
const wob = a => (Math.random() - .5) * a;
const closed = () => !relayObj || relayObj.closed;
function sample() {
  sim.f = 50 + wob(.06);
  for (let n = 0; n < 3; n++) {
    sim.i[n] = closed() ? sim.set[n] * (1 + wob(.01)) : 0;
    sim.v[n] = 231 - sim.i[n] * .08 + wob(.6);
  }
  sim.p = sim.v.reduce((s, v, n) => s + v * sim.i[n] * sim.pf, 0);
  for (const o of model.objects) if (o.source) {
    const [size, signed] = INTS[o.data.type], max = 2 ** (8 * size - (signed ? 1 : 0)) - 1;
    o.data.value = Math.min(max, Math.round(live(o.source) / 10 ** o.scaler));
    if (eng) eng.push(o);
  }
}
function live(s) {
  const n = s.slice(-1) - 1;
  return s === 'energy' ? sim.wh : s === 'power' ? sim.p : s === 'frequency' ? sim.f : s === 'powerFactor' ? sim.pf : s[0] === 'v' ? sim.v[n] : sim.i[n];
}

/* ---------- Gurux engine (engine.js, built from engine/meter.c) ---------- */
async function startEngine() {
  let frames = [];
  const M = await createEngine({ onFrame:(fromMeter, b) => frames.push([fromMeter, b]) });
  const bytes = (b, f) => { const p = M._malloc(b.length || 1); M.HEAPU8.set(b, p); try { return f(p, b.length); } finally { M._free(p); } };
  const ok = c => { if (c) throw Error(M.UTF8ToString(M._error_text(c))); };
  const run = f => { frames = []; const code = f(); return { frames, code, error:code ? M.UTF8ToString(M._error_text(code)) : '', data:code ? [] : Array.from(M.HEAPU8.subarray(M._result_data(), M._result_data() + M._result_size())) }; };
  const at = (o, f) => bytes(parseObis(o.obis), f);
  const push = o => at(o, ln => bytes(encode(o.data), (p, n) => ok(M._meter_set(o.class, ln, p, n))));
  return {
    push,
    load(m) {
      const pw = M.stringToNewUTF8(m.association.password);
      try { ok(M._meter_reset(m.association.client, pw)); } finally { M._free(pw); }
      for (const o of m.objects) {
        ok(at(o, ln => M._meter_add(o.class, ln, o.scaler || 0, UNITS[o.unit] ?? 255, o.access === 'rw' ? 1 : 0)));
        if (o.data) push(o);
        if (o.class === 70) ok(at(o, ln => M._meter_setRelay(ln, o.closed ? 1 : 0)));
      }
      ok(M._meter_start());
    },
    connect:() => run(() => M._client_connect()),
    get:(o, a) => run(() => at(o, ln => M._client_get(o.class, ln, a))),
    set:(o, b) => run(() => at(o, ln => bytes(b, (p, n) => M._client_set(o.class, ln, 2, p, n)))),
    action:(o, m) => run(() => at(o, ln => M._client_action(o.class, ln, m))),
    relay:o => at(o, ln => M._meter_relay(ln)) === 1
  };
}

/* ---------- Requests, each kept in the log ---------- */
let log = [];
function record(title, x, o = {}, attribute) {
  const cont = {};
  const ctx = { name:o.name, scale:o.class === 3 && attribute === 2 ? v => t().scaled(v, o.scaler, human(o, v)) : null };
  x.title = title;
  if (attribute && title().startsWith(t().read)) x.again = () => readObject(o, attribute);
  x.parts = x.frames.map(([dir, b]) => {
    const { fields, seg } = dissect(b, ctx, cont[dir]);
    cont[dir] = seg;
    return { dir, fields };
  });
  log.unshift(x); log = log.slice(0, 8);
  openLog(x);
  return x;
}
const attrName = (o, a) => t().attrs[o.class][a - 1];
function readObject(o, a) {
  const x = record(() => `${t().read}: ${o.name}, ${attrName(o, a)}`, eng.get(o, a), o, a);
  if (selected === o) { answer = { a, x }; drawDetail(); }
}
function setRelay(o, close) {
  const x = record(() => close ? t().close : t().open, eng.action(o, close ? 2 : 1), o);
  o.closed = eng.relay(o);
  sample(); render();
  if (selected === o) { answer = { x, text:() => x.code ? t().refused + x.error : o.closed ? t().isClosed : t().isOpen }; drawDetail(); }
}
function writeObject(o, text) {
  let d, b;
  try {
    const type = o.data.type;
    const value = type === 'string' || type === 'octet-string' ? text : type === 'boolean' ? { true:true, false:false }[text.trim()] : INTS[type] ? text.trim() : JSON.parse(text);
    d = { type, value };
    b = encode(d);
    if (b.length > 100) throw Error('the new value is larger than 100 bytes');
  } catch (e) { answer = { bad:true, text:() => t().badText + e.message }; drawDetail(); return; }
  const x = record(() => `${t().write}: ${o.name}`, eng.set(o, b), o, 2);
  if (!x.code) o.data = plain(decode(b));
  answer = { x, bad:!!x.code, text:() => x.code ? t().refused + x.error : t().written };
  drawDetail(); drawObjects();
}

/* ---------- Value formatting ---------- */
function human(o, raw) {
  return (Number(raw) * 10 ** o.scaler).toFixed(Math.max(0, -o.scaler)) + (o.unit && ' ' + o.unit);
}
function dateTime(h) { // COSEM date-time: 12 bytes
  const b = h.split(' ').map(x => parseInt(x, 16)), two = n => String(n).padStart(2, '0');
  return b.length === 12 ? `${b[0] << 8 | b[1]}-${two(b[2])}-${two(b[3])} ${two(b[5])}:${two(b[6])}:${two(b[7])} UTC` : h;
}
function pretty(o, a, d) {
  if (a === 1) return d.value.split(' ').map(x => parseInt(x, 16)).join('.');
  if (o.class === 3 && a === 2) return human(o, d.value);
  if (o.class === 3 && a === 3) return `10^${d.value[0].value}, ${o.unit || '-'} (${d.value[1].value})`;
  if (o.class === 8 && a === 2) return dateTime(d.value);
  return null;
}
function tree(d) {
  if (!Array.isArray(d.value)) return el('span', {}, el('code', { textContent:String(d.value) }), ' ', el('small', { textContent:d.type }));
  return el('div', {}, el('small', { textContent:`${d.type} (${d.value.length})` }), el('ul', {}, ...d.value.map(x => el('li', {}, tree(x)))));
}

/* ---------- LCD ---------- */
const SEG = { 0:'abcdef',1:'bc',2:'abged',3:'abgcd',4:'fgbc',5:'afgcd',6:'afgedc',7:'abc',8:'abcdefg',9:'abcdfg','-':'g',' ':'' };
const SHAPE = {
  a:'M4 1h14l-3 4H7z', g:'M5 20l2-2h8l2 2-2 2H7z', d:'M7 35h8l3 4H4z',
  f:'M2 3l4 4v9l-3 3-1-1z', b:'M20 3l-4 4v9l3 3 1-1z', e:'M3 21l3 3v9l-4 4V22z', c:'M19 21l-3 3v9l4 4V22z'
};
function lcdText(o) {
  if (!o) return ['--------', ''];
  const kilo = o.unit === 'Wh' || o.unit === 'W', v = Number(o.data.value) * 10 ** (o.scaler - (kilo ? 3 : 0));
  let dec = o.unit === 'Wh' ? 2 : kilo ? 3 : Math.max(0, -o.scaler), s = v.toFixed(dec);
  while (s.replace('.', '').length > 8 && dec > 0) s = v.toFixed(--dec);
  return [s.replace('.', '').length > 8 || /e/.test(s) ? '--------' : s, kilo ? 'k' + o.unit : o.unit];
}
function drawDigits(str) {
  const cells = [];
  for (const c of str) c === '.' ? cells[cells.length - 1].dot = true : cells.push({ c });
  while (cells.length < 8) cells.unshift({ c:' ' });
  $('#digits').innerHTML = '<svg viewBox="0 0 224 42" fill="currentColor">' + cells.map((d, x) =>
    `<g transform="translate(${x * 28} 1)">` + Object.keys(SHAPE).map(s =>
      `<path d="${SHAPE[s]}" opacity="${SEG[d.c].includes(s) ? 1 : .07}"/>`).join('') +
    `<rect x="22" y="35" width="4" height="4" opacity="${d.dot ? 1 : .07}"/></g>`).join('') + '</svg>';
}
function drawPhasor() {
  const phi = Math.acos(sim.pf) * 180 / Math.PI;
  const vec = (len, deg, col, w) => {
    const a = (deg - 90) * Math.PI / 180;
    return `<line x2="${(len * Math.cos(a)).toFixed(1)}" y2="${(len * Math.sin(a)).toFixed(1)}" stroke="var(${col})" stroke-width="${w}" stroke-linecap="round"/>`;
  };
  $('#phasor').innerHTML = '<circle r="56" fill="none" stroke="var(--case-line)"/>' +
    [0, 120, 240].map((d, n) => vec(54, d, COLORS[n], 1.5) + (sim.i[n] > .05 ? vec(8 + sim.i[n] * .6, d + phi, COLORS[n], 5) : '')).join('');
}
function render() {
  const [val, unit] = lcdText(shown);
  drawDigits(val); drawPhasor();
  $('#lcdUnit').textContent = unit;
  $('#lcdObis').textContent = shown ? shown.obis : '';
  $('#lcdText').textContent = shown ? `${shown.name} ${val} ${unit}` : '';
  $('#lcdRelay').textContent = relayObj ? relayObj.closed ? t().isClosed : t().isOpen : '';
  $('#relay').hidden = !relayObj;
  $('#relay').textContent = closed() ? t().open : t().close;
}
function drawRegs() {
  const regs = model.objects.filter(o => o.class === 3), list = (regs.some(o => o.show) ? regs.filter(o => o.show) : regs).slice(0, 6);
  if (!list.includes(shown)) shown = list[0] || null;
  $('#regs').replaceChildren(...list.map(o => press(el('button', { type:'button', textContent:o.name, disabled:!eng, onclick() {
    shown = o; drawRegs(); render(); readObject(o, 2);
  } }), o === shown)));
  $('#relay').disabled = !eng;
}

/* ---------- Object browser and file ---------- */
function drawObjects() {
  $('#modelName').textContent = model.name;
  $('#objects').replaceChildren(...model.objects.map(o => press(el('button', { type:'button', onclick() { selected = o; answer = null; drawObjects(); drawDetail(); } },
    el('b', { textContent:o.name }), el('code', { textContent:o.obis }),
    el('small', { textContent:t().classes[o.class] + (o.source ? ', ' + t().live : o.access === 'rw' ? ', ' + t().writable : '') })), o === selected)));
}
function drawDetail() {
  const o = selected, box = $('#detail');
  if (!o) { box.replaceChildren(); return; }
  const attrs = t().attrs[o.class].map((n, i) => el('button', { type:'button', className:'chip', disabled:!eng, textContent:`${i + 1} ${n}`, onclick:() => readObject(o, i + 1) }));
  const kids = [el('h3', { textContent:o.name }), el('p', { className:'meta', textContent:`${t().classes[o.class]} (${o.class}), ${o.obis}` }), el('div', { className:'chips' }, ...attrs)];
  if (o.class === 70) kids.push(el('button', { type:'button', className:'btn small', disabled:!eng, textContent:o.closed ? t().open : t().close, onclick:() => setRelay(o, !o.closed) }));
  const out = el('div', { className:'answer' });
  out.setAttribute('role', 'status');
  if (!answer) out.append(el('p', { className:'meta', textContent:t().pickAttr }));
  else if (answer.text) out.append(el('p', { textContent:answer.text(), className:answer.bad ? 'bad' : '' }));
  else if (answer.x.code) out.append(el('p', { className:'bad', textContent:t().refused + answer.x.error }));
  else {
    const d = decode(answer.x.data), p = pretty(o, answer.a, d);
    out.append(el('p', {}, el('b', { textContent:attrName(o, answer.a) }), p ? ': ' + p : ''), tree(d));
  }
  if (answer && answer.x) out.append(el('a', { href:'#wire', textContent:t().seeFrames }));
  kids.push(out);
  if (o.access === 'rw') {
    const nested = Array.isArray(o.data.value);
    const input = el(nested ? 'textarea' : 'input', { value:nested ? JSON.stringify(o.data.value, null, 1) : String(o.data.value), spellcheck:false, id:'newValue' });
    kids.push(el('form', { className:'write', onsubmit(e) { e.preventDefault(); writeObject(o, input.value); } },
      el('label', { htmlFor:'newValue', textContent:`${t().newValue} (${o.data.type})` }), input, el('button', { className:'btn small', disabled:!eng, textContent:t().write })));
  }
  box.replaceChildren(...kids);
}
let say = null;
function status(f, bad) { say = f && [f, bad]; $('#fileStatus').textContent = f ? f() : ''; $('#fileStatus').className = bad ? 'bad' : ''; }

function exportText() {
  sample();
  const m = { ...model, simulation:{ loads:[...sim.set], powerFactor:sim.pf } };
  const { format, version, name, association, simulation, objects } = m;
  return JSON.stringify({ format, version, name, association, simulation, objects }, null, 2);
}
// Checks and loads a model. Nothing changes when the model is rejected.
function useModel(raw) {
  const m = checkModel(raw), before = model;
  if (eng) try { eng.load(m); } catch (e) { if (before) eng.load(before); throw e; }
  model = m;
  relayObj = m.objects.find(o => o.class === 70);
  const e = m.objects.find(o => o.source === 'energy');
  sim.wh = e ? Number(e.data.value) * 10 ** e.scaler : 0;
  const s = m.simulation || { loads:[10, 10, 10], powerFactor:.95 };
  sim.set = [...s.loads]; sim.pf = s.powerFactor;
  shown = null; answer = null; log = [];
  selected = m.objects.find(o => Array.isArray(o.data && o.data.value)) || m.objects[0];
  drawLoads(); sample(); drawRegs(); render(); drawObjects(); drawDetail();
  const list = $('#objects'), row = list.children[m.objects.indexOf(selected)];
  list.scrollTop = row.offsetTop - list.offsetTop;
  if (eng) { record(() => t().connect, eng.connect()); if (shown) readObject(shown, 2); }
}
async function openFile(file) {
  if (!file) return;
  try {
    if (file.size > 1e6) throw Error(t().tooBig);
    let raw;
    try { raw = JSON.parse(await file.text()); } catch { throw Error('it is not valid JSON.'); }
    useModel(raw);
    status(() => t().opened(model.name)); syncText();
  } catch (e) { status(() => t().badFile + e.message, true); }
}
function saveFile() {
  const name = (model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'meter') + '.json';
  const url = URL.createObjectURL(new Blob([exportText()], { type:'application/json' }));
  el('a', { href:url, download:name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(() => t().saved(name));
}
const syncText = () => { if ($('#source').open) $('#sourceText').value = exportText(); };
$('#openFile').onclick = () => $('#fileInput').click();
$('#fileInput').onchange = e => { openFile(e.target.files[0]); e.target.value = ''; };
$('#saveFile').onclick = saveFile;
document.querySelectorAll('[data-example]').forEach(b => b.onclick = () => { useModel(EXAMPLES[b.dataset.example]); status(() => t().opened(model.name)); syncText(); });
$('#source').ontoggle = syncText;
$('#applyText').onclick = () => {
  try {
    let raw;
    try { raw = JSON.parse($('#sourceText').value); } catch (e) { throw Error(e.message); }
    useModel(raw); status(() => t().applied);
  } catch (e) { status(() => t().badText + e.message, true); }
};

/* ---------- Frame inspector ---------- */
let cur = null;
function openLog(x) {
  cur = x;
  picked = null;
  x.parts.forEach((p, i) => p.fields.forEach((f, j) => { if (f.main) picked = [i, j]; }));
  drawFrames();
}
function drawFrames() {
  if (!cur) return;
  $('#svc').textContent = cur.title();
  $('#log').replaceChildren(...log.map(x => press(el('button', { type:'button', className:'chip', textContent:x.title() + (x.code ? ` (${t().failed})` : ''), onclick:() => openLog(x) }), x === cur)));
  $('#frames').replaceChildren(...cur.parts.flatMap((p, i) => [
    el('h3', { textContent:p.dir ? t().toClient : t().toMeter }),
    el('div', { className:'frame' }, ...p.fields.map((f, j) => press(el('button', { type:'button', className:'k-' + f.k, textContent:hex(f.b), title:f.d()[0], onclick() { picked = [i, j]; mark(); } }), false)))
  ]));
  mark();
}
function mark() {
  document.querySelectorAll('#frames .frame').forEach((fr, i) => [...fr.children].forEach((b, j) => press(b, !!picked && picked[0] === i && picked[1] === j)));
  const [h, p] = picked ? cur.parts[picked[0]].fields[picked[1]].d() : ['', ''];
  $('#explain').replaceChildren(el('b', { textContent:h }), el('p', { textContent:p }));
}

/* ---------- Controls ---------- */
function drawLoads() {
  $('#loads').replaceChildren(...sim.set.map((a, n) => {
    const out = el('output', { textContent:a + ' A' });
    const input = el('input', { type:'range', min:0, max:60, value:a, oninput() { sim.set[n] = +input.value; out.textContent = input.value + ' A'; sample(); render(); } });
    input.setAttribute('aria-label', `L${n + 1} (A)`);
    const l = el('label', {}, el('span', {}, el('b', { textContent:'L' + (n + 1) }), out), input);
    l.style.setProperty('--p', `var(${COLORS[n]})`);
    return l;
  }));
  $('#pf').value = sim.pf * 100; $('#pfOut').textContent = sim.pf.toFixed(2);
}
$('#pf').oninput = e => { sim.pf = e.target.value / 100; $('#pfOut').textContent = sim.pf.toFixed(2); sample(); render(); };
$('#relay').onclick = () => setRelay(relayObj, !relayObj.closed);
$('#again').onclick = () => { if (cur && cur.again) cur.again(); else if (eng && shown) readObject(shown, 2); };

function setLang(l) {
  lang = l;
  document.documentElement.lang = l;
  const page = l === 'id' ? PAGE_ID : PAGE_EN;
  document.querySelectorAll('[data-i]').forEach(e => e.textContent = page[e.dataset.i]);
  document.querySelectorAll('[data-lang]').forEach(b => press(b, b.dataset.lang === l));
  try { localStorage.setItem('lang', l); } catch {}
  drawRegs(); render(); drawObjects(); drawDetail(); drawFrames();
  if (say) status(...say);
}
document.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => setLang(b.dataset.lang));

/* ---------- Start ---------- */
useModel(EXAMPLES.three);
let saved; try { saved = localStorage.getItem('lang'); } catch {}
if (new URLSearchParams(location.search).get('lang') === 'id') saved = 'id';
setLang(saved === 'id' ? 'id' : 'en');
startEngine().then(e => { eng = e; useModel(model); }).catch(e => { console.error(e); eng = null; $('#svc').textContent = t().engineFail; });

setInterval(() => { sim.wh += sim.p * 60 / 3600; sample(); render(); }, 1000);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let wait = 0;
setInterval(() => { // 1 pulse per Wh, in real time
  wait += sim.p * .1 / 3600;
  $('#led').classList.toggle('on', wait >= 1 && !calm.matches);
  if (wait >= 1) wait %= 1;
}, 100);
