// SPDX-License-Identifier: GPL-2.0-only
/* How a value that was read is shown. */
import type { Dict } from '../i18n';
import { UNIT_NAMES, type Data } from '../lib/model';
import { dateTime, dots } from '../lib/values';
import type { SessionObject } from './state';

// Conformance block, first bit first, with the names used in IEC 62056-5-3.
const CONFORMANCE = ['', 'general-protection', 'general-block-transfer', 'read', 'write', 'unconfirmed-write', 'delta-value-encoding', '', 'attribute0-set', 'priority-mgmt', 'attribute0-get',
  'block-transfer-get', 'block-transfer-set', 'block-transfer-action', 'multiple-references', 'information-report', 'data-notification', 'access', 'parameterized-access', 'get', 'set', 'selective-access', 'event-notification', 'action'];

// A raw register value with its scaler and unit, which are attribute 3.
export function human(scalerUnit: Data, raw: unknown) {
  const [s, unit] = scalerUnit.value.map((x: Data) => x.value), name = UNIT_NAMES[unit];
  return (Number(raw) * 10 ** s).toFixed(Math.max(0, -s)) + (name === undefined ? ` (${unit})` : name && ' ' + name);
}
export function pretty(t: Dict, o: SessionObject, a: number, d: Data): string | null {
  if (a === 1) return dots(d.value);
  if (o.class === 3 && a === 2 && o.values[3]) return human(o.values[3], d.value);
  if (o.class === 3 && a === 3) return `10^${d.value[0].value}, ${UNIT_NAMES[d.value[1].value] || '-'} (${d.value[1].value})`;
  if (o.class === 8 && a === 2) return dateTime(d.value);
  if (o.class === 15 && a === 2) return t.elements(d.value.length);
  if (o.class === 15 && a === 9) return dots(d.value);
  if (o.class === 15 && a === 3) return t.partners(d.value[0].value, d.value[1].value);
  if (o.class === 15 && a === 4) return t.contexts[d.value.slice(-2)] || d.value;
  if (o.class === 15 && a === 5) return [...d.value[0].value].map((b, i) => b === '1' ? CONFORMANCE[i] : '').filter(Boolean).join(', ');
  if (o.class === 15 && a === 6) return t.mechanisms[d.value.slice(-2)] || d.value;
  if (o.class === 15 && a === 8) return t.assocStates[d.value] || String(d.value);
  if (o.class === 70 && a === 3) return t.relayStates[d.value] || String(d.value);
  return Array.isArray(d.value) ? null : String(d.value);
}
