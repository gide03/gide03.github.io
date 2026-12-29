// SPDX-License-Identifier: GPL-2.0-only
/* Translates the frames of one exchange to XML, with the tags of the Gurux DLMS translator
 * (its "simple XML"). A message split over HDLC segments is joined and shown with its last frame. */
import type { Frame } from '../engine';
import type { Dict } from '../i18n';
import { isWrapper, type Ctx } from './frames';
import { decode, hex, type Decoded } from './model';
import { dateTime, dots } from './values';

// Conformance block, first bit first.
const CONFORMANCE = ['ReservedZero', 'GeneralProtection', 'GeneralBlockTransfer', 'Read', 'Write', 'UnconfirmedWrite', 'DeltaValueEncoding', 'ReservedSeven', 'Attribute0SupportedWithSet',
  'PriorityMgmtSupported', 'Attribute0SupportedWithGet', 'BlockTransferWithGetOrRead', 'BlockTransferWithSetOrWrite', 'BlockTransferWithAction', 'MultipleReferences', 'InformationReport',
  'DataNotification', 'Access', 'ParameterizedAccess', 'Get', 'Set', 'SelectiveAccess', 'EventNotification', 'Action'];
const RESULTS: Record<number, string> = { 0:'Success', 1:'HardwareFault', 2:'TemporaryFailure', 3:'ReadWriteDenied', 4:'UndefinedObject', 9:'InconsistentClass', 11:'UnavailableObject', 12:'UnmatchedType',
  13:'AccessViolated', 14:'DataBlockUnavailable', 15:'LongGetOrReadAborted', 16:'NoLongGetOrReadInProgress', 17:'LongSetOrWriteAborted', 18:'NoLongSetOrWriteInProgress', 19:'DataBlockNumberInvalid' };
const CONTEXTS: Record<number, string> = { 1:'LN', 2:'SN', 3:'LN_WITH_CIPHERING', 4:'SN_WITH_CIPHERING' };
const MECHANISMS = ['None', 'Low', 'High', 'HighMD5', 'HighSHA1', 'HighGMAC', 'HighSHA256', 'HighECDSA'];
const TYPES: Record<string, string> = { 'bit-string':'BitString', array:'Array', structure:'Structure', boolean:'Boolean', int32:'Int32', uint32:'UInt32', 'octet-string':'OctetString', string:'String',
  int8:'Int8', int16:'Int16', uint8:'UInt8', uint16:'UInt16', int64:'Int64', uint64:'UInt64', enum:'Enum', float32:'Float32', float64:'Float64' };

const bare = (b: number[]) => hex(b).replaceAll(' ', '');
const number = (b: number[]) => b.reduce((a, x) => a * 256 + x, 0);
const two = (n: number) => bare([n]);
const upper = (n: number) => n.toString(16).toUpperCase();
const count = (n: number) => { const s = upper(n); return s.length % 2 ? '0' + s : s; };
const printable = (b: number[]) => b.length > 0 && b.every(x => x >= 0x20 && x < 0x7F);
const ascii = (b: number[]) => String.fromCharCode(...b);
const escape = (s: string) => s.replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]!);

class Writer {
  lines: string[] = [];
  depth = 0;
  constructor(readonly comments = true) {}
  line(s: string) { this.lines.push('  '.repeat(this.depth) + s); }
  leaf(tag: string, value: string | number, name = 'Value') { this.line(`<${tag} ${name}="${escape(String(value))}" />`); }
  // XML does not allow two hyphens in a row inside a comment, nor control characters anywhere.
  note(s: string | undefined) { if (s && this.comments) this.line(`<!-- ${s.replace(/[\x00-\x1f]/g, ' ').replace(/-(?=-)/g, '- ')} -->`); }
  box(tag: string, inside: () => void, attribute = '') {
    this.line(`<${tag}${attribute}>`);
    this.depth++; inside(); this.depth--;
    this.line(`</${tag}>`);
  }
}
// Reads a message from the start. Reading past its end throws, and the message is then shown as raw bytes.
class Reader {
  p = 0;
  constructor(readonly b: number[]) {}
  get left() { return this.b.length - this.p; }
  take(n: number) { if (n > this.left) throw RangeError('incomplete message'); return this.b.slice(this.p, this.p += n); }
  byte() { return this.take(1)[0]; }
  length() { const n = this.byte(); return n & 128 ? number(this.take(n & 127)) : n; }
  rest() { return this.take(this.left); }
}

/* ---------- Values ---------- */
function describe(d: Decoded, raw: number[]) {
  if (d.type === 'octet-string') {
    if (raw.length === 12 && number(raw.slice(0, 2)) > 1900 && raw[2] >= 1 && raw[2] <= 12 && raw[3] <= 31 && raw[5] < 24) return dateTime(d.value);
    return printable(raw) ? ascii(raw) : raw.length === 6 ? dots(d.value) : '';
  }
  // Up to 9 the hexadecimal number says the same.
  return typeof d.value === 'string' ? d.type.endsWith('int64') ? d.value : '' : typeof d.value === 'number' && !(d.value >= 0 && d.value < 10 && Number.isInteger(d.value)) ? String(d.value) : '';
}
function element(w: Writer, b: number[], d: Decoded, explained = '') {
  const tag = TYPES[d.type], raw = b.slice(d.head, d.end);
  if (d.type === 'null') w.line('<None />');
  else if (Array.isArray(d.value)) w.box(tag, () => d.value.forEach((x: Decoded) => element(w, b, x)), ` Qty="${count(d.value.length)}"`);
  else {
    // For a simple type, head is just after the type byte.
    w.note(explained || describe(d, raw));
    w.leaf(tag, d.type === 'boolean' || d.type === 'bit-string' ? d.value : d.type === 'string' ? raw.length && !printable(raw) ? hex(raw) : d.value : bare(raw));
  }
}
function value(w: Writer, r: Reader, explain?: (v: unknown) => string) {
  const d = decode(r.b, r.p);
  r.p = d.end;
  element(w, r.b, d, explain && !Array.isArray(d.value) ? explain(d.value).trim() : '');
}

/* ---------- Association messages ---------- */
function initiate(w: Writer, b: number[]) {
  const r = new Reader(b), tag = r.byte();
  if (tag === 0x0E) { serviceError(w, r); return; }
  if (tag !== 1 && tag !== 8) throw RangeError('not an initiate message');
  const request = tag === 1, word = request ? 'Proposed' : 'Negotiated';
  w.box(request ? 'InitiateRequest' : 'InitiateResponse', () => {
    if (request) {
      if (r.byte()) w.leaf('DedicatedKey', bare(r.take(r.length())));
      if (r.byte()) r.byte(); // response allowed, true when left out
    }
    if (r.byte()) w.leaf(word + 'QualityOfService', two(r.byte()));
    w.leaf(word + 'DlmsVersionNumber', two(r.byte()));
    r.take(2); // tag of the conformance block: 5F 1F, or 5F alone from an older client
    if (r.b[r.p - 1] === 0x1F) r.byte();
    r.byte(); // number of unused bits
    const bits = number(r.take(3));
    w.box(word + 'Conformance', () => CONFORMANCE.forEach((name, i) => { if (bits >> 23 - i & 1) w.leaf('ConformanceBit', name, 'Name'); }));
    const size = r.take(2);
    w.note(String(number(size)));
    w.leaf(word + 'MaxPduSize', bare(size));
    if (!request) w.leaf('VaaName', bare(r.take(2)));
  });
}
function serviceError(w: Writer, r: Reader) {
  w.box('ConfirmedServiceError', () => { w.leaf('Service', two(r.byte())); w.leaf('ServiceError', bare(r.take(2))); });
}
function association(w: Writer, r: Reader, tag: number, t: Dict) {
  const request = tag === 0x60, body = new Reader(r.take(r.length()));
  w.box(request ? 'AssociationRequest' : 'AssociationResponse', () => {
    while (body.left) {
      const g = body.byte(), v = body.take(body.length()), last = v[v.length - 1], inner = v.slice(2);
      if (g === 0xA1) w.leaf('ApplicationContextName', CONTEXTS[last] || bare(v));
      else if (g === 0x8A) w.leaf('SenderACSERequirements', '1');
      else if (g === 0x88) w.leaf('ResponderACSERequirement', '1');
      else if (g === 0x8B || g === 0x89) w.leaf('MechanismName', MECHANISMS[last] || bare(v));
      else if (g === 0xAC || g === 0xAA) { w.note(printable(inner) ? ascii(inner) : ''); w.leaf(g === 0xAC ? 'CallingAuthentication' : 'RespondingAuthentication', bare(inner)); }
      else if (g === 0xA2 && !request) { w.note(last ? t.failed : t.results[0]); w.leaf('AssociationResult', two(last)); }
      else if (g === 0xA3 && !request) w.box('ResultSourceDiagnostic', () => { if (last) w.note(t.diag[last]); w.leaf(v[0] === 0xA1 ? 'ACSEServiceUser' : 'ACSEServiceProvider', two(last)); });
      else if (g === 0xA6) w.leaf('CallingAPTitle', bare(inner));
      else if (g === 0xA4 && !request) w.leaf('RespondingAPTitle', bare(inner));
      else if (g === 0xBE) initiate(w, v.slice(2));
      else w.note(`${two(g)}: ${hex(v)}`);
    }
  });
}
function release(w: Writer, r: Reader, tag: number) {
  const request = tag === 0x62, body = new Reader(r.take(r.length()));
  w.box(request ? 'ReleaseRequest' : 'ReleaseResponse', () => {
    while (body.left) {
      const g = body.byte(), v = body.take(body.length()), reason = v[v.length - 1];
      if (g === 0x80) w.leaf('Reason', reason === 0 ? 'Normal' : reason === 1 ? request ? 'Urgent' : 'NotFinished' : 'UserDefined');
      else if (g === 0xBE) initiate(w, v.slice(2));
      else w.note(`${two(g)}: ${hex(v)}`);
    }
  });
}

/* ---------- GET, SET and ACTION ---------- */
interface Block { last: boolean; no: number; raw: number[] }
function service(w: Writer, r: Reader, tag: number, ctx: Ctx, t: Dict): Block | null {
  const kind = r.byte(), invoke = () => w.leaf('InvokeIdAndPriority', two(r.byte()));
  const result = (c: number) => RESULTS[c] || 'OtherReason';
  const open = (name: string, sort: string, inside: () => void) => w.box(name, () => w.box(name + sort, () => { invoke(); inside(); }));
  const target = (method: boolean) => w.box(method ? 'MethodDescriptor' : 'AttributeDescriptor', () => {
    const cls = r.take(2), ln = r.take(6), n = r.byte(), c = number(cls);
    w.note(t.classes[c]); w.leaf('ClassId', bare(cls));
    w.note(ln.join('.') + (ctx.name ? `, ${ctx.name}` : '')); w.leaf('InstanceId', bare(ln));
    w.note(method ? t.methods[c]?.[n] : t.attrs[c]?.[n - 1]); w.leaf(method ? 'MethodId' : 'AttributeId', two(n));
  });
  const selection = () => { if (r.byte()) w.box('AccessSelection', () => { w.leaf('AccessSelector', two(r.byte())); w.box('AccessParameters', () => value(w, r)); }); };
  const dataOrError = () => { if (r.byte()) w.leaf('DataAccessError', result(r.byte())); else w.box('Data', () => value(w, r, ctx.scale ? v => ctx.scale!(t, v) : undefined)); };
  const blockNumber = () => { const b = r.take(4); w.leaf('BlockNumber', bare(b)); return number(b); };
  const blockHead = () => { const last = r.byte(); w.leaf('LastBlock', two(last)); return { last:last !== 0, no:blockNumber() }; };
  const raw = () => { const b = r.take(r.length()); w.leaf('RawData', bare(b)); return b; };
  let block: Block | null = null;

  switch (tag << 8 | kind) {
    case 0xC001: open('GetRequest', 'Normal', () => { target(false); selection(); }); break;
    case 0xC002: open('GetRequest', 'ForNextDataBlock', blockNumber); break;
    case 0xC401: open('GetResponse', 'Normal', () => w.box('Result', dataOrError)); break;
    case 0xC402: open('GetResponse', 'withDataBlock', () => w.box('Result', () => {
      const head = blockHead();
      if (r.byte()) w.leaf('DataAccessError', result(r.byte()));
      else w.box('Result', () => { block = { ...head, raw:raw() }; });
    })); break;
    case 0xC101: open('SetRequest', 'Normal', () => { target(false); selection(); w.box('Value', () => value(w, r)); }); break;
    case 0xC102: open('SetRequest', 'FirstDataBlock', () => { target(false); selection(); w.box('DataBlock', () => { block = { ...blockHead(), raw:raw() }; }); }); break;
    case 0xC103: open('SetRequest', 'WithDataBlock', () => w.box('DataBlock', () => { block = { ...blockHead(), raw:raw() }; })); break;
    case 0xC501: open('SetResponse', 'Normal', () => w.leaf('Result', result(r.byte()))); break;
    case 0xC502: open('SetResponse', 'DataBlock', blockNumber); break;
    case 0xC503: open('SetResponse', 'WithLastDataBlock', () => { w.leaf('Result', result(r.byte())); blockNumber(); }); break;
    case 0xC301: open('ActionRequest', 'Normal', () => { target(true); if (r.byte()) w.box('MethodInvocationParameters', () => value(w, r)); }); break;
    case 0xC701: open('ActionResponse', 'Normal', () => { w.leaf('Result', result(r.byte())); if (r.left && r.byte()) w.box('ReturnParameters', dataOrError); }); break;
    default: throw RangeError('service not known');
  }
  return block;
}
function message(w: Writer, b: number[], ctx: Ctx, t: Dict): Block | null {
  const { depth } = w, from = w.lines.length;
  try {
    const r = new Reader(b), tag = r.byte();
    let block: Block | null = null;
    if (tag === 0x60 || tag === 0x61) association(w, r, tag, t);
    else if (tag === 0x62 || tag === 0x63) release(w, r, tag);
    else if (tag === 0x0E) serviceError(w, r);
    else if (tag === 0xD8) w.box('ExceptionResponse', () => {
      const state = r.byte(), error = r.byte();
      w.leaf('StateError', ['', 'ServiceNotAllowed', 'ServiceUnknown'][state] || two(state));
      w.leaf('ServiceError', ['', 'OperationNotPossible', 'ServiceNotSupported', 'OtherReason'][error] || two(error));
      r.rest();
    });
    else block = service(w, r, tag, ctx, t);
    if (r.left) throw RangeError('bytes left over');
    return block;
  } catch {
    // Take back what was written and show the bytes: better than half a message.
    w.lines.length = from; w.depth = depth;
    w.note(t.xmlRaw); w.leaf('RawData', bare(b));
    return null;
  }
}

/* ---------- Frames ---------- */
// The parameters of SNRM and UA: 81 80, length, then tag, length and value of each.
function linkParameters(w: Writer, b: number[]) {
  const names: Record<number, string> = { 5:'MaxInfoTX', 6:'MaxInfoRX', 7:'WindowSizeTX', 8:'WindowSizeRX' };
  for (let p = 3; p + 1 < b.length; p += 2 + b[p + 1]) if (names[b[p]]) w.leaf(names[b[p]], number(b.slice(p + 2, p + 2 + b[p + 1])));
}
export function toXml(frames: Frame[], ctx: Ctx, t: Dict) {
  const w = new Writer(), parts: Record<string, number[]> = {};
  let blocks: number[] = [];
  const pdu = (b: number[]) => w.box('PDU', () => {
    const block = message(w, b, ctx, t);
    if (!block) return;
    blocks = block.no === 1 ? [...block.raw] : [...blocks, ...block.raw];
    if (block.last) whole(blocks);
  });
  // The value that the blocks carry together, in one comment because it is not in this message.
  const whole = (b: number[]) => {
    const inner = new Writer(false);
    try { value(inner, new Reader(b)); } catch { return; }
    w.line(`<!-- ${t.xmlWhole}`);
    for (const s of inner.lines) w.line('  ' + s.replace(/-(?=-)/g, '- '));
    w.line('-->');
  };
  const address = (tag: string, n: number) => w.leaf(tag, upper(n));

  w.box('Messages', () => {
    for (const [dir, b] of frames) {
      w.note(dir ? t.toClient : t.toMeter);
      if (isWrapper(b)) {
        const u16 = (at: number) => b[at] << 8 | b[at + 1];
        w.box('WRAPPER', () => { address('SourceAddress', u16(2)); address('TargetAddress', u16(4)); pdu(b.slice(8)); }, ` len="${upper(u16(6))}"`);
        continue;
      }
      let p = 3;
      const next = () => { let n = 0, x; do { x = b[p++]; n = n * 128 + (x >> 1); } while (!(x & 1) && p < b.length); return n; };
      const to = next(), from = next(), control = b[p++], body = b.slice(p + 2, -3), segmented = !!(b[1] & 8);
      w.box('HDLC', () => {
        address('TargetAddress', to); address('SourceAddress', from);
        const type = () => w.leaf('FrameType', two(control));
        if (!(control & 1)) {
          w.note(`N(S): ${control >> 1 & 7} N(R): ${control >> 5}`); type();
          const key = String(!!dir), joined = parts[key] = [...parts[key] || [], ...body];
          if (segmented) { w.note(t.xmlSegment); return; }
          delete parts[key];
          pdu(joined.slice(3)); // without the LLC header
        } else if ((control & 15) === 1) { w.note(`Receive ready. N(R): ${control >> 5}`); type(); }
        else {
          const name = ({ 0x93:'Snrm', 0x73:'Ua', 0x53:'DisconnectRequest', 0x1F:'DisconnectMode', 0x97:'UnacceptableFrame' } as Record<number, string>)[control];
          type();
          if (name) w.box(name, () => { if (control === 0x93 || control === 0x73) linkParameters(w, body); });
        }
      }, ` len="${upper((b[1] & 7) << 8 | b[2])}"`);
    }
  });
  return w.lines.join('\n');
}
