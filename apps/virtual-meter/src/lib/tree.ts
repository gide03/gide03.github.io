// SPDX-License-Identifier: GPL-2.0-only
/* State of the editor for array and structure values, as a tree or as JSON text.
 *
 * While editing, a leaf is { type, text } with whatever was typed, and a container
 * is { type, kids, shut }. Nothing is checked until editorGet() or a switch of mode.
 * The state is never changed in place: every function returns a new one. */
import type { Dict } from '../i18n';
import { INTS, TYPES, encode, plain, type Data } from './model';
import { blank, isBox, parseValue } from './values';

export interface TNode { id: number; type: string; text?: string; kids?: TNode[]; shut?: boolean }
// focus: the row to move the keyboard focus to after a change, and which control in it.
export interface Focus { id: number; what?: string; seq: number }
export interface EditorState { root: TNode; mode: 'tree' | 'text'; text: string; problem: string; bad: number | null; focus: Focus | null }

export const LEAF_TYPES = Object.keys(TYPES).filter(x => !isBox(x) && x !== 'null' && x !== 'bit-string');
export const MAX_DEPTH = 8;
let treeMode: 'tree' | 'text' = 'tree'; // the last mode chosen, used for the next value
let ids = 0, seq = 0;

const toNode = (d: Data): TNode => isBox(d.type) ? { id:++ids, type:d.type, kids:d.value.map(toNode) } : { id:++ids, type:d.type, text:String(d.value) };
// A copy with new ids, for a duplicate.
const cloneNode = (n: TNode): TNode => n.kids ? { id:++ids, type:n.type, kids:n.kids.map(cloneNode) } : { ...n, id:++ids };
// A copy of the same nodes, to change.
const copyNode = (n: TNode): TNode => n.kids ? { ...n, kids:n.kids.map(copyNode) } : { ...n };

class LeafError extends Error { constructor(message: string, public node: number) { super(message); } }
// Back to { type, value }. A wrong leaf is reported with its position, such as 4.1.2.
function fromNode(t: Dict, n: TNode, path: number[] = []): Data {
  if (n.kids) return { type:n.type, value:n.kids.map((k, i) => fromNode(t, k, [...path, i + 1])) };
  try { const d = parseValue(n.type, n.text!); encode(d); return d; }
  catch (e) { throw new LeafError(t.atElement(path.join('.')) + (e as Error).message, n.id); }
}
// What an element looks like without its values, to compare the elements of an array.
export const shape = (n: TNode): string => n.kids ? n.type + '(' + (n.type === 'array' ? n.kids.slice(0, 1) : n.kids).map(shape).join() + ')' : n.type;

const json = (t: Dict, root: TNode) => JSON.stringify(plain(fromNode(t, root)).value, null, 1);
const parse = (s: EditorState) => { const d = parseValue(s.root.type, s.text); encode(d); return plain(d); };

export function newEditor(t: Dict, data: Data): EditorState {
  const root = toNode(data);
  return { root, mode:treeMode, text:treeMode === 'text' ? json(t, root) : '', problem:'', bad:null, focus:null };
}

// Opens every closed branch that contains the wrong leaf.
function reveal(n: TNode, bad: number): boolean {
  if (n.id === bad) return true;
  const hit = !!n.kids && n.kids.map(k => reveal(k, bad)).some(Boolean);
  if (hit) n.shut = false;
  return hit;
}
// The state after a failed check: its message, and the wrong leaf in view with the focus.
function failed(s: EditorState, e: unknown): EditorState {
  const bad = e instanceof LeafError ? e.node : null, root = copyNode(s.root);
  if (bad !== null) reveal(root, bad);
  return { ...s, root, problem:(e as Error).message, bad, focus:bad === null ? null : { id:bad, what:'value', seq:++seq } };
}

export function setMode(t: Dict, s: EditorState, m: 'tree' | 'text'): EditorState {
  if (m === s.mode) return s;
  try {
    const next = m === 'text' ? { ...s, text:json(t, s.root) } : { ...s, root:toNode(parse(s)) };
    treeMode = m;
    return { ...next, mode:m, problem:'', bad:null, focus:null };
  } catch (e) { return failed(s, e); }
}

// The value, or the state that shows why there is none.
export function editorGet(t: Dict, s: EditorState): { ok: true; data: Data; state: EditorState } | { ok: false; state: EditorState } {
  try {
    const data = s.mode === 'text' ? parse(s) : plain(fromNode(t, s.root));
    return { ok:true, data, state:s.problem || s.bad !== null ? { ...s, problem:'', bad:null } : s };
  } catch (e) { return { ok:false, state:failed(s, e) }; }
}
// Array and structure hold the same thing, so switching keeps the elements.
export const setRootType = (s: EditorState, type: string): EditorState => ({ ...s, root:{ ...s.root, type } });
export const setText = (s: EditorState, text: string): EditorState => ({ ...s, text });

/* ---------- Changes to the tree. A path lists the position of a node at each level, from 0. ---------- */
function at(root: TNode, path: number[]) {
  let parent = root;
  for (const i of path.slice(0, -1)) parent = parent.kids![i];
  return path.length ? { parent, i:path.at(-1)!, node:parent.kids![path.at(-1)!] } : { parent, i:-1, node:root };
}
// Runs f on a copy. f returns where the focus goes.
function change(s: EditorState, path: number[], f: (node: TNode, list: TNode[], i: number, parent: TNode) => Omit<Focus, 'seq'> | null): EditorState {
  const root = copyNode(s.root), { parent, i, node } = at(root, path);
  const focus = f(node, parent.kids!, i, parent);
  return { ...s, root, problem:'', bad:null, focus:focus && { ...focus, seq:++seq } };
}
// Typing does not move the focus or clear a message.
export function typeLeaf(s: EditorState, path: number[], text: string): EditorState {
  const root = copyNode(s.root);
  at(root, path).node.text = text;
  return { ...s, root };
}
export const setType = (s: EditorState, path: number[], v: string) => change(s, path, n => {
  if (isBox(v)) { n.kids ||= []; delete n.text; n.shut = false; }
  else { delete n.kids; n.text = String(INTS[v] && /^-?\d+$/.test(n.text || '') ? n.text : v === 'string' && n.text ? n.text : blank(v)); }
  n.type = v;
  return { id:n.id, what:'type' };
});
export const fold = (s: EditorState, path: number[]) => change(s, path, n => { n.shut = !n.shut; return { id:n.id, what:'fold' }; });
export const move = (s: EditorState, path: number[], to: number) => change(s, path, (n, list, i) => {
  list.splice(i, 1); list.splice(to, 0, n);
  return { id:n.id, what:to < i ? 'up' : 'down' };
});
export const duplicate = (s: EditorState, path: number[]) => change(s, path, (n, list, i) => {
  list.splice(i + 1, 0, cloneNode(n));
  return { id:list[i + 1].id };
});
export const remove = (s: EditorState, path: number[]) => change(s, path, (_n, list, i, parent) => {
  list.splice(i, 1);
  return { id:(list[Math.min(i, list.length - 1)] || parent).id, what:'add' };
});
// A new array element copies the last one, because array elements share one type. path names the container.
export function addKid(s: EditorState, path: number[]): EditorState {
  const root = copyNode(s.root), n = at(root, path).node, kids = n.kids!;
  kids.push(n.type === 'array' && kids.length ? cloneNode(kids.at(-1)!) : { id:++ids, type:'uint16', text:'0' });
  return { ...s, root, problem:'', bad:null, focus:{ id:kids.at(-1)!.id, seq:++seq } };
}
