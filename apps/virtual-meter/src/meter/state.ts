// SPDX-License-Identifier: GPL-2.0-only
/* Everything the page keeps while it runs: the meter file, the simulation, the client session,
 * the frame log and the forms. The other files in this folder change it, and the components
 * draw the copy that snapshot.ts makes after each change. */
import type { Engine, Exchange } from '../engine';
import { T, type Dict, type Lang } from '../i18n';
import type { Ctx, Field } from '../lib/frames';
import type { Association, Data, Decoded, MeterObject, Model } from '../lib/model';
import type { EditorState } from '../lib/tree';

// Text that follows the language: it is made when it is shown.
export type Text = (t: Dict) => string;
export interface Note { f: Text | null; bad: boolean }
export type NoteKey = 'login' | 'ext' | 'file' | 'form';
export interface Part { dir: number | boolean; fields: Field[] }
export interface LogEntry extends Exchange { title: Text; parts: Part[]; ctx?: Ctx }
export interface Answer { bad?: boolean; text: Text }
// An object as the meter listed it for this association. values holds what was read so far.
export interface SessionObject {
  class: number; version: number; obis: string; name: string;
  attrs: Record<number, number>; methods: Record<number, number>; values: Record<number, Decoded>;
  answer?: Answer | null; edit?: number; editor?: EditorState | null; guess?: Data;
}
// session: while an association is open. Object names are the only thing taken from
// the meter file, because DLMS itself does not carry them.
export interface Session { client: number; wrapper: boolean; name: string; objects: SessionObject[]; sel: SessionObject | null }
export interface Person extends Association { was?: number }
export type TabName = 'Client' | 'Setup';
// How the frame log shows an exchange: labelled fields, plain TX and RX lines, or XML.
export type FrameView = 'fields' | 'text' | 'xml';

export const S = {
  lang:'en' as Lang,
  model:null as unknown as Model,
  eng:null as Engine | null,
  relayObj:undefined as MeterObject | undefined,
  shown:null as MeterObject | null, // the register on the display
  sim:{ set:[0, 0, 0], pf:1, wh:0, v:[230, 230, 230], i:[0, 0, 0], f:50, p:0 },

  tab:'Client' as TabName,
  session:null as Session | null,
  preset:null as Association | null,
  form:{ client:'', mode:'hdlc', auth:'none', pass:'' }, // the login form
  log:[] as LogEntry[], cur:null as LogEntry | null, picked:null as [number, number] | null, expanded:false,
  view:'fields' as FrameView,
  notes:{} as Partial<Record<NoteKey, Note>>, // status lines
  clientRev:0, drawnAt:0, // counts the redraws of the client tab, which reset what was typed in the write form

  // An outside client, see external.ts.
  outside:{ stream:null as EventSource | null, link:false, rx:[] as number[], last:null as LogEntry | null, more:false, sending:Promise.resolve() as Promise<unknown> },

  // Meter setup: object being edited, the one it replaces, association rows, and the value
  // being edited: typed text for a simple value, an editor for an array or structure.
  draft:null as MeterObject | null, draftKey:null as string | null, people:[] as Person[],
  typed:null as string | null, editor:null as EditorState | null,
  formRev:0, peopleRev:0, // count the redraws of the two forms, which take their fields from the draft again
  sourceOpen:false, sourceText:''
};
export const t = () => T[S.lang];

/* ---------- Telling the components ---------- */
let version = 0, dirty = false, queued = false;
const listeners = new Set<() => void>();
export const getVersion = () => version;
export function subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
// Marks the state as changed. The components hear of it once, when the action that is running ends.
export function touch() {
  dirty = true;
  if (!queued) { queued = true; queueMicrotask(() => { queued = false; flush(); }); }
}
export function flush() {
  if (!dirty) return;
  dirty = false; version++;
  for (const f of [...listeners]) f();
}
// Runs an action from the page and tells the components at once, which an input being typed in needs.
export function act<R>(f: () => R): R { try { return f(); } finally { flush(); } }

export function note(where: NoteKey, f: Text | null, bad = false) {
  S.notes[where] = { f, bad };
  touch();
}
