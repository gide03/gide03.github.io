// SPDX-License-Identifier: GPL-2.0-only
'use strict';
/* Splits a real HDLC or TCP wrapper frame into labelled groups of bytes.
 * A field is { k: colour group, b: bytes, d: () => [title, description], main? }. */
const isWrapper = bytes => bytes[0] === 0; // an HDLC frame starts with 7E
function dissect(bytes, ctx, continued) {
  const out = [], put = (k, b, d, main) => { if (b.length) out.push({ k, b, d, main }); };
  let p = 0;
  const take = n => bytes.slice(p, p += n);
  const address = () => { let n = 1; while (!(bytes[p + n - 1] & 1) && n < 4) n++; const b = take(n); return [b, b.reduce((a, x) => a * 128 + (x >> 1), 0)]; };

  if (isWrapper(bytes)) {
    const u16 = at => bytes[at] << 8 | bytes[at + 1], from = u16(2), to = u16(4), size = u16(6);
    put('link', take(2), () => t().wVersion);
    put('link', take(2), () => t().wFrom(from));
    put('link', take(2), () => t().wTo(to));
    put('link', take(2), () => t().wLength(size));
    apdu(bytes.slice(p), put, ctx, false);
    return { fields:out, seg:false };
  }
  put('link', take(1), () => t().flag);
  const f = take(2), len = (f[0] & 7) << 8 | f[1], seg = !!(f[0] & 8);
  put('link', f, () => t().fmt(len, seg));
  const [db, da] = address(), [sb, sa] = address();
  put('link', db, () => t().dst(da)); put('link', sb, () => t().src(sa));
  const c = bytes[p], info = !(c & 1), end = bytes.length - 3;
  put('link', take(1), () => info ? t().iframe(c >> 1 & 7, c >> 5) : (c & 15) === 1 ? t().rr(c >> 5) : c === 0x93 ? t().snrm : c === 0x73 ? t().ua : c === 0x53 ? t().disc : t().ctl, c === 0x93 || c === 0x53);
  if (p < end) {
    put('link', take(2), () => t().hcs);
    const body = bytes.slice(p, end);
    p = end;
    if (!info) put('link', body, () => t().hdlcp);
    else if (continued) put('data', body, () => t().part);
    else {
      put('llc', body.slice(0, 3), () => body[1] === 0xE6 ? t().llcq : t().llcr);
      apdu(body.slice(3), put, ctx, seg);
    }
  }
  put('link', take(2), () => t().fcs);
  put('link', take(1), () => t().flag);
  return { fields:out, seg };
}

function apdu(b, put, ctx, seg) {
  let p = 0;
  const tag = b[0], take = n => b.slice(p, p += n), svc = () => t().svc[tag];
  const result = () => { const c = b[p]; put('data', take(1), () => t().res(c, t().results[c] || t().other), c !== 0 || tag !== 0xC4); return c; };
  if (tag >= 0x60 && tag <= 0x63) {
    put('apdu', take(2), svc);
    while (p < b.length) {
      const g = b[p], n = 2 + b[p + 1];
      put(g === 0xAC || g === 0xA2 ? 'data' : 'apdu', take(n), () => t().ber[g] || t().ber.x, g === 0xA2);
    }
    return;
  }
  if (tag === 0xD8) { put('data', b, () => t().exc, true); return; }
  if ((tag === 0xC0 || tag === 0xC4) && b[1] === 2) { // block transfer
    const u32 = at => b.slice(at, at + 4).reduce((a, x) => a * 256 + x, 0);
    put('apdu', take(2), () => tag === 0xC0 ? t().next : t().withBlock, true);
    const inv = b[p]; put('apdu', take(1), () => t().inv(inv));
    if (tag === 0xC4) { const last = b[p]; put('apdu', take(1), () => t().last(last)); }
    const no = u32(p); put('apdu', take(4), () => t().blockNo(no));
    if (tag === 0xC0) return;
    const c = b[p]; put('data', take(1), () => t().res(c, t().results[c] || t().other));
    const n = b[p] & 128 ? b[p] & 127 : 0, size = n ? b.slice(p + 1, p + 1 + n).reduce((a, x) => a * 256 + x, 0) : b[p];
    put('data', b.slice(p), () => t().blockOf(size));
    return;
  }
  if (!T.en.svc[tag] || b[1] !== 1) { put('apdu', b, () => ['APDU', '']); return; }
  put('apdu', take(2), svc);
  const inv = b[p]; put('apdu', take(1), () => t().inv(inv));
  if (tag === 0xC4) { if (result() === 0) data(b.slice(p), put, ctx, seg); return; }
  if (tag === 0xC5) { result(); return; }
  if (tag === 0xC7) { result(); put('data', take(1), () => t().none); return; }
  const cls = b[p] << 8 | b[p + 1];
  put('apdu', take(2), () => t().cls(cls, t().classes[cls] || '?'));
  const ln = b.slice(p, p + 6).join('.');
  put('apdu', take(6), () => t().obis(ln, ctx.name));
  const a = b[p];
  put('apdu', take(1), () => tag === 0xC3 ? t().meth(a) : t().attr(a, t().attrs[cls]?.[a - 1] || '?'));
  put('apdu', take(1), () => tag === 0xC3 ? t().par : t().sel);
  if (tag !== 0xC0) data(b.slice(p), put, {}, seg);
}

function data(b, put, ctx, seg) {
  let d;
  try { d = decode(b); } catch { put('data', b, () => t().part, true); return; }
  const walk = (x, top) => {
    if (Array.isArray(x.value)) {
      put('data', b.slice(x.start, x.head), () => t().box(x.type, x.value.length), top);
      x.value.forEach(e => walk(e));
    } else put('data', b.slice(x.start, x.end), () => {
      const [h, s] = t().leaf(x.type, x.type === 'string' ? `"${x.value}"` : x.value);
      return [h, s + (top && ctx.scale ? ctx.scale(x.value) : '')];
    }, top);
  };
  walk(d, true);
  put('data', b.slice(d.end), () => ['', '']);
}
