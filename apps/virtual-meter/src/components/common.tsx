// SPDX-License-Identifier: GPL-2.0-only
import type { ReactNode } from 'react';
import { useMeter } from '../meter/snapshot';
import type { NoteKey } from '../meter/state';

// A status line. Its text follows the language.
export function Status({ id, from }: { id: string; from: NoteKey }) {
  const { notes, t } = useMeter(), note = notes[from];
  return <p id={id} className={'status' + (note && note.bad ? ' bad' : '')} role="status">{note && note.f ? note.f(t) : ''}</p>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label><span>{label}</span>{children}</label>;
}

export function Options({ list }: { list: (readonly [string | number, string])[] }) {
  return list.map(([v, n]) => <option key={v} value={v}>{n}</option>);
}

export function ObjectButton({ name, obis, sub, on, onClick }: { name: string; obis: string; sub: string; on: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={on} onClick={onClick}><b>{name}</b><code>{obis}</code><small>{sub}</small></button>;
}
