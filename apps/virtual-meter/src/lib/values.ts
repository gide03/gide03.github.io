// SPDX-License-Identifier: GPL-2.0-only
/* Typed text to COSEM values and back. */
import { INTS, hex, type Data } from './model';

export const isBox = (type: string) => type === 'array' || type === 'structure';
export const blank = (type: string) => INTS[type] || type[0] === 'f' ? 0 : type === 'boolean' ? false : type === 'array' || type === 'structure' ? [] : '';

// Turns what was typed into a value of the given type.
export function parseValue(type: string, text: string): Data {
  const value = type === 'string' || type === 'octet-string' ? text : type === 'boolean' ? ({ true:true, false:false } as Record<string, boolean>)[text.trim()]
    : INTS[type] ? Number.isSafeInteger(Number(text.trim() || NaN)) ? Number(text) : text.trim()
    : type === 'float32' || type === 'float64' ? Number(text.trim() || NaN) : JSON.parse(text);
  return { type, value };
}

export const dots = (h: string) => h.split(' ').map(x => parseInt(x, 16)).join('.');
export function dateTime(h: string) { // COSEM date-time: 12 bytes
  const b = h.split(' ').map(x => parseInt(x, 16)), two = (n: number) => String(n).padStart(2, '0');
  return b.length === 12 ? `${b[0] << 8 | b[1]}-${two(b[2])}-${two(b[3])} ${two(b[5])}:${two(b[6])}:${two(b[7])} UTC` : h;
}
// "2026-12-28 10:30:00", in UTC, to a COSEM date-time.
export function fromDateTime(s: string): Data {
  const p = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)( UTC)?$/.exec(s.trim()), n = p ? p.slice(1, 7).map(Number) : [];
  const d = p && new Date(Date.UTC(n[0], n[1] - 1, n[2], n[3], n[4], n[5]));
  if (!p || !d || d.toISOString().slice(0, 19) !== `${p[1]}-${p[2]}-${p[3]}T${p[4]}:${p[5]}:${p[6]}` || n[0] < 2000 || n[0] > 2037) throw Error('the time must look like 2026-12-28 10:30:00, from 2000 to 2037');
  return { type:'octet-string', value:hex([n[0] >> 8, n[0] & 255, n[1], n[2], d.getUTCDay() || 7, n[3], n[4], n[5], 0, 0, 0, 0]) };
}
