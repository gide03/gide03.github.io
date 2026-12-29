// SPDX-License-Identifier: GPL-2.0-only
/* Editor for array and structure values, as a tree or as JSON text. Its state is in lib/tree.ts. */
import { useEffect, useRef } from 'react';
import { INTS } from '../lib/model';
import { LEAF_TYPES, MAX_DEPTH, addKid, duplicate, fold, move, remove, setMode, setText, setType, shape, typeLeaf, type EditorState, type TNode } from '../lib/tree';
import { useT } from '../meter/snapshot';

interface Props { state: EditorState; onChange: (next: EditorState) => void }

// path lists the position of a node at each level, counted from 0. It is shown counted from 1.
function Row({ state, onChange, n, path, list }: Props & { n: TNode; path: number[]; list: TNode[] }) {
  const t = useT(), i = path.at(-1)!, name = path.map(x => x + 1).join('.');
  const types = path.length >= MAX_DEPTH ? LEAF_TYPES : [...LEAF_TYPES, 'array', 'structure'];
  const tool = (icon: string, label: string, f: () => EditorState, off: boolean, what: string) =>
    <button type="button" className="tool" title={label} disabled={off} aria-label={`${label} ${name}`} data-what={what} onClick={() => onChange(f())}>{icon}</button>;
  const value = { className:'nvalue', 'aria-label':`${t.valueL} ${name}`, 'aria-invalid':n.id === state.bad ? true : undefined };
  return <li>
    <div className="nrow" data-node={n.id}>
      <span className="npath">{name}</span>
      <select className="ntype" aria-label={`${t.type} ${name}`} value={n.type} onChange={e => onChange(setType(state, path, e.target.value))}>
        {types.map(x => <option key={x} value={x}>{x}</option>)}
      </select>
      {n.kids ? <button type="button" className="fold" aria-expanded={!n.shut} data-what="fold" onClick={() => onChange(fold(state, path))}>{`${n.shut ? '▸' : '▾'} ${t.elements(n.kids.length)}`}</button>
        : n.type === 'boolean' ? <select {...value} value={n.text} onChange={e => onChange(typeLeaf(state, path, e.target.value))}><option value="true">true</option><option value="false">false</option></select>
        : <input {...value} value={n.text} spellCheck={false} autoComplete="off" inputMode={INTS[n.type] ? 'numeric' : undefined} placeholder={n.type === 'octet-string' ? '0A FF' : ''}
            onChange={e => onChange(typeLeaf(state, path, e.target.value))} />}
      <span className="tools">
        {tool('↑', t.up, () => move(state, path, i - 1), i === 0, 'up')}
        {tool('↓', t.down, () => move(state, path, i + 1), i === list.length - 1, 'down')}
        {tool('⧉', t.dup, () => duplicate(state, path), list.length >= 255, 'dup')}
        {tool('✕', t.remove, () => remove(state, path), false, 'remove')}
      </span>
    </div>
    {n.kids && !n.shut && <Branch state={state} onChange={onChange} n={n} path={path} />}
  </li>;
}
function Branch({ state, onChange, n, path }: Props & { n: TNode; path: number[] }) {
  const t = useT(), kids = n.kids!, mixed = n.type === 'array' && new Set(kids.map(shape)).size > 1;
  return <div className="branch">
    {kids.length ? <ol>{kids.map((k, i) => <Row key={k.id} state={state} onChange={onChange} n={k} path={[...path, i]} list={kids} />)}</ol> : <p className="meta">{t.noElements}</p>}
    {mixed && <p className="warn">{t.mixed}</p>}
    <button type="button" className="addkid" data-add={n.id} disabled={kids.length >= 255} onClick={() => onChange(addKid(state, path))}>{'+ ' + t.addElement}</button>
  </div>;
}

export function ValueEditor({ state, onChange }: Props) {
  const t = useT(), box = useRef<HTMLDivElement>(null), seen = useRef(state.focus ? state.focus.seq : 0);
  const { root, mode, focus } = state;
  // After a change the keyboard focus follows the element that was changed, or goes to the wrong value.
  useEffect(() => {
    if (!focus || focus.seq === seen.current || !box.current) return;
    seen.current = focus.seq;
    const row = box.current.querySelector(`[data-node="${focus.id}"]`), what = focus.what;
    const at = row ? what === 'type' ? row.querySelector('.ntype') : what && row.querySelector(`[data-what=${what}]:not(:disabled)`) || row.querySelector('.nvalue, .fold')
      : box.current.querySelector(`[data-add="${focus.id}"]`);
    if (at instanceof HTMLElement) at.focus();
  }, [focus]);
  const chip = (m: 'tree' | 'text', label: string) => <button type="button" className="chip" aria-pressed={mode === m} onClick={() => onChange(setMode(t, state, m))}>{label}</button>;
  return <div className="editor" ref={box}>
    <div className="chips" role="group" aria-label={t.valueL}>{chip('tree', t.asTree)}{chip('text', t.asText)}</div>
    {mode === 'text' ? <textarea value={state.text} spellCheck={false} aria-label={`${t.valueL}, JSON`} onChange={e => onChange(setText(state, e.target.value))} />
      : <div className="tree"><p className="meta">{`${root.type}, ${t.elements(root.kids!.length)}`}</p><Branch state={state} onChange={onChange} n={root} path={[]} /></div>}
    {state.problem && <p className="bad" role="alert">{state.problem}</p>}
  </div>;
}
