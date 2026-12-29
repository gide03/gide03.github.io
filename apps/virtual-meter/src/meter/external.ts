// SPDX-License-Identifier: GPL-2.0-only
/* Serves a DLMS client outside the page, through bridge.js on the same computer. */
import { isWrapper, type Ctx } from '../lib/frames';
import { WRITABLE, canWrite, decode, hex, plain } from '../lib/model';
import { keep, logout, record } from './client';
import { drawSetup } from './setup';
import { sample, tick } from './sim';
import { S, note, touch, type Text } from './state';

const BRIDGE = 'http://127.0.0.1:4060';
const status = (f: Text, bad = false) => note('ext', f, bad);

export function connectOutside() {
  const { outside } = S;
  if (location.protocol === 'file:') { status(t => t.extFile, true); return; }
  const s = outside.stream = new EventSource(BRIDGE + '/meter');
  status(t => t.extTrying);
  s.addEventListener('ready', () => status(t => t.extReady));
  s.addEventListener('client', () => { restartLink(); status(t => t.extOpen); });
  s.addEventListener('gone', () => { restartLink(); if (!S.session) note('login', null); status(t => t.extReady); });
  s.addEventListener('replaced', () => { disconnectOutside(); status(t => t.extReplaced, true); });
  s.addEventListener('bytes', e => receive((e as MessageEvent<string>).data.match(/../g)!.map(x => parseInt(x, 16))));
  s.onerror = () => { if (outside.link) restartLink(); status(t => t.extNoBridge, true); }; // the browser keeps trying
  touch();
}
export function disconnectOutside() {
  const { outside } = S;
  outside.stream?.close();
  outside.stream = null;
  if (outside.link) restartLink();
  note('ext', null);
}
export const toggleOutside = () => S.outside.stream ? disconnectOutside() : connectOutside();
// The cable was plugged in or out: forget a half received frame and the open link.
function restartLink() {
  const { outside } = S;
  if (S.session) return; // the link belongs to this page
  outside.rx = []; outside.link = outside.more = false; outside.last = null;
  if (S.eng) S.eng.unlink();
}

// Cuts the byte stream into frames, HDLC or wrapper. Anything between frames is dropped.
function receive(bytes: number[]) {
  const b = S.outside.rx;
  b.push(...bytes);
  while (b.length) {
    if (b[0] === 0) { // wrapper: version 1, two addresses, length
      if (b.length < 2) return;
      if (b[1] !== 1) { b.shift(); continue; }
      if (b.length < 8) return;
      const size = 8 + (b[6] << 8 | b[7]);
      if (size > 2048) { b.shift(); continue; }
      if (b.length < size) return;
      serve(b.splice(0, size));
      continue;
    }
    if (b[0] !== 0x7E || b.length > 1 && b[1] >> 4 !== 0xA) { b.shift(); continue; }
    if (b.length < 3) return;
    const size = ((b[1] & 7) << 8 | b[2]) + 2;
    if (b.length < size) return;
    if (size < 9 || b[size - 1] !== 0x7E) { b.shift(); continue; }
    serve(b.splice(0, size));
  }
}
function serve(frame: number[]) {
  const { eng, outside } = S;
  if (!eng) return;
  tick(); // timers are slow in a background tab, so bring the readings up to date
  const wrapper = isWrapper(frame);
  let p = 3;
  for (let i = 0; i < 2; i++) { while (!(frame[p] & 1) && p < frame.length) p++; p++; } // both addresses
  const control = wrapper ? 0 : frame[p];
  const apdu = wrapper ? frame.slice(8) : control & 1 ? [] : frame.slice(p + 6, -3);
  const opens = wrapper ? apdu[0] === 0x60 : control === 0x93; // AARQ or SNRM
  if (opens) {
    if (S.session) { logout(true); note('login', t => t.extTook, true); }
    outside.link = true;
  } else if (S.session) return; // the link belongs to this page
  if (eng.wrapper !== wrapper || opens && wrapper) eng.interface(wrapper);
  const x = eng.frame(frame), reply = x.frames.find(f => f[0]);
  if (wrapper ? apdu[0] === 0x62 : control === 0x53) outside.link = false; // RLRQ or DISC
  if (reply) {
    const body = hex(reply[1]).replaceAll(' ', '');
    outside.sending = outside.sending.then(() => fetch(BRIDGE + '/reply', { method:'POST', body })).catch(() => {});
  }
  // Receiver ready, a next block and a next segment belong to the request before them.
  const continued = (control & 15) === 1 || outside.more || apdu[0] === 0xC0 && apdu[1] === 2 || apdu[0] === 0xC1 && apdu[1] > 1;
  outside.more = !wrapper && !!(frame[1] & 8);
  if (continued && outside.last && S.log[0] === outside.last) {
    const { last } = outside;
    S.log.shift();
    outside.last = record(last.title, { ...last, frames:[...last.frames, ...x.frames] }, last.ctx);
  } else {
    const { title, ctx } = describe(control, apdu);
    outside.last = record(title, { ...x, code:0 }, ctx);
  }
  // A SET or ACTION may have changed something that the meter file and the display show.
  if (reply && (wrapper ? /^(\w\w ){8}C[57]/ : /E6 E7 00 C[57]/).test(hex(reply[1]))) { pull(); drawSetup(); }
}
function describe(control: number, b: number[]): { title: Text; ctx: Ctx } {
  const simple = control === 0x93 ? 'link' : control === 0x53 ? 'disconnect' : ({ 0x60:'associate', 0x62:'release' } as const)[b[0]];
  if (simple) return { title:t => `${t.ext}: ${t[simple]}`, ctx:{} };
  const verb = ({ 0xC0:'read', 0xC1:'write', 0xC3:'x' } as const)[b[0]];
  if (!verb || b[1] !== 1) return { title:t => t.ext, ctx:{} };
  const cls = b[3] << 8 | b[4], obis = b.slice(5, 11).join('.'), n = b[11];
  const o = S.model.objects.find(o => o.class === cls && o.obis === obis), name = o && o.name;
  return { title:t => `${t.ext}: ${t[verb]} ${name || t.classes[cls] || obis}, ${(b[0] === 0xC3 ? t.methods[cls]?.[n] : t.attrs[cls]?.[n - 1]) || n}`, ctx:{ name } };
}
// Copies what the meter holds now to the model, so that the display and Save file follow it.
function pull() {
  const eng = S.eng!;
  for (const o of S.model.objects) {
    try {
      if (o.class === 70) o.closed = eng.relay(o);
      for (const a of WRITABLE[o.class]) if (canWrite(o, a)) {
        const d = o.class === 8 && a === 2 ? null : eng.value(o, a);
        if (d) keep(o, a, plain(decode(d)));
      }
    } catch (e) { console.warn(o.name, e); } // a type that the meter file cannot hold stays in the meter only
  }
  sample();
}
