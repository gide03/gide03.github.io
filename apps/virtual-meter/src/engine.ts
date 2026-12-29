// SPDX-License-Identifier: GPL-2.0-only
/* The Gurux engine: public/engine.js, built from engine/meter.c with engine/build.sh.
 * It is a classic script that defines createEngine, so it is loaded with a script tag. */
import { MODES, UNITS, encode, parseObis, type MeterObject, type Model } from './lib/model';

// One frame on the wire: who sent it (1 or true: the meter) and its bytes.
export type Frame = [number | boolean, number[]];
// What one client step or one served frame produced.
export interface Exchange { frames: Frame[]; code: number; error: string; data: number[] }
interface Target { class: number; obis: string }

interface EngineModule {
  HEAPU8: Uint8Array;
  UTF8ToString(p: number): string;
  stringToNewUTF8(s: string): number;
  [name: `_${string}`]: (...a: number[]) => number;
}
declare global {
  var createEngine: undefined | ((options: { onFrame(fromMeter: number, bytes: number[]): void }) => Promise<EngineModule>);
}

function loadScript() {
  return new Promise<void>((done, fail) => {
    if (globalThis.createEngine) { done(); return; }
    const s = document.createElement('script');
    s.src = new URL('engine.js', document.baseURI).href; // next to index.html, under any path
    s.onload = () => done();
    s.onerror = () => fail(Error('engine.js did not load'));
    document.head.append(s);
  });
}

export async function startEngine() {
  await loadScript();
  let frames: Frame[] = [];
  const M = await globalThis.createEngine!({ onFrame:(fromMeter, b) => frames.push([fromMeter, b]) });
  const bytes = <R>(b: number[], f: (p: number, n: number) => R) => { const p = M._malloc(b.length || 1); M.HEAPU8.set(b, p); try { return f(p, b.length); } finally { M._free(p); } };
  const text = <R>(s: string, f: (p: number) => R) => { const p = M.stringToNewUTF8(s); try { return f(p); } finally { M._free(p); } };
  const ok = (c: number) => { if (c) throw Error(M.UTF8ToString(M._error_text(c))); };
  const run = (f: () => number): Exchange => { frames = []; const code = f(); return { frames, code, error:code ? M.UTF8ToString(M._error_text(code)) : '', data:code ? [] : Array.from(M.HEAPU8.subarray(M._result_data(), M._result_data() + M._result_size())) }; };
  const at = <R>(o: Target, f: (ln: number) => R) => bytes(parseObis(o.obis), f);
  const push = (o: MeterObject) => at(o, ln => bytes(encode(o.data!), (p, n) => ok(M._meter_set(o.class, ln, p, n))));
  return {
    push,
    load(m: Model) {
      M._meter_reset(); this.wrapper = false;
      for (const a of m.associations) text(a.password || '', p => ok(M._meter_association(a.client, a.auth === 'low' ? 1 : 0, p)));
      for (const o of m.objects) at(o, ln => {
        ok(M._meter_add(o.class, ln, o.scaler || 0, UNITS[o.unit!] ?? 255));
        if (o.data) push(o);
        if (o.class === 70) ok(M._meter_setRelay(ln, o.closed ? 1 : 0));
        if (o.class === 8) ok(M._meter_setTimeZone(ln, o.timeZone!));
        for (const [c, v] of Object.entries(o.access)) {
          for (const [a, m] of Object.entries(v.attributes)) ok(M._meter_access(o.class, ln, +c, +a, MODES[m]));
          for (const m of v.methods) ok(M._meter_access(o.class, ln, +c, -m, 1));
        }
      });
      ok(M._meter_start());
    },
    wrapper:false,
    open(client: number, auth: string, password: string, wrapper: boolean) { this.wrapper = wrapper; text(password, p => M._client_open(client, auth === 'low' ? 1 : 0, p, wrapper ? 1 : 0)); },
    interface(wrapper: boolean) { this.wrapper = wrapper; M._meter_interface(wrapper ? 1 : 0); },
    link:() => run(() => M._client_link()),
    associate:() => run(() => M._client_associate()),
    release:() => run(() => M._client_release()),
    disconnect:() => run(() => M._client_disconnect()),
    info:(n: number) => M._client_info(n),
    get:(o: Target, a: number) => run(() => at(o, ln => M._client_get(o.class, ln, a))),
    set:(o: Target, a: number, b: number[]) => run(() => at(o, ln => bytes(b, (p, n) => M._client_set(o.class, ln, a, p, n)))),
    action:(o: Target, m: number) => run(() => at(o, ln => M._client_action(o.class, ln, m))),
    frame:(b: number[]) => run(() => bytes(b, (p, n) => M._meter_frame(p, n))),
    unlink:() => M._meter_unlink(),
    value:(o: Target, a: number) => { const x = run(() => at(o, ln => M._meter_get(o.class, ln, a))); return x.code ? null : x.data; },
    relay:(o: Target) => at(o, ln => M._meter_relay(ln)) === 1
  };
}
export type Engine = Awaited<ReturnType<typeof startEngine>>;
