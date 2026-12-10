'use strict';
// API running machine: gRPC over HTTP/2 from an imported .proto file. Reads proto3 (and the proto2
// basics): packages, messages (nested), enums, repeated and packed fields, maps, oneof, and
// services. Calls unary, server-streaming, client-streaming and bidirectional methods with JSON
// messages, and reports grpc-status, grpc-message, headers and trailers. Server reflection and
// imports of other .proto files are not built: they say so.
const http2 = require('node:http2');

const SCALAR = { double: 1, float: 5, int32: 0, int64: 0, uint32: 0, uint64: 0, sint32: 0, sint64: 0, fixed32: 5, fixed64: 1, sfixed32: 5, sfixed64: 1, bool: 0, string: 2, bytes: 2 };
const STATUS = ['OK', 'CANCELLED', 'UNKNOWN', 'INVALID_ARGUMENT', 'DEADLINE_EXCEEDED', 'NOT_FOUND', 'ALREADY_EXISTS', 'PERMISSION_DENIED', 'RESOURCE_EXHAUSTED', 'FAILED_PRECONDITION', 'ABORTED', 'OUT_OF_RANGE', 'UNIMPLEMENTED', 'INTERNAL', 'UNAVAILABLE', 'DATA_LOSS', 'UNAUTHENTICATED'];

// ---------- .proto parsing ----------
function tokenize(src) {
  const toks = []; const re = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[A-Za-z_][\w.]*|-?\d[\w.]*|[{}()\[\];=<>,]/y;
  let line = 1; re.lastIndex = 0;
  while (re.lastIndex < src.length) {
    const at = re.lastIndex; const m = re.exec(src);
    if (!m) throw new Error(`The .proto file has an unexpected character on line ${line}.`);
    const t = m[0]; if (!/^(\s|\/\/|\/\*)/.test(t)) toks.push({ t, line });
    line += (t.match(/\n/g) || []).length; if (re.lastIndex === at) break;
  }
  return toks;
}
function parseProto(src) {
  const toks = tokenize(String(src)); let i = 0;
  const peek = () => (toks[i] || { t: '' }).t;
  const next = () => { if (i >= toks.length) throw new Error('The .proto file ends too early.'); return toks[i++].t; };
  const expect = (x) => { const tk = toks[i]; if (!tk || tk.t !== x) throw new Error(`Expected "${x}" on line ${tk ? tk.line : 'end'} of the .proto file.`); i++; };
  const skipStatement = () => { let depth = 0; while (i < toks.length) { const t = next(); if (t === '{') depth++; else if (t === '}') { if (--depth <= 0) return; } else if (t === ';' && depth === 0) return; } };
  const skipOptions = () => { if (peek() === '[') { let d = 0; do { const t = next(); if (t === '[') d++; else if (t === ']') d--; } while (d > 0); } };
  const out = { package: '', syntax: 'proto2', messages: {}, enums: {}, services: [], imports: [] };
  const qual = (scope, name) => (scope ? scope + '.' + name : name);
  function parseEnum(scope) { const name = next(); const full = qual(scope, name); const values = {}; expect('{'); while (peek() !== '}') { const k = next(); if (k === 'option' || k === 'reserved') { skipStatement(); continue; } if (k === ';') continue; expect('='); values[k] = Number(next()); skipOptions(); expect(';'); } expect('}'); out.enums[full] = values; }
  function parseMessage(scope) {
    const name = next(); const full = qual(scope, name); const msg = { name: full, fields: [] }; out.messages[full] = msg; expect('{');
    const field = (label, oneof) => {
      let type = next(); let keyType = null;
      if (type === 'map') { expect('<'); keyType = next(); expect(','); type = next(); expect('>'); }
      const fname = next(); expect('='); const no = Number(next()); let packed = null;
      if (peek() === '[') { const st = i; skipOptions(); const opt = toks.slice(st, i).map((x) => x.t).join(' '); if (/packed\s*=\s*false/.test(opt)) packed = false; else if (/packed\s*=\s*true/.test(opt)) packed = true; }
      expect(';'); msg.fields.push({ name: fname, no, type, keyType, repeated: label === 'repeated' || !!keyType, map: !!keyType, packed, oneof: oneof || null, scope: full });
    };
    while (peek() !== '}') {
      const t = peek();
      if (t === 'message') { next(); parseMessage(full); }
      else if (t === 'enum') { next(); parseEnum(full); }
      else if (t === 'oneof') { next(); const on = next(); expect('{'); while (peek() !== '}') { if (peek() === 'option') { skipStatement(); continue; } field('optional', on); } expect('}'); }
      else if (t === 'option' || t === 'reserved' || t === 'extensions' || t === 'extend') skipStatement();
      else if (t === ';') next();
      else if (t === 'repeated' || t === 'optional' || t === 'required') { next(); field(t); }
      else field('');
    }
    expect('}');
  }
  while (i < toks.length) {
    const t = next();
    if (t === 'syntax') { expect('='); out.syntax = next().replace(/["']/g, ''); expect(';'); }
    else if (t === 'package') { out.package = next(); expect(';'); }
    else if (t === 'import') { let x = next(); if (x === 'public' || x === 'weak') x = next(); out.imports.push(x.replace(/["']/g, '')); expect(';'); }
    else if (t === 'option') skipStatement();
    else if (t === 'message') parseMessage(out.package);
    else if (t === 'enum') parseEnum(out.package);
    else if (t === 'service') {
      const name = next(); const svc = { name: qual(out.package, name), methods: [] }; expect('{');
      while (peek() !== '}') {
        const k = next();
        if (k === 'rpc') { const mname = next(); expect('('); let cs = false; if (peek() === 'stream') { next(); cs = true; } const inT = next(); expect(')'); expect('returns'); expect('('); let ss = false; if (peek() === 'stream') { next(); ss = true; } const outT = next(); expect(')'); if (peek() === '{') skipStatement(); else expect(';'); svc.methods.push({ name: mname, input: inT, output: outT, clientStreaming: cs, serverStreaming: ss, path: '/' + svc.name + '/' + mname }); }
        else if (k === 'option') skipStatement(); else if (k === ';') continue; else throw new Error(`Unexpected "${k}" in service ${name}.`);
      }
      expect('}'); out.services.push(svc);
    } else if (t === ';') continue;
    else throw new Error(`Unexpected "${t}" at the top of the .proto file.`);
  }
  // Resolve type names to fully qualified names, following protobuf's scope rules.
  const resolve = (name, scope) => {
    if (SCALAR[name] !== undefined) return { kind: 'scalar', name };
    if (name.startsWith('.')) name = name.slice(1);
    const parts = (scope || '').split('.').filter(Boolean);
    for (let k = parts.length; k >= 0; k--) { const cand = parts.slice(0, k).concat(name).join('.'); if (out.messages[cand]) return { kind: 'message', name: cand }; if (out.enums[cand]) return { kind: 'enum', name: cand }; }
    if (/^google\.protobuf\./.test(name)) return { kind: 'missing', name, why: `${name} comes from Google's well-known types, which are not built in yet.` };
    return { kind: 'missing', name, why: `The type ${name} is not in this .proto file${out.imports.length ? ' (imports are not read: ' + out.imports.join(', ') + ')' : ''}.` };
  };
  for (const m of Object.values(out.messages)) for (const f of m.fields) { f.t = resolve(f.type, f.scope); if (f.map) f.k = resolve(f.keyType, f.scope); }
  for (const s of out.services) for (const m of s.methods) { m.in = resolve(m.input, out.package); m.out = resolve(m.output, out.package); }
  return out;
}

// ---------- protobuf wire format ----------
const BI = (v) => { try { return BigInt(typeof v === 'string' ? v.trim() : Math.trunc(Number(v))); } catch { throw new Error(`"${v}" is not a whole number.`); } };
function varint(n) { n = BigInt.asUintN(64, BigInt(n)); const out = []; do { let b = Number(n & 0x7fn); n >>= 7n; if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); }
const tag = (no, wt) => varint((BigInt(no) << 3n) | BigInt(wt));
function encScalar(type, v) {
  switch (type) {
    case 'string': return Buffer.from(String(v), 'utf8');
    case 'bytes': return Buffer.from(String(v), 'base64');
    case 'bool': return varint(v === true || v === 'true' ? 1 : 0);
    case 'int32': case 'int64': case 'uint32': case 'uint64': return varint(BI(v));
    case 'sint32': case 'sint64': { const n = BI(v); return varint(n >= 0n ? n << 1n : (-n << 1n) - 1n); }
    case 'fixed32': { const b = Buffer.alloc(4); b.writeUInt32LE(Number(v) >>> 0); return b; }
    case 'sfixed32': { const b = Buffer.alloc(4); b.writeInt32LE(Number(v) | 0); return b; }
    case 'fixed64': { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt.asUintN(64, BI(v))); return b; }
    case 'sfixed64': { const b = Buffer.alloc(8); b.writeBigInt64LE(BI(v)); return b; }
    case 'float': { const b = Buffer.alloc(4); b.writeFloatLE(Number(v)); return b; }
    case 'double': { const b = Buffer.alloc(8); b.writeDoubleLE(Number(v)); return b; }
    default: throw new Error('Unknown scalar ' + type);
  }
}
function encode(proto, typeName, obj, path = typeName) {
  const m = proto.messages[typeName]; if (!m) throw new Error(`The message type ${typeName} is not defined.`);
  if (obj == null || typeof obj !== 'object' || Array.isArray(obj)) throw new Error(`${path} must be a JSON object.`);
  const known = new Set(m.fields.map((f) => f.name)); for (const k of Object.keys(obj)) if (!known.has(k)) throw new Error(`${path} has no field "${k}".`);
  const parts = [];
  const one = (f, v, p) => {
    if (f.t.kind === 'missing') throw new Error(f.t.why);
    if (f.t.kind === 'message') { const b = encode(proto, f.t.name, v, p); return Buffer.concat([tag(f.no, 2), varint(b.length), b]); }
    if (f.t.kind === 'enum') { const vals = proto.enums[f.t.name]; const n = typeof v === 'number' ? v : vals[v]; if (n === undefined) throw new Error(`${p} must be one of ${Object.keys(vals).join(', ')}.`); return Buffer.concat([tag(f.no, 0), varint(n)]); }
    const wt = SCALAR[f.type]; const b = encScalar(f.type, v);
    return wt === 2 ? Buffer.concat([tag(f.no, 2), varint(b.length), b]) : Buffer.concat([tag(f.no, wt), b]);
  };
  for (const f of m.fields) {
    const v = obj[f.name]; if (v === undefined || v === null) continue;
    const p = path + '.' + f.name;
    if (f.map) {
      if (typeof v !== 'object') throw new Error(`${p} must be an object.`);
      for (const [k, val] of Object.entries(v)) {
        const kf = { no: 1, type: f.keyType, t: f.k }, vf = { no: 2, type: f.type, t: f.t };
        const entry = Buffer.concat([one(kf, f.k.name === 'bool' ? k === 'true' : k, p + '.key'), one(vf, val, p + '[' + k + ']')]);
        parts.push(tag(f.no, 2), varint(entry.length), entry);
      }
    } else if (f.repeated) {
      if (!Array.isArray(v)) throw new Error(`${p} must be a list.`);
      const scalarPackable = (f.t.kind === 'enum' || (f.t.kind === 'scalar' && SCALAR[f.type] !== 2));
      if (scalarPackable && f.packed !== false && (proto.syntax === 'proto3' || f.packed === true)) {
        const body = Buffer.concat(v.map((x) => (f.t.kind === 'enum' ? varint(typeof x === 'number' ? x : proto.enums[f.t.name][x]) : encScalar(f.type, x))));
        parts.push(tag(f.no, 2), varint(body.length), body);
      } else v.forEach((x, j) => parts.push(one(f, x, p + '[' + j + ']')));
    } else parts.push(one(f, v, p));
  }
  return Buffer.concat(parts);
}
function readVarint(buf, pos) { let r = 0n, s = 0n, b; do { if (pos.i >= buf.length) throw new Error('A protobuf varint ends too early.'); b = buf[pos.i++]; r |= BigInt(b & 0x7f) << s; s += 7n; } while (b & 0x80); return r; }
const num64 = (n, signed) => { const v = signed ? BigInt.asIntN(64, n) : BigInt.asUintN(64, n); return v >= BigInt(Number.MIN_SAFE_INTEGER) && v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : String(v); };
function decScalar(type, wt, buf, pos) {
  if (wt === 0) { const n = readVarint(buf, pos); switch (type) { case 'bool': return n !== 0n; case 'int32': return Number(BigInt.asIntN(32, n)); case 'uint32': return Number(BigInt.asUintN(32, n)); case 'sint32': case 'sint64': { const z = (n >> 1n) ^ -(n & 1n); return num64(z, true); } case 'uint64': return num64(n, false); default: return num64(n, true); } }
  if (wt === 5) { const v = type === 'float' ? buf.readFloatLE(pos.i) : type === 'sfixed32' ? buf.readInt32LE(pos.i) : buf.readUInt32LE(pos.i); pos.i += 4; return v; }
  if (wt === 1) { const v = type === 'double' ? buf.readDoubleLE(pos.i) : type === 'sfixed64' ? num64(buf.readBigInt64LE(pos.i), true) : num64(buf.readBigUInt64LE(pos.i), false); pos.i += 8; return v; }
  throw new Error('Unexpected wire type ' + wt);
}
function decode(proto, typeName, buf) {
  const m = proto.messages[typeName]; const out = {}; const pos = { i: 0 };
  const byNo = new Map(m ? m.fields.map((f) => [f.no, f]) : []);
  while (pos.i < buf.length) {
    const key = readVarint(buf, pos); const no = Number(key >> 3n); const wt = Number(key & 7n); const f = byNo.get(no);
    let raw = null;
    if (wt === 2) { const len = Number(readVarint(buf, pos)); raw = buf.subarray(pos.i, pos.i + len); pos.i += len; }
    if (!f) { if (wt === 0) readVarint(buf, pos); else if (wt === 1) pos.i += 8; else if (wt === 5) pos.i += 4; (out._unknownFields = out._unknownFields || []).push(no); continue; }
    const val = (sub) => {
      if (f.t.kind === 'message') return decode(proto, f.t.name, sub);
      if (f.t.kind === 'enum') { const n = Number(readVarint(sub.buf, sub.pos)); const name = Object.keys(proto.enums[f.t.name]).find((k) => proto.enums[f.t.name][k] === n); return name || n; }
      if (f.type === 'string') return sub.toString('utf8');
      if (f.type === 'bytes') return sub.toString('base64');
      return null;
    };
    if (f.map) {
      const ep = { i: 0 }; let k, v;
      while (ep.i < raw.length) { const kk = readVarint(raw, ep); const n = Number(kk >> 3n), w = Number(kk & 7n); let r = null; if (w === 2) { const l = Number(readVarint(raw, ep)); r = raw.subarray(ep.i, ep.i + l); ep.i += l; } const ft = n === 1 ? { type: f.keyType, t: f.k } : { type: f.type, t: f.t }; const got = r ? (ft.t.kind === 'message' ? decode(proto, ft.t.name, r) : ft.type === 'bytes' ? r.toString('base64') : r.toString('utf8')) : ft.t.kind === 'enum' ? Number(readVarint(raw, ep)) : decScalar(ft.type, w, raw, ep); if (n === 1) k = got; else v = got; }
      (out[f.name] = out[f.name] || {})[String(k)] = v; continue;
    }
    let value;
    if (raw && (f.t.kind === 'message' || f.type === 'string' || f.type === 'bytes')) value = val(raw);
    else if (raw) { const pp = { i: 0 }; const list = []; while (pp.i < raw.length) list.push(f.t.kind === 'enum' ? (() => { const n = Number(readVarint(raw, pp)); return Object.keys(proto.enums[f.t.name]).find((k) => proto.enums[f.t.name][k] === n) || n; })() : decScalar(f.type, SCALAR[f.type], raw, pp)); if (f.repeated) { (out[f.name] = out[f.name] || []).push(...list); continue; } value = list[list.length - 1]; }
    else if (f.t.kind === 'enum') { const n = Number(readVarint(buf, pos)); value = Object.keys(proto.enums[f.t.name]).find((k) => proto.enums[f.t.name][k] === n) || n; }
    else value = decScalar(f.type, wt, buf, pos);
    if (f.repeated) (out[f.name] = out[f.name] || []).push(value); else out[f.name] = value;
  }
  return out;
}
// A JSON skeleton for a message, so the editor starts with every field.
function sample(proto, typeName, depth = 0) {
  const m = proto.messages[typeName]; if (!m || depth > 4) return {};
  const o = {};
  for (const f of m.fields) {
    let v = f.t.kind === 'message' ? sample(proto, f.t.name, depth + 1) : f.t.kind === 'enum' ? Object.keys(proto.enums[f.t.name])[0] : f.t.kind === 'missing' ? null : f.type === 'string' ? '' : f.type === 'bool' ? false : f.type === 'bytes' ? '' : 0;
    if (f.map) v = {}; else if (f.repeated) v = [];
    o[f.name] = v;
  }
  return o;
}

// ---------- calling ----------
const frame = (b) => { const h = Buffer.alloc(5); h.writeUInt32BE(b.length, 1); return Buffer.concat([h, b]); };
// opts: { address (http://host:port or https://), proto, method (Service/Method path), messages:
// [json], metadata: [{key,value}], deadlineMs, verifyTls, onEvent, signal }
function call(opts) {
  const { proto } = opts;
  const svc = proto.services.find((s) => opts.method.startsWith('/' + s.name + '/')) || null;
  const m = svc && svc.methods.find((x) => x.path === opts.method);
  if (!m) return Promise.reject(new Error(`The method ${opts.method} is not in this .proto file.`));
  for (const t of [m.in, m.out]) if (t.kind === 'missing') return Promise.reject(new Error(t.why));
  const msgs = [].concat(opts.messages || [{}]);
  if (!m.clientStreaming && msgs.length !== 1) return Promise.reject(new Error(`${m.name} takes exactly one message.`));
  let bodies; try { bodies = msgs.map((x, j) => frame(encode(proto, m.in.name, x, 'message' + (msgs.length > 1 ? '[' + j + ']' : '')))); } catch (e) { return Promise.reject(e); }
  const u = new URL(opts.address);
  if (!/^https?:$/.test(u.protocol)) return Promise.reject(new Error('A gRPC address starts with http:// (plain text) or https:// (TLS).'));
  return new Promise((resolve, reject) => {
    const t0 = Date.now(); const ev = (e) => { try { opts.onEvent && opts.onEvent(Object.assign({ at: Date.now() - t0 }, e)); } catch { /* page gone */ } };
    const session = http2.connect(u.origin, { rejectUnauthorized: opts.verifyTls !== false });
    let done = false, timer = null; const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); try { session.close(); } catch { /* gone */ } fn(v); };
    session.on('error', (e) => finish(reject, new Error('The gRPC connection failed: ' + e.message)));
    const headers = { ':method': 'POST', ':path': m.path, 'content-type': 'application/grpc+proto', te: 'trailers', 'user-agent': 'MaterialVmLabs-API/1.0' };
    if (opts.deadlineMs) headers['grpc-timeout'] = Math.max(1, Math.round(opts.deadlineMs)) + 'm';
    for (const h of opts.metadata || []) if (h && h.key && !h.disabled) { const k = String(h.key).toLowerCase(); if (/^(:|content-type$|te$|grpc-)/.test(k)) return finish(reject, new Error(`The metadata key ${h.key} is reserved.`)); headers[k] = String(h.value); }
    const stream = session.request(headers);
    timer = setTimeout(() => { stream.close(http2.constants.NGHTTP2_CANCEL); finish(reject, new Error('No answer within the deadline.')); }, (opts.deadlineMs || 30000) + 2000);
    if (opts.signal) opts.signal.addEventListener('abort', () => { stream.close(http2.constants.NGHTTP2_CANCEL); finish(reject, new Error('Cancelled.')); }, { once: true });
    let head = {}; const responses = []; let buf = Buffer.alloc(0);
    stream.on('response', (h) => { head = h; ev({ type: 'headers', headers: Object.fromEntries(Object.entries(h).filter(([k]) => !k.startsWith(':'))) }); });
    stream.on('data', (c) => {
      buf = Buffer.concat([buf, c]);
      while (buf.length >= 5) {
        const len = buf.readUInt32BE(1); if (buf.length < 5 + len) break;
        if (buf[0] & 1) { finish(reject, new Error('The server compressed a message; compressed gRPC messages are not built yet.')); return; }
        const msg = decode(proto, m.out.name, buf.subarray(5, 5 + len)); buf = buf.subarray(5 + len);
        responses.push(msg); ev({ type: 'message', dir: 'in', data: msg });
      }
    });
    stream.on('trailers', (tr) => { head = Object.assign({}, head, tr); });
    stream.on('error', (e) => finish(reject, e));
    stream.on('close', () => {
      const code = Number(head['grpc-status'] !== undefined ? head['grpc-status'] : NaN);
      const http = Number(head[':status']);
      if (Number.isNaN(code)) return finish(reject, new Error(`The server answered HTTP ${http || '?'} without a gRPC status; is this a gRPC server?`));
      const trailers = Object.fromEntries(Object.entries(head).filter(([k]) => !k.startsWith(':')));
      finish(resolve, { status: code, statusName: STATUS[code] || 'UNKNOWN', message: head['grpc-message'] ? decodeURIComponent(head['grpc-message']) : '', responses, trailers, time: Date.now() - t0, method: { name: m.name, clientStreaming: m.clientStreaming, serverStreaming: m.serverStreaming } });
    });
    for (const b of bodies) { stream.write(b); ev({ type: 'message', dir: 'out' }); }
    stream.end();
  });
}

const REFLECTION_UNBUILT = 'Server reflection is not built yet; import the service\'s .proto file instead.';
module.exports = { parseProto, encode, decode, sample, call, STATUS, REFLECTION_UNBUILT, _internal: { varint, frame } };
