// SPDX-License-Identifier: GPL-2.0-only
/* The meter file: COSEM objects and their data structure, as JSON.
 * Format described in MODEL.md. */

/* eslint-disable @typescript-eslint/no-explicit-any */
// A COSEM value. What value holds depends on type: a number, text, true or false, or a list of Data.
export interface Data { type: string; value: any }
export interface Decoded extends Data { start: number; end: number; head: number }
export type Mode = 'r' | 'w' | 'rw';
export interface Access { attributes: Record<number, Mode>; methods: number[] }
export interface Association { name: string; client: number; auth: 'none' | 'low'; password?: string }
export interface MeterObject {
  class: number; obis: string; name: string;
  data?: Data; closed?: boolean; timeZone?: number;
  scaler?: number; unit?: string; source?: string; show?: boolean;
  access: Record<number, Access>;
}
export interface Model {
  format: 'cosem-meter'; version: 2; name: string;
  associations: Association[];
  simulation?: { loads: number[]; powerFactor: number };
  objects: MeterObject[];
}

export const TYPES: Record<string, number> = { null:0, 'bit-string':4, array:1, structure:2, boolean:3, int32:5, uint32:6, 'octet-string':9, string:10, int8:15, int16:16, uint8:17, uint16:18, int64:20, uint64:21, enum:22, float32:23, float64:24 };
const TYPE_NAMES: Record<number, string> = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
export const INTS: Record<string, [number, boolean?]> = { int8:[1,true], int16:[2,true], int32:[4,true], int64:[8,true], uint8:[1], uint16:[2], uint32:[4], uint64:[8], enum:[1] };
export const UNITS: Record<string, number> = { s:7, '°C':9, 'm³':13, W:27, VA:28, var:29, Wh:30, VAh:31, varh:32, A:33, V:35, Hz:44, '%':56, '':255 };
export const UNIT_NAMES: Record<number, string> = Object.fromEntries(Object.entries(UNITS).map(([k, v]) => [v, k]));
export const SOURCES = ['energy','power','voltageL1','voltageL2','voltageL3','currentL1','currentL2','currentL3','frequency','powerFactor'];
export const MAX_VALUE_BYTES = 900;

/* ---- A-XDR: the binary encoding of COSEM data ---- */
function lengthBytes(n: number) { return n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255]; }
export function encode(d: Data, depth = 0): number[] {
  if (!d || typeof d !== 'object' || !Object.hasOwn(TYPES, d.type)) throw Error(`unknown data type "${d && d.type}"`);
  if (depth > 8) throw Error('the data is nested too deeply');
  const tag = TYPES[d.type], v = d.value;
  if (INTS[d.type]) {
    const [size, signed] = INTS[d.type], bits = BigInt(size * 8);
    let n;
    if (typeof v === 'number' && Number.isSafeInteger(v) || typeof v === 'string' && /^-?\d+$/.test(v)) n = BigInt(v);
    else throw Error(`${d.type} needs a whole number, not ${JSON.stringify(v)}`);
    const min = signed ? -(1n << bits - 1n) : 0n, max = signed ? (1n << bits - 1n) - 1n : (1n << bits) - 1n;
    if (n < min || n > max) throw Error(`${v} does not fit in ${d.type}`);
    n = BigInt.asUintN(Number(bits), n);
    const u = n;
    return [tag, ...Array.from({ length:size }, (_, i) => Number(u >> BigInt(8 * (size - 1 - i)) & 255n))];
  }
  switch (d.type) {
    case 'boolean':
      if (typeof v !== 'boolean') throw Error('boolean needs true or false');
      return [tag, v ? 1 : 0];
    case 'float32': case 'float64': {
      if (!Number.isFinite(v)) throw Error(`${d.type} needs a number`);
      const size = d.type === 'float32' ? 4 : 8, dv = new DataView(new ArrayBuffer(size));
      if (size === 4) dv.setFloat32(0, v); else dv.setFloat64(0, v);
      return [tag, ...new Uint8Array(dv.buffer)];
    }
    case 'string':
      if (typeof v !== 'string' || /[^\x20-\x7e]/.test(v)) throw Error('string needs plain ASCII text');
      if (v.length > MAX_VALUE_BYTES) throw Error('the string is too long');
      return [tag, ...lengthBytes(v.length), ...[...v].map(c => c.charCodeAt(0))];
    case 'octet-string': {
      const h = typeof v === 'string' ? v.replace(/\s/g, '') : '!';
      if (!/^([0-9a-f]{2})*$/i.test(h)) throw Error('octet-string needs hex bytes, such as "0A FF"');
      if (h.length / 2 > MAX_VALUE_BYTES) throw Error('the octet-string is too long');
      return [tag, ...lengthBytes(h.length / 2), ...(h.match(/../g) || []).map(x => parseInt(x, 16))];
    }
    case 'null': case 'bit-string': throw Error(`${d.type} is not supported in a meter file`);
    default:
      if (!Array.isArray(v) || v.length > 255) throw Error(`${d.type} needs a list of up to 255 elements`);
      return [tag, ...lengthBytes(v.length), ...v.flatMap(x => encode(x, depth + 1))];
  }
}
// Decodes one value at pos. Returns { type, value, start, end, head } where head is the end of tag and length.
export function decode(b: number[], pos = 0): Decoded {
  const start = pos, need = (n: number) => { if (pos + n > b.length) throw RangeError('incomplete data'); };
  need(1);
  const type = TYPE_NAMES[b[pos++]];
  if (!type) throw RangeError('unsupported data type');
  const take = (n: number) => { need(n); const r = b.slice(pos, pos + n); pos += n; return r; };
  const len = () => { let n = take(1)[0]; if (n & 128) n = take(n & 127).reduce((a, x) => a * 256 + x, 0); return n; };
  let value, head = pos;
  if (INTS[type]) {
    const [size, signed] = INTS[type];
    let n = take(size).reduce((a, x) => a << 8n | BigInt(x), 0n);
    if (signed) n = BigInt.asIntN(size * 8, n);
    value = Number.isSafeInteger(Number(n)) ? Number(n) : String(n);
  } else if (type === 'null') value = null;
  else if (type === 'boolean') value = take(1)[0] !== 0;
  else if (type === 'float32') value = new DataView(Uint8Array.from(take(4)).buffer).getFloat32(0);
  else if (type === 'float64') value = new DataView(Uint8Array.from(take(8)).buffer).getFloat64(0);
  else {
    const n = len(); head = pos;
    if (type === 'string') value = String.fromCharCode(...take(n));
    else if (type === 'octet-string') value = hex(take(n));
    else if (type === 'bit-string') value = take(Math.ceil(n / 8)).map(x => x.toString(2).padStart(8, '0')).join('').slice(0, n);
    else { value = []; for (let i = 0; i < n; i++) { const e = decode(b, pos); value.push(e); pos = e.end; } }
  }
  return { type, value, start, end:pos, head };
}
export const hex = (b: number[]) => b.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
// Drops decoder positions, leaving what belongs in a file.
export const plain = (d: Data): Data => ({ type:d.type, value:Array.isArray(d.value) ? d.value.map(plain) : d.value });

/* ---- File checks ---- */
export function parseObis(s: unknown) {
  const p = typeof s === 'string' && /^\d{1,3}(\.\d{1,3}){5}$/.test(s) ? s.split('.').map(Number) : null;
  if (!p || p.some(x => x > 255) || p.every(x => x === 0)) throw Error(`"${s}" is not an OBIS code`);
  return p;
}
/* ---- Access rights: per association, attribute and method ----
 * In memory: { attributes:{ 2:'rw' }, methods:[1] }. In a file a shorthand is allowed:
 * r = read every attribute, w = write attribute 2, x = execute every method. */
const ATTRIBUTES: Record<number, number> = { 1:2, 3:3, 8:9, 70:4 };
export const WRITABLE: Record<number, number[]> = { 1:[2], 3:[2, 3], 8:[2, 3], 70:[] };
export const METHODS: Record<number, number[]> = { 1:[], 3:[], 8:[], 70:[1, 2] };
// A value fed by the simulation cannot be written.
export const canWrite = (o: { class: number; source?: string }, a: number) => WRITABLE[o.class].includes(a) && !(a === 2 && o.source);
export const MODES: Record<string, number> = { r:1, w:2, rw:3 };
export function expandAccess(o: { class: number; source?: string }, v: any): Access {
  const out: Access = { attributes:{}, methods:[] };
  if (typeof v === 'string') {
    if (!/^r?w?x?$/.test(v)) throw Error('access must use the letters r, w and x, in that order');
    if (v.includes('w') && !canWrite(o, 2)) throw Error('attribute 2 of this object cannot be written');
    if (v.includes('x') && !METHODS[o.class].length) throw Error('this class has no method to execute');
    for (let a = 1; a <= ATTRIBUTES[o.class]; a++) {
      const m = (v.includes('r') ? 'r' : '') + (a === 2 && v.includes('w') ? 'w' : '');
      if (m) out.attributes[a] = m as Mode;
    }
    if (v.includes('x')) out.methods = [...METHODS[o.class]];
    return out;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('access must be letters, or attributes and methods');
  const { attributes = {}, methods = [] } = v;
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) throw Error('access.attributes must list rights per attribute');
  for (const [k, m] of Object.entries(attributes)) {
    const a = Number(k);
    if (!Number.isInteger(a) || a < 1 || a > ATTRIBUTES[o.class]) throw Error(`class ${o.class} has no attribute ${k}`);
    if (m === '') continue;
    if (typeof m !== 'string' || !Object.hasOwn(MODES, m)) throw Error('attribute rights must be "r", "w" or "rw"');
    if (m.includes('w') && !canWrite(o, a)) throw Error(`attribute ${a} of this object cannot be written`);
    out.attributes[a] = m as Mode;
  }
  if (!Array.isArray(methods) || methods.some(m => !METHODS[o.class].includes(m))) throw Error(`methods must be a list from: ${METHODS[o.class].join(', ') || 'none for this class'}`);
  out.methods = METHODS[o.class].filter(m => methods.includes(m));
  return out;
}
export const sameAccess = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
// The shorthand when there is one, to keep files readable.
export function packAccess(o: MeterObject, v: Access) {
  for (const s of ['', 'r', 'rw', 'rx', 'rwx', 'w', 'x', 'wx']) {
    try { if (sameAccess(expandAccess(o, s), v)) return s; } catch { /* not possible for this object */ }
  }
  return v.methods.length ? v : { attributes:v.attributes };
}

// Version 1 files had one association and one access value per object.
function upgrade(x: any) {
  const c = x.association && x.association.client;
  return { ...x, version:2, associations:[{ name:'Client', client:c, auth:'low', password:x.association && x.association.password }],
    objects:Array.isArray(x.objects) ? x.objects.map((o: any) => o && { ...o, access:{ [c]:o.class === 70 ? 'rx' : o.access || 'r' } }) : x.objects };
}
// Returns a clean copy with only known fields, or throws with a readable reason.
export function checkModel(x: any): Model {
  if (x && x.format === 'cosem-meter' && x.version === 1) x = upgrade(x);
  if (!x || x.format !== 'cosem-meter' || x.version !== 2) throw Error('it is not a "cosem-meter" file.');
  const text = (v: unknown, what: string, max: number) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) throw Error(`${what} must be text of 1 to ${max} characters`);
    return v;
  };
  const name = text(x.name, 'name', 60);
  if (!Array.isArray(x.associations) || !x.associations.length || x.associations.length > 8) throw Error('associations must list 1 to 8 associations.');
  const clients = new Set<number>();
  const associations = (x.associations as any[]).map((a, i) => {
    try {
      if (!a || !Number.isInteger(a.client) || a.client < 1 || a.client > 127) throw Error('client must be 1 to 127');
      if (clients.has(a.client)) throw Error(`client ${a.client} is used twice`);
      clients.add(a.client);
      const r: Association = { name:text(a.name, 'name', 40), client:a.client, auth:a.auth };
      if (a.auth === 'low') {
        if (typeof a.password !== 'string' || !/^[\x21-\x7e]{1,32}$/.test(a.password)) throw Error('password must be 1 to 32 ASCII characters without spaces');
        r.password = a.password;
      } else if (a.auth !== 'none') throw Error('auth must be "none" or "low"');
      return r;
    } catch (e) { throw Error(`Association ${i + 1}: ${(e as Error).message}.`); }
  });
  let simulation: Model['simulation'];
  if (x.simulation !== undefined) {
    const { loads, powerFactor } = x.simulation || {};
    if (!Array.isArray(loads) || loads.length !== 3 || loads.some(v => typeof v !== 'number' || !(v >= 0 && v <= 60))) throw Error('simulation.loads must be three numbers from 0 to 60.');
    if (typeof powerFactor !== 'number' || !(powerFactor >= .5 && powerFactor <= 1)) throw Error('simulation.powerFactor must be 0.5 to 1.');
    simulation = { loads:[...loads], powerFactor };
  }
  if (!Array.isArray(x.objects) || !x.objects.length || x.objects.length > 200) throw Error('objects must list 1 to 200 objects.');
  const seen = new Set<string>();
  const objects = (x.objects as any[]).map((o, i) => {
    try {
      if (!o || ![1, 3, 8, 70].includes(o.class)) throw Error('class must be 1, 3, 8 or 70');
      const ln = parseObis(o.obis).join('.');
      if (seen.has(o.class + '/' + ln)) throw Error(`${ln} is listed twice`);
      seen.add(o.class + '/' + ln);
      const r = { class:o.class, obis:ln, name:text(o.name, 'name', 60) } as MeterObject; // access comes last, as in a saved file
      if (o.class === 70) {
        if (typeof o.closed !== 'boolean') throw Error('closed must be true or false');
        r.closed = o.closed;
      }
      if (o.class === 8) {
        r.timeZone = o.timeZone ?? 0;
        if (!Number.isInteger(r.timeZone) || Math.abs(r.timeZone!) > 840) throw Error('timeZone must be -840 to 840 minutes');
      }
      if (o.class === 1 || o.class === 3) {
        if (encode(o.data).length > MAX_VALUE_BYTES) throw Error(`the value is larger than ${MAX_VALUE_BYTES} bytes`);
        r.data = plain(o.data);
      }
      if (o.class === 3) {
        if (!INTS[r.data!.type]) throw Error('a register needs a whole-number type');
        if (!Number.isInteger(o.scaler) || Math.abs(o.scaler) > 9) throw Error('scaler must be -9 to 9');
        if (!Object.hasOwn(UNITS, o.unit)) throw Error(`unit must be one of: ${Object.keys(UNITS).filter(Boolean).join(', ')}, or empty`);
        r.scaler = o.scaler; r.unit = o.unit;
        if (o.source !== undefined) {
          if (!SOURCES.includes(o.source)) throw Error(`source must be one of: ${SOURCES.join(', ')}`);
          r.source = o.source;
        }
        if (o.show !== undefined) r.show = o.show === true;
      }
      if (!o.access || typeof o.access !== 'object' || Array.isArray(o.access)) throw Error('access must list rights per client address');
      r.access = {};
      for (const [c, v] of Object.entries(o.access)) {
        if (!clients.has(Number(c))) throw Error(`access names client ${c}, which has no association`);
        const e = expandAccess(r, v);
        if (e.methods.length || Object.keys(e.attributes).length) r.access[Number(c)] = e;
      }
      return r;
    } catch (e) { throw Error(`Object ${i + 1}: ${(e as Error).message}.`); }
  });
  return { format:'cosem-meter', version:2, name, associations, ...(simulation && { simulation }), objects };
}

/* ---- Examples ---- */
export const u = (type: string, value: unknown): Data => ({ type, value });
const ALL = { 16:'r', 32:'r', 48:'r' }, STAFF = { 32:'r', 48:'r' }, EDIT = { 32:'r', 48:'rw' };
const reg = (obis: string, name: string, type: string, scaler: number, unit: string, source: string, show?: boolean, value = 0) =>
  ({ class:3, obis, name, data:u(type, value), access:STAFF as object, scaler, unit, source, ...(show && { show }) });
const ROLES = [
  { name:'Public', client:16, auth:'none' },
  { name:'Reader', client:32, auth:'low', password:'12345678' },
  { name:'Operator', client:48, auth:'low', password:'87654321' }
];
const COMMON = [
  { class:70, obis:'0.0.96.3.10.255', name:'Relay', closed:true, access:{ 32:'r', 48:'rx' } },
  { class:8, obis:'0.0.1.0.0.255', name:'Clock', timeZone:0, access:{ 16:{ attributes:{ 1:'r', 2:'r' } }, 32:'r', 48:'rw' } }
];
// Meter files as they would be on disk: checkModel turns them into a Model.
export const EXAMPLES: Record<string, unknown> = {
  three: {
    format:'cosem-meter', version:2, name:'Three-phase demo meter', associations:ROLES,
    simulation:{ loads:[18, 11, 24], powerFactor:.92 },
    objects:[
      { ...reg('1.0.1.8.0.255', 'Energy', 'uint32', 0, 'Wh', 'energy', true, 1284650), access:ALL },
      reg('1.0.1.7.0.255', 'Power', 'uint32', 0, 'W', 'power', true),
      reg('1.0.32.7.0.255', 'Voltage L1', 'uint16', -1, 'V', 'voltageL1', true),
      reg('1.0.31.7.0.255', 'Current L1', 'uint16', -2, 'A', 'currentL1', true),
      reg('1.0.14.7.0.255', 'Frequency', 'uint16', -2, 'Hz', 'frequency', true),
      reg('1.0.13.7.0.255', 'Power factor', 'uint16', -3, '', 'powerFactor', true),
      reg('1.0.52.7.0.255', 'Voltage L2', 'uint16', -1, 'V', 'voltageL2'),
      reg('1.0.72.7.0.255', 'Voltage L3', 'uint16', -1, 'V', 'voltageL3'),
      reg('1.0.51.7.0.255', 'Current L2', 'uint16', -2, 'A', 'currentL2'),
      reg('1.0.71.7.0.255', 'Current L3', 'uint16', -2, 'A', 'currentL3'),
      ...COMMON,
      { class:1, obis:'0.0.42.0.0.255', name:'Logical device name', data:u('string', 'DEMO000000000001'), access:ALL },
      { class:1, obis:'0.0.96.1.0.255', name:'Serial number', data:u('string', '0000000001'), access:EDIT },
      { class:1, obis:'0.0.96.1.10.255', name:'Installation record', access:EDIT, data:u('structure', [
        u('string', 'Demo site'), u('uint16', 100), u('boolean', true),
        u('array', [u('structure', [u('uint8', 1), u('string', 'Meter installed')]), u('structure', [u('uint8', 2), u('string', 'Seal applied')])])
      ]) }
    ]
  },
  single: {
    format:'cosem-meter', version:2, name:'Single-phase demo meter', associations:ROLES,
    simulation:{ loads:[9, 0, 0], powerFactor:.98 },
    objects:[
      { ...reg('1.0.1.8.0.255', 'Energy', 'uint32', 0, 'Wh', 'energy', true, 42310), access:ALL },
      reg('1.0.1.7.0.255', 'Power', 'uint16', 0, 'W', 'power', true),
      reg('1.0.12.7.0.255', 'Voltage', 'uint16', -1, 'V', 'voltageL1', true),
      reg('1.0.11.7.0.255', 'Current', 'uint16', -2, 'A', 'currentL1', true),
      ...COMMON,
      { class:1, obis:'0.0.42.0.0.255', name:'Logical device name', data:u('string', 'DEMO000000000002'), access:ALL },
      { class:1, obis:'0.0.96.1.0.255', name:'Serial number', data:u('string', '0000000002'), access:EDIT }
    ]
  }
};
