// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* Editor for array and structure values, as a tree or as JSON text.
 *
 * While editing, a leaf is { type, text } with whatever was typed, and a container
 * is { type, kids, shut }. Nothing is checked until get() or a switch of mode. */

const isBox = type => type === 'array' || type === 'structure';
const LEAF_TYPES = Object.keys(TYPES).filter(x => !isBox(x) && x !== 'null' && x !== 'bit-string');
const MAX_DEPTH = 8;
let treeMode = 'tree'; // the last mode chosen, used for the next value

const toNode = d => isBox(d.type) ? { type:d.type, kids:d.value.map(toNode) } : { type:d.type, text:String(d.value) };
const cloneNode = n => n.kids ? { type:n.type, kids:n.kids.map(cloneNode) } : { ...n };
// Back to { type, value }. A wrong leaf is reported with its position, such as 4.1.2.
function fromNode(n, path = []) {
  if (n.kids) return { type:n.type, value:n.kids.map((k, i) => fromNode(k, [...path, i + 1])) };
  try { const d = parseValue(n.type, n.text); encode(d); return d; }
  catch (e) { throw Object.assign(Error(t().atElement(path.join('.')) + e.message), { node:n }); }
}
// What an element looks like without its values, to compare the elements of an array.
const shape = n => n.kids ? n.type + '(' + (n.type === 'array' ? n.kids.slice(0, 1) : n.kids).map(shape).join() + ')' : n.type;
const count = n => n.kids ? n.kids.reduce((s, k) => s + count(k), 0) : 1;

function valueEditor(data) {
  let root = toNode(data), mode = treeMode, text = '', problem = '', bad = null, focus = null;
  const box = el('div', { className:'editor' });
  const json = () => JSON.stringify(plain(fromNode(root)).value, null, 1);
  const parse = () => { const d = parseValue(root.type, text); encode(d); return plain(d); };
  if (mode === 'text') text = json();

  // Runs a check and shows its message inside the editor. The error is marked as shown,
  // so that the form around it does not repeat it.
  function attempt(f) {
    problem = ''; bad = null;
    try { return f(); } catch (e) { problem = e.message; bad = e.node || null; if (bad) reveal(root); draw(); e.shown = true; throw e; }
  }
  // Opens every closed branch that contains the wrong leaf.
  function reveal(n) {
    if (n === bad) return true;
    const hit = !!n.kids && n.kids.map(reveal).some(Boolean);
    if (hit) n.shut = false;
    return hit;
  }
  function setMode(m) {
    if (m === mode) return;
    try { attempt(() => { if (m === 'text') text = json(); else root = toNode(parse()); }); } catch { return; }
    mode = treeMode = m;
    draw();
  }
  const update = (f, target, what) => () => { f(); problem = ''; bad = null; focus = target && [target(), what]; draw(); };

  function typeSelect(n, depth) {
    const types = depth >= MAX_DEPTH ? LEAF_TYPES : [...LEAF_TYPES, 'array', 'structure'];
    const s = select(types.map(x => [x, x]), n.type, v => {
      if (isBox(v)) { n.kids ||= []; delete n.text; n.shut = false; }
      else { delete n.kids; n.text = String(INTS[v] && /^-?\d+$/.test(n.text || '') ? n.text : v === 'string' && n.text ? n.text : blank(v)); }
      n.type = v;
      update(() => {}, () => n, 'type')();
    });
    s.className = 'ntype';
    return s;
  }
  function leafInput(n) {
    const i = n.type === 'boolean' ? select([['true', 'true'], ['false', 'false']], n.text, v => n.text = v)
      : el('input', { value:n.text, spellcheck:false, autocomplete:'off', oninput:e => n.text = e.target.value, placeholder:n.type === 'octet-string' ? '0A FF' : '' });
    if (INTS[n.type]) i.inputMode = 'numeric';
    i.classList.add('nvalue');
    if (n === bad) i.setAttribute('aria-invalid', 'true');
    return i;
  }
  function row(n, i, parent, path) {
    const list = parent.kids, name = path.join('.'), depth = path.length;
    const tool = (icon, label, f, off, what) => {
      const b = el('button', { type:'button', className:'tool', textContent:icon, title:label, disabled:!!off, onclick:f });
      b.setAttribute('aria-label', `${label} ${name}`); b.dataset.what = what;
      return b;
    };
    const swap = to => update(() => { list.splice(i, 1); list.splice(to, 0, n); }, () => n, to < i ? 'up' : 'down');
    const type = typeSelect(n, depth), head = el('div', { className:'nrow' }, el('span', { className:'npath', textContent:name }), type);
    type.setAttribute('aria-label', `${t().type} ${name}`);
    if (n.kids) {
      const fold = el('button', { type:'button', className:'fold', textContent:`${n.shut ? '▸' : '▾'} ${t().elements(n.kids.length)}`, onclick:update(() => { n.shut = !n.shut; }, () => n, 'fold') });
      fold.setAttribute('aria-expanded', !n.shut); fold.dataset.what = 'fold';
      head.append(fold);
    } else { const v = leafInput(n); v.setAttribute('aria-label', `${t().valueL} ${name}`); head.append(v); }
    head.append(el('span', { className:'tools' },
      tool('↑', t().up, swap(i - 1), i === 0, 'up'), tool('↓', t().down, swap(i + 1), i === list.length - 1, 'down'),
      tool('⧉', t().dup, update(() => list.splice(i + 1, 0, cloneNode(n)), () => list[i + 1]), list.length >= 255, 'dup'),
      tool('✕', t().remove, update(() => list.splice(i, 1), () => list[Math.min(i, list.length - 1)] || parent, 'add'), false, 'remove')));
    n.el = head;
    return el('li', {}, head, ...(n.kids && !n.shut ? [branch(n, path)] : []));
  }
  function branch(n, path) {
    const kids = n.kids, mixed = n.type === 'array' && new Set(kids.map(shape)).size > 1;
    // A new array element copies the last one, because array elements share one type.
    const add = el('button', { type:'button', className:'addkid', textContent:'+ ' + t().addElement, disabled:kids.length >= 255, onclick:update(() => {
      kids.push(n.type === 'array' && kids.length ? cloneNode(kids.at(-1)) : { type:'uint16', text:'0' });
    }, () => kids.at(-1)) });
    n.add = add;
    return el('div', { className:'branch' }, ...(kids.length ? [el('ol', {}, ...kids.map((k, i) => row(k, i, n, [...path, i + 1])))] : [el('p', { className:'meta', textContent:t().noElements })]),
      ...(mixed ? [el('p', { className:'warn', textContent:t().mixed })] : []), add);
  }
  function draw() {
    const chip = (m, label) => press(el('button', { type:'button', className:'chip', textContent:label, onclick:() => setMode(m) }), mode === m);
    const top = el('div', { className:'chips' }, chip('tree', t().asTree), chip('text', t().asText));
    top.setAttribute('role', 'group'); top.setAttribute('aria-label', t().valueL);
    let body;
    if (mode === 'text') {
      body = el('textarea', { value:text, spellcheck:false, oninput:e => text = e.target.value });
      body.setAttribute('aria-label', `${t().valueL}, JSON`);
    } else body = el('div', { className:'tree' }, el('p', { className:'meta', textContent:`${root.type}, ${t().elements(root.kids.length)}` }), branch(root, []));
    const msg = el('p', { className:'bad', textContent:problem });
    msg.setAttribute('role', 'alert');
    box.replaceChildren(top, body, ...(problem ? [msg] : []));
    if (bad && bad.el) bad.el.querySelector('.nvalue').focus();
    else if (focus) {
      const [n, what] = focus; focus = null;
      const at = n && n.el && box.contains(n.el) ? what === 'type' ? n.el.querySelector('.ntype') : what && n.el.querySelector(`[data-what=${what}]:not(:disabled)`) || n.el.querySelector('.nvalue, .fold') : n && n.add;
      if (at) at.focus();
    }
  }
  draw();
  return {
    el:box, redraw:draw,
    get:() => attempt(() => mode === 'text' ? parse() : plain(fromNode(root))),
    // Array and structure hold the same thing, so switching keeps the elements.
    setType(type) { root.type = type; draw(); }
  };
}
