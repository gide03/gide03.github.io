// SPDX-License-Identifier: GPL-2.0-only
/* What the components draw: a copy of the state, made new after every change.
 * The components never see the state itself, so they can rely on a value not changing under them. */
import { useSyncExternalStore } from 'react';
import { T, type Dict, type Lang } from '../i18n';
import type { Association, Data, MeterObject } from '../lib/model';
import type { EditorState } from '../lib/tree';
import { canSwitch, isClock, writeData, writing } from './client';
import { keyOf } from './setup';
import { buttons, lcdText } from './sim';
import { S, getVersion, subscribe, type FrameView, type LogEntry, type Note, type NoteKey, type Person, type SessionObject, type TabName } from './state';

export interface WriteView { a: number; data: Data | null; guess: boolean; clock: boolean }
export interface SessionView {
  name: string; client: number;
  frame: number; pdu: number; services: boolean[]; // what was agreed: HDLC frame size (0 over the wrapper), message size, GET, SET, ACTION, block transfer
  objects: SessionObject[]; sel: number; write: WriteView | null;
}
export interface Snapshot {
  lang: Lang; t: Dict;
  ready: boolean; // the engine runs
  tab: TabName;
  meter: {
    digits: string; unit: string; obis: string; name: string;
    relay: { closed: boolean; canSwitch: boolean } | null;
    buttons: { name: string; on: boolean; index: number }[];
    loads: number[]; powerFactor: number; currents: number[];
  };
  form: typeof S.form;
  presets: { name: string; client: number; on: boolean }[];
  session: SessionView | null;
  clientRev: number; drawnAt: number;
  log: LogEntry[]; cur: number; picked: [number, number] | null; expanded: boolean; view: FrameView;
  notes: Partial<Record<NoteKey, Note>>;
  bridge: boolean; // the page listens to the bridge
  setup: {
    name: string; associations: Association[]; people: Person[]; peopleRev: number;
    objects: { key: string; name: string; obis: string; class: number; live: boolean }[];
    draft: MeterObject; draftKey: string | null; typed: string | null; editor: EditorState | null; formRev: number;
    sourceText: string;
  };
}

function sessionView(): SessionView | null {
  const s = S.session, eng = S.eng;
  if (!s || !eng) return null;
  const sel = s.sel, a = sel ? writing(sel) : 0, data = sel && a ? writeData(sel, a) : null;
  return {
    name:s.name, client:s.client,
    frame:s.wrapper ? 0 : eng.info(0), pdu:eng.info(1), services:[2, 3, 4, 5].map(n => !!eng.info(n)),
    objects:s.objects.map(o => ({ ...o, values:{ ...o.values } })),
    sel:sel ? s.objects.indexOf(sel) : -1,
    write:sel && a ? { a, data, guess:!!data && data === sel.guess, clock:isClock(sel, a) } : null
  };
}
function build(): Snapshot {
  const { model, sim, shown, relayObj } = S, [digits, unit] = lcdText(shown);
  return {
    lang:S.lang, t:T[S.lang], ready:!!S.eng, tab:S.tab,
    meter:{
      digits, unit, obis:shown ? shown.obis : '', name:shown ? shown.name : '',
      relay:relayObj ? { closed:!!relayObj.closed, canSwitch:canSwitch() } : null,
      buttons:buttons().map(o => ({ name:o.name, on:o === shown, index:model.objects.indexOf(o) })),
      loads:[...sim.set], powerFactor:sim.pf, currents:[...sim.i]
    },
    form:{ ...S.form },
    presets:model.associations.map(a => ({ name:a.name, client:a.client, on:a === S.preset })),
    session:sessionView(),
    clientRev:S.clientRev, drawnAt:S.drawnAt,
    log:[...S.log], cur:S.cur ? S.log.indexOf(S.cur) : -1, picked:S.picked && [...S.picked], expanded:S.expanded, view:S.view,
    notes:{ ...S.notes },
    bridge:!!S.outside.stream,
    setup:{
      name:model.name, associations:model.associations.map(a => ({ ...a })), people:S.people.map(p => ({ ...p })), peopleRev:S.peopleRev,
      objects:model.objects.map(o => ({ key:keyOf(o), name:o.name, obis:o.obis, class:o.class, live:!!o.source })),
      draft:structuredClone(S.draft!), draftKey:S.draftKey, typed:S.typed, editor:S.editor, formRev:S.formRev,
      sourceText:S.sourceText
    }
  };
}

let made = -1, snapshot: Snapshot;
function getSnapshot() {
  if (made !== getVersion()) { snapshot = build(); made = getVersion(); }
  return snapshot;
}
export const useMeter = () => useSyncExternalStore(subscribe, getSnapshot);
// The text of the page in the chosen language.
export const useT = () => useMeter().t;
