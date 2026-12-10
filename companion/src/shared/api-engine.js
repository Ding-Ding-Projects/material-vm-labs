'use strict';
// API running machine: the parts that touch the network or start processes. Shared by the
// main process (api-ipc.js) and the command-line runner (src/api-cli/run.mjs). No Electron here.
//  - send(built, opts)        one HTTP(S) request with phase timings, redirects, digest, cookies
//  - fetchOAuth2Token(p)      client credentials, password and refresh-token grants
//  - Sandbox                  runs pre-request and test scripts in a separate permission-limited process
//  - runCollection(opts)      the collection runner: iterations, data rows, delays, flow control
//  - startMock(collection)    a local mock server answering from saved examples
//  - openSocket / openSse     WebSocket and server-sent events sessions
const http = require('node:http');
const https = require('node:https');
const http2 = require('node:http2');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const core = require('./api-core');

const LIMITS = { bodyBytes: 50 * 1024 * 1024, previewBytes: 5 * 1024 * 1024, redirects: 10, timeoutMs: 30000 };

// ---------- cookies ----------
class CookieJar {
  constructor(list) { this.list = Array.isArray(list) ? list : []; }
  take(url, setCookie) {
    const u = new URL(url);
    for (const line of [].concat(setCookie || [])) {
      const [pair, ...attrs] = String(line).split(';');
      const j = pair.indexOf('='); if (j <= 0) continue;
      const c = { name: pair.slice(0, j).trim(), value: pair.slice(j + 1).trim(), domain: u.hostname, path: '/', secure: false, httpOnly: false, expires: null, hostOnly: true };
      for (const a of attrs) {
        const [k, ...v] = a.split('='); const key = k.trim().toLowerCase(), val = v.join('=').trim();
        if (key === 'domain' && val) { c.domain = val.replace(/^\./, '').toLowerCase(); c.hostOnly = false; }
        else if (key === 'path' && val) c.path = val;
        else if (key === 'secure') c.secure = true;
        else if (key === 'httponly') c.httpOnly = true;
        else if (key === 'max-age') c.expires = Date.now() + Number(val) * 1000;
        else if (key === 'expires') { const t = Date.parse(val); if (!Number.isNaN(t)) c.expires = t; }
      }
      // A cookie for another site is refused, as a browser would.
      if (!c.hostOnly && !(u.hostname === c.domain || u.hostname.endsWith('.' + c.domain))) continue;
      this.list = this.list.filter((x) => !(x.name === c.name && x.domain === c.domain && x.path === c.path));
      if (c.expires === null || c.expires > Date.now()) this.list.push(c);
    }
  }
  header(url) {
    const u = new URL(url); const now = Date.now();
    this.list = this.list.filter((c) => c.expires === null || c.expires > now);
    const m = this.list.filter((c) => (c.hostOnly ? u.hostname === c.domain : u.hostname === c.domain || u.hostname.endsWith('.' + c.domain)) && u.pathname.startsWith(c.path) && (!c.secure || u.protocol === 'https:'));
    return m.map((c) => c.name + '=' + c.value).join('; ');
  }
  forUrl(url) { const h = this.header(url); return h ? h.split('; ').map((kv) => { const j = kv.indexOf('='); return { name: kv.slice(0, j), value: kv.slice(j + 1) }; }) : []; }
}

// ---------- one request ----------
function multipartBuffer(body) {
  const chunks = [];
  for (const p of body.parts) {
    chunks.push(Buffer.from(`--${body.boundary}\r\nContent-Disposition: form-data; name="${String(p.name).replace(/"/g, '%22')}"`));
    if (p.file) {
      const src = Array.isArray(p.file) ? p.file[0] : p.file;
      if (!src || !fs.existsSync(src)) throw new Error(`The form file "${src || ''}" does not exist.`);
      chunks.push(Buffer.from(`; filename="${path.basename(src).replace(/"/g, '%22')}"\r\nContent-Type: application/octet-stream\r\n\r\n`), fs.readFileSync(src), Buffer.from('\r\n'));
    } else chunks.push(Buffer.from(`\r\n\r\n${p.value}\r\n`));
  }
  chunks.push(Buffer.from(`--${body.boundary}--\r\n`));
  return Buffer.concat(chunks);
}
function bodyBuffer(body) {
  if (!body) return null;
  if (body.kind === 'text') return Buffer.from(body.text, 'utf8');
  if (body.kind === 'multipart') return multipartBuffer(body);
  if (body.kind === 'file') { const src = Array.isArray(body.file) ? body.file[0] : body.file; if (!src || !fs.existsSync(src)) throw new Error(`The body file "${src || ''}" does not exist.`); return fs.readFileSync(src); }
  return null;
}
// HTTP/2 (opts.httpVersion '2'): one session per request, h2 over TLS or h2c in the clear.
function once2(method, url, headers, buf, opts) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return reject(new Error('HTTP/2 needs an http or https address.'));
    const t = { start: process.hrtime.bigint() }; const ms = (a, b) => (a && b ? Number(b - a) / 1e6 : 0);
    const session = http2.connect(u.origin, { rejectUnauthorized: opts.verifyTls !== false, ca: opts.ca, cert: opts.cert, key: opts.key });
    const fail = (e) => { try { session.destroy(); } catch { /* gone */ } reject(e); };
    session.on('error', (e) => fail(/ALPN|protocol/i.test(e.message) ? new Error('The server did not agree to HTTP/2: ' + e.message) : e));
    session.on('connect', () => { t.tcp = process.hrtime.bigint(); });
    const h = { ':method': method, ':path': u.pathname + u.search };
    for (const [k, v] of Object.entries(headers)) if (!/^(host|connection|keep-alive|transfer-encoding|upgrade|proxy-connection)$/i.test(k)) h[k.toLowerCase()] = v;
    const req = session.request(h);
    const timer = setTimeout(() => fail(new Error(`No answer within ${(opts.timeoutMs || LIMITS.timeoutMs) / 1000} seconds.`)), opts.timeoutMs || LIMITS.timeoutMs);
    if (opts.signal) { if (opts.signal.aborted) fail(new Error('Cancelled.')); opts.signal.addEventListener('abort', () => fail(new Error('Cancelled.')), { once: true }); }
    let resHeaders = {};
    req.on('response', (hh) => { t.first = process.hrtime.bigint(); resHeaders = hh; });
    const parts = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > LIMITS.bodyBytes) return fail(new Error('The response is larger than 50 MB.')); parts.push(c); });
    req.on('error', fail);
    req.on('end', () => {
      clearTimeout(timer); t.end = process.hrtime.bigint();
      let raw = Buffer.concat(parts); const enc = String(resHeaders['content-encoding'] || '').toLowerCase();
      try { if (enc === 'gzip') raw = zlib.gunzipSync(raw); else if (enc === 'deflate') raw = zlib.inflateSync(raw); else if (enc === 'br') raw = zlib.brotliDecompressSync(raw); } catch { /* keep the bytes */ }
      const code = Number(resHeaders[':status']) || 0;
      const plain = Object.fromEntries(Object.entries(resHeaders).filter(([k]) => !k.startsWith(':')));
      const sock = session.socket;
      const tls = sock && sock.getPeerCertificate ? (() => { try { const c = sock.getPeerCertificate(); return c && c.subject ? { subject: c.subject.CN, issuer: c.issuer && (c.issuer.O || c.issuer.CN), validTo: c.valid_to, protocol: sock.getProtocol && sock.getProtocol(), alpn: sock.alpnProtocol, authorized: sock.authorized } : null; } catch { return null; } })() : null;
      session.close();
      resolve({ code, status: http.STATUS_CODES[code] || '', httpVersion: '2.0', headers: Object.entries(plain).flatMap(([k, v]) => [].concat(v).map((x) => ({ key: k, value: String(x) }))), rawHeaders: plain, buffer: raw, wireSize: size, timings: { dns: 0, tcp: ms(t.start, t.tcp), tls: 0, firstByte: ms(t.tcp || t.start, t.first), download: ms(t.first, t.end), total: ms(t.start, t.end) }, remote: sock && sock.remoteAddress ? { address: sock.remoteAddress, port: sock.remotePort } : null, tls });
    });
    if (buf) req.end(buf); else req.end();
  });
}
function once(method, url, headers, buf, opts) {
  if (opts.httpVersion === '2') return once2(method, url, headers, buf, opts);
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return reject(new Error(`The ${u.protocol} scheme is not sent here; use the WebSocket or server-sent events tab.`));
    const lib = u.protocol === 'https:' ? https : http;
    const t = { start: process.hrtime.bigint() }; const ms = (a, b) => (a && b ? Number(b - a) / 1e6 : 0);
    const req = lib.request(u, { method, headers, rejectUnauthorized: opts.verifyTls !== false, timeout: opts.timeoutMs || LIMITS.timeoutMs, ca: opts.ca, cert: opts.cert, key: opts.key, passphrase: opts.passphrase });
    req.on('socket', (s) => {
      s.once('lookup', () => { t.dns = process.hrtime.bigint(); });
      s.once('connect', () => { t.tcp = process.hrtime.bigint(); });
      s.once('secureConnect', () => { t.tls = process.hrtime.bigint(); });
    });
    req.on('timeout', () => req.destroy(new Error(`No answer within ${(opts.timeoutMs || LIMITS.timeoutMs) / 1000} seconds.`)));
    req.on('error', reject);
    if (opts.signal) { if (opts.signal.aborted) req.destroy(new Error('Cancelled.')); opts.signal.addEventListener('abort', () => req.destroy(new Error('Cancelled.')), { once: true }); }
    req.on('response', (res) => {
      t.first = process.hrtime.bigint();
      const parts = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > LIMITS.bodyBytes) { req.destroy(new Error('The response is larger than 50 MB.')); return; } parts.push(c); });
      res.on('error', reject);
      res.on('end', () => {
        t.end = process.hrtime.bigint();
        let raw = Buffer.concat(parts); const enc = String(res.headers['content-encoding'] || '').toLowerCase();
        try { if (enc === 'gzip' || enc === 'x-gzip') raw = zlib.gunzipSync(raw); else if (enc === 'deflate') raw = zlib.inflateSync(raw); else if (enc === 'br') raw = zlib.brotliDecompressSync(raw); } catch { /* keep the bytes as they came */ }
        const reused = !t.tcp;
        resolve({
          code: res.statusCode, status: res.statusMessage || '', httpVersion: res.httpVersion,
          headers: Object.entries(res.headers).flatMap(([k, v]) => [].concat(v).map((x) => ({ key: k, value: String(x) }))), rawHeaders: res.headers,
          buffer: raw, wireSize: size,
          timings: { dns: reused ? 0 : ms(t.start, t.dns), tcp: reused ? 0 : ms(t.dns || t.start, t.tcp), tls: t.tls ? ms(t.tcp, t.tls) : 0, firstByte: ms(t.tls || t.tcp || t.start, t.first), download: ms(t.first, t.end), total: ms(t.start, t.end) },
          remote: res.socket && res.socket.remoteAddress ? { address: res.socket.remoteAddress, port: res.socket.remotePort } : null,
          tls: res.socket && res.socket.getPeerCertificate ? (() => { try { const c = res.socket.getPeerCertificate(); return c && c.subject ? { subject: c.subject.CN, issuer: c.issuer && (c.issuer.O || c.issuer.CN), validTo: c.valid_to, protocol: res.socket.getProtocol && res.socket.getProtocol(), authorized: res.socket.authorized, error: res.socket.authorizationError ? String(res.socket.authorizationError) : null } : null; } catch { return null; } })() : null
        });
      });
    });
    if (buf) req.end(buf); else req.end();
  });
}
const isText = (ct) => /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|graphql|ld\+json|problem\+json|[\w.+-]*\+(json|xml)))/i.test(ct || '');
// Sends a built request (api-core buildRequest). opts: { jar, verifyTls, followRedirects,
// timeoutMs, signal, digestAuth, ca, cert, key }. The response body comes back as text when the
// type is text and as base64 otherwise, with a 5 MB preview limit.
async function send(built, opts = {}) {
  const jar = opts.jar || new CookieJar();
  let method = built.method, url = built.url;
  let buf = bodyBuffer(built.body);
  const baseHeaders = {};
  for (const h of built.headers) { if (baseHeaders[h.key] !== undefined) baseHeaders[h.key] += ', ' + h.value; else baseHeaders[h.key] = h.value; }
  if (buf && !Object.keys(baseHeaders).some((k) => k.toLowerCase() === 'content-length')) baseHeaders['Content-Length'] = String(buf.length);
  if (!Object.keys(baseHeaders).some((k) => k.toLowerCase() === 'accept-encoding')) baseHeaders['Accept-Encoding'] = 'gzip, deflate, br';
  const hops = [];
  let res;
  for (let i = 0; ; i++) {
    const h = Object.assign({}, baseHeaders);
    const cookie = jar.header(url); if (cookie && !Object.keys(h).some((k) => k.toLowerCase() === 'cookie')) h.Cookie = cookie;
    res = await once(method, url, h, buf, opts);
    jar.take(url, res.rawHeaders['set-cookie']);
    if (res.code === 401 && opts.digestAuth && /^digest/i.test(String(res.rawHeaders['www-authenticate'] || '')) && !hops.some((x) => x.digest)) {
      h.Authorization = core.digestAnswer(res.rawHeaders['www-authenticate'], { method, url }, opts.digestAuth, crypto.randomBytes(8).toString('hex'));
      baseHeaders.Authorization = h.Authorization;
      hops.push({ url, code: res.code, digest: true });
      continue;
    }
    const loc = res.rawHeaders.location;
    if (opts.followRedirects === false || !loc || ![301, 302, 303, 307, 308].includes(res.code)) break;
    if (i >= LIMITS.redirects) throw new Error(`More than ${LIMITS.redirects} redirects.`);
    hops.push({ url, code: res.code, to: new URL(loc, url).href });
    const next = new URL(loc, url);
    // The authorization header is dropped when a redirect leaves the original host.
    if (next.host !== new URL(url).host) for (const k of Object.keys(baseHeaders)) if (/^(authorization|cookie)$/i.test(k)) delete baseHeaders[k];
    if (res.code === 303 || ((res.code === 301 || res.code === 302) && method === 'POST')) { method = 'GET'; buf = null; for (const k of Object.keys(baseHeaders)) if (/^content-(type|length)$/i.test(k)) delete baseHeaders[k]; }
    url = next.href;
  }
  const ct = String(res.rawHeaders['content-type'] || '');
  const text = isText(ct) || (!ct && res.buffer.length < 1e6 && !res.buffer.includes(0));
  const preview = res.buffer.subarray(0, LIMITS.previewBytes);
  return {
    code: res.code, status: res.status, httpVersion: res.httpVersion, headers: res.headers, contentType: ct,
    body: text ? preview.toString('utf8') : null, bodyBase64: text ? null : preview.toString('base64'), truncated: res.buffer.length > LIMITS.previewBytes,
    size: { body: res.buffer.length, wire: res.wireSize, headers: res.headers.reduce((n, h) => n + h.key.length + h.value.length + 4, 0) },
    time: Math.round(res.timings.total), timings: res.timings, redirects: hops, finalUrl: url, remote: res.remote, tls: res.tls,
    cookies: jar.forUrl(url), sent: { method, url, headers: Object.entries(baseHeaders).map(([key, value]) => ({ key, value })), bodySize: buf ? buf.length : 0 }
  };
}

// ---------- OAuth 2.0 tokens ----------
// Grants: client_credentials, password, refresh_token, authorization_code (when the code is
// already known). Authorization code with a browser sign-in is run by the app (api-ipc.js).
async function fetchOAuth2Token(p, opts = {}) {
  if (!p.accessTokenUrl) throw new Error('Set the access token URL first.');
  const grant = p.grant_type || p.grantType || 'client_credentials';
  const form = new URLSearchParams({ grant_type: grant === 'authorization_code_with_pkce' ? 'authorization_code' : grant });
  if (grant === 'password') { form.set('username', p.username || ''); form.set('password', p.password || ''); }
  if (grant === 'refresh_token') form.set('refresh_token', p.refreshToken || '');
  if (/^authorization_code/.test(grant)) { form.set('code', p.code || ''); form.set('redirect_uri', p.redirect_uri || p.callbackUrl || ''); if (p.code_verifier) form.set('code_verifier', p.code_verifier); }
  if (p.scope) form.set('scope', p.scope);
  if (p.audience) form.set('audience', p.audience);
  const headers = [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }, { key: 'Accept', value: 'application/json' }];
  if ((p.client_authentication || p.clientAuthentication || 'header') === 'header') headers.push({ key: 'Authorization', value: 'Basic ' + Buffer.from(encodeURIComponent(p.clientId || '') + ':' + encodeURIComponent(p.clientSecret || '')).toString('base64') });
  else { form.set('client_id', p.clientId || ''); if (p.clientSecret) form.set('client_secret', p.clientSecret); }
  const r = await send({ method: 'POST', url: p.accessTokenUrl, headers, body: { kind: 'text', text: form.toString() } }, opts);
  let j = null; try { j = JSON.parse(r.body || ''); } catch { j = Object.fromEntries(new URLSearchParams(r.body || '')); }
  if (r.code >= 400 || !j || !j.access_token) throw new Error(`The token endpoint answered ${r.code}${j && j.error ? ': ' + j.error + (j.error_description ? ' (' + j.error_description + ')' : '') : ''}.`);
  return { accessToken: j.access_token, refreshToken: j.refresh_token || null, tokenType: j.token_type || 'Bearer', expiresAt: j.expires_in ? Date.now() + Number(j.expires_in) * 1000 : null, scope: j.scope || p.scope || '' };
}
function pkcePair() { const verifier = crypto.randomBytes(32).toString('base64url'); return { verifier, challenge: crypto.createHash('sha256').update(verifier).digest('base64url') }; }

// ---------- the script sandbox ----------
// One long-lived child per run. Scripts run under `node --permission` reading only the child
// file, so they cannot touch files, start programs or workers. pm.sendRequest is sent by the
// parent. If this runtime has no permission model, scripts are refused with that reason.
class Sandbox {
  constructor({ execPath, env, sendFor } = {}) {
    this.execPath = execPath || process.execPath; this.env = env || {}; this.sendFor = sendFor; this.child = null; this.wait = null; this.buf = '';
  }
  start() {
    if (this.child) return Promise.resolve();
    const file = path.join(__dirname, 'api-sandbox-child.js');
    const env = Object.assign({}, this.env, { ELECTRON_RUN_AS_NODE: '1' });
    for (const k of Object.keys(process.env)) if (!/^(PATH|SystemRoot|TEMP|TMP|HOME|USERPROFILE|LANG|ELECTRON_RUN_AS_NODE)$/i.test(k)) delete env[k];
    env.PATH = process.env.PATH; if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
    return new Promise((resolve, reject) => {
      const child = spawn(this.execPath, ['--permission', '--allow-fs-read=' + file, file], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      this.child = child; let err = '';
      child.stderr.on('data', (c) => { err += c; if (err.length > 8000) err = err.slice(-8000); });
      child.on('error', (e) => { this.child = null; reject(e); });
      child.on('exit', (code) => { const w = this.wait; this.child = null; this.wait = null; if (w) w.reject(new Error(`The script process stopped (${code}). ${err.trim().split('\n').pop() || ''}`.trim())); else if (!this.ready) reject(new Error(/permission/i.test(err) ? 'This runtime has no Node permission model, so scripts are not run.' : `The script process did not start: ${err.trim().split('\n').pop() || code}`)); });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (c) => {
        this.buf += c; let i;
        while ((i = this.buf.indexOf('\n')) >= 0) {
          const line = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1);
          let m; try { m = JSON.parse(line); } catch { continue; }
          if (m.type === 'ready') { this.ready = true; resolve(); }
          else if (m.type === 'done' && this.wait) { const w = this.wait; this.wait = null; w.resolve(m.result); }
          else if (m.type === 'send') this.answerSend(m);
        }
      });
    });
  }
  async answerSend(m) {
    try {
      if (!this.sendFor) throw new Error('pm.sendRequest is not available here.');
      const r = await this.sendFor(m.request);
      this.child && this.child.stdin.write(JSON.stringify({ type: 'sent', id: m.id, response: { code: r.code, status: r.status, headers: r.headers, body: r.body || '', time: r.time } }) + '\n');
    } catch (e) { this.child && this.child.stdin.write(JSON.stringify({ type: 'sent', id: m.id, error: e.message }) + '\n'); }
  }
  async run(code, ctx) {
    if (!String(code || '').trim()) return null;
    await this.start();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { if (this.wait) { this.wait = null; this.stop(); reject(new Error('The script did not finish within 60 seconds and was stopped.')); } }, 60000);
      this.wait = { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } };
      this.child.stdin.write(JSON.stringify({ type: 'run', code, ctx }) + '\n');
    });
  }
  stop() { if (this.child) { try { this.child.kill(); } catch { /* already gone */ } this.child = null; } }
}
const scriptOf = (events, listen) => (events || []).filter((e) => e.listen === listen && e.script && !e.disabled).map((e) => [].concat(e.script.exec || []).join('\n')).join('\n;\n');

// ---------- the collection runner ----------
// opts: { collection, environment: {name, values}, globals: [], data: [rows], iterations, delayMs,
// folder, bail, sandbox, sendOpts, onEvent(e), signal, persist }
// Returns the summary Newman reports carry: run stats, executions, failures and the final variables.
async function runCollection(opts) {
  const c = opts.collection;
  const env = { name: (opts.environment && opts.environment.name) || '', values: Object.fromEntries(((opts.environment && opts.environment.values) || []).filter((v) => v.enabled !== false).map((v) => [v.key, v.value])) };
  const collVars = Object.fromEntries((c.variable || []).filter((v) => !v.disabled).map((v) => [v.key, v.value == null ? '' : String(v.value)]));
  const globals = Object.fromEntries((opts.globals || []).filter((v) => v.enabled !== false).map((v) => [v.key, v.value]));
  const rows = opts.data && opts.data.length ? opts.data : [{}];
  const iterations = Math.max(1, Math.min(10000, opts.iterations || rows.length));
  const jar = opts.jar || new CookieJar();
  const sandbox = opts.sandbox || new Sandbox({ sendFor: (r) => send(core.buildRequest({ request: { method: r.method, url: { raw: r.url }, header: r.header, body: r.body } }, [], core.makeScope({})), Object.assign({ jar }, opts.sendOpts)) });
  const emit = (e) => { try { opts.onEvent && opts.onEvent(e); } catch { /* a listener problem never stops the run */ } };
  let list = [...core.walk(c.item, [c])];
  if (opts.folder) { const f = opts.folder; list = list.filter((x) => x.parents.some((p) => p !== c && (p.name === f || p.id === f))); if (!list.length) throw new Error(`There is no folder named "${f}".`); }
  const summary = { collection: c.info.name, environment: env.name, started: new Date().toISOString(), iterations: { total: iterations, failed: 0 }, requests: { total: 0, failed: 0 }, tests: { total: 0, failed: 0, skipped: 0 }, scripts: { failed: 0 }, executions: [], failures: [], responseTimes: [], stopped: null };
  const apply = (changes, local) => { for (const ch of changes || []) { const target = ch.scope === 'environment' ? env.values : ch.scope === 'collection' ? collVars : ch.scope === 'globals' ? globals : ch.scope === 'local' ? local : null; if (!target) continue; if (ch.op === 'set') target[ch.key] = ch.value; else if (ch.op === 'unset') delete target[ch.key]; else if (ch.op === 'clear') for (const k of Object.keys(target)) delete target[k]; } };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    outer: for (let it = 0; it < iterations; it++) {
      const data = rows[it % rows.length];
      emit({ type: 'iteration', iteration: it, total: iterations });
      let iterFailed = false;
      for (let idx = 0; idx < list.length; idx++) {
        if (opts.signal && opts.signal.aborted) { summary.stopped = 'Cancelled.'; break outer; }
        const { item, parents } = list[idx];
        const local = {};
        const exec = { iteration: it, id: item.id, name: item.name, path: parents.slice(1).map((p) => p.name).concat(item.name).join(' / '), tests: [], logs: [], error: null, response: null, request: null, skipped: false };
        const ctxBase = () => ({ environment: env.values, collection: collVars, globals, data, iteration: it, iterationCount: iterations, environmentName: env.name });
        let next;
        try {
          const pre = parents.map((p) => scriptOf(p.event, 'prerequest')).concat(scriptOf(item.event, 'prerequest')).filter(Boolean).join('\n;\n');
          let built = core.buildRequest(item, parents, core.makeScope({ local, data, environment: env.values, collection: collVars, globals }), opts.authOpts);
          if (pre) {
            const r = await sandbox.run(pre, Object.assign(ctxBase(), { event: 'prerequest', request: Object.assign({ name: item.name, id: item.id }, built) }));
            if (r) {
              exec.logs.push(...r.logs); apply(r.changes, local);
              if (r.error) { exec.error = 'Pre-request script: ' + r.error; summary.scripts.failed++; }
              if (r.flow && r.flow.next !== undefined) next = r.flow.next;
              if (r.flow && r.flow.skip) { exec.skipped = true; summary.executions.push(exec); emit({ type: 'request', exec }); continue; }
              built = core.buildRequest(item, parents, core.makeScope({ local: Object.assign({}, local, r.vars.local), data, environment: env.values, collection: collVars, globals }), opts.authOpts);
              const keep = new Set(built.headers.map((h) => h.key.toLowerCase()));
              for (const h of r.request.headers) if (!keep.has(h.key.toLowerCase()) || built.headers.find((x) => x.key.toLowerCase() === h.key.toLowerCase()).value !== h.value) { const i = built.headers.findIndex((x) => x.key.toLowerCase() === h.key.toLowerCase()); if (i >= 0) built.headers[i].value = h.value; else built.headers.push(h); }
            }
          }
          if (built.needs === 'oauth2-token') { const t = await fetchOAuth2Token(Object.fromEntries(Object.entries(core.authParams(built.auth)).map(([k, v]) => [k, core.resolve(v, core.makeScope({ environment: env.values, collection: collVars, globals }))])), opts.sendOpts); built = core.buildRequest(item, parents, core.makeScope({ local, data, environment: env.values, collection: collVars, globals }), Object.assign({}, opts.authOpts, { oauth2Token: t.accessToken })); }
          if (built.missing.length) exec.logs.push({ level: 'warn', text: 'Not defined: ' + built.missing.map((m) => '{{' + m + '}}').join(', ') });
          exec.request = { method: built.method, url: built.url };
          const digest = built.needs === 'digest-challenge' ? Object.fromEntries(Object.entries(core.authParams(built.auth)).map(([k, v]) => [k, core.resolve(v, core.makeScope({ environment: env.values, collection: collVars, globals }))])) : null;
          const res = await send(built, Object.assign({ jar, signal: opts.signal, digestAuth: digest }, opts.sendOpts, item.protocolProfileBehavior && item.protocolProfileBehavior.httpVersion ? { httpVersion: item.protocolProfileBehavior.httpVersion } : {}));
          summary.requests.total++;
          exec.response = { code: res.code, status: res.status, time: res.time, size: res.size.body, headers: res.headers, body: res.body != null ? res.body.slice(0, 200000) : null, contentType: res.contentType };
          summary.responseTimes.push(res.time);
          const testCode = parents.map((p) => scriptOf(p.event, 'test')).concat(scriptOf(item.event, 'test')).filter(Boolean).join('\n;\n');
          if (testCode) {
            const r = await sandbox.run(testCode, Object.assign(ctxBase(), { event: 'test', request: Object.assign({ name: item.name, id: item.id }, built), response: { code: res.code, status: res.status, headers: res.headers, body: res.body || '', time: res.time, size: res.size.body, cookies: res.cookies } }));
            if (r) {
              exec.tests = r.tests; exec.logs.push(...r.logs); apply(r.changes, local);
              if (r.error) { exec.error = (exec.error ? exec.error + '; ' : '') + 'Test script: ' + r.error; summary.scripts.failed++; }
              if (r.flow && r.flow.next !== undefined) next = r.flow.next;
            }
          }
        } catch (e) { exec.error = e.message; summary.requests.failed++; summary.requests.total += exec.response ? 0 : 1; }
        for (const t of exec.tests) { summary.tests.total++; if (t.skipped) summary.tests.skipped++; else if (!t.passed) { summary.tests.failed++; summary.failures.push({ iteration: it, request: exec.path, test: t.name, message: t.error }); } }
        if (exec.error) summary.failures.push({ iteration: it, request: exec.path, test: null, message: exec.error });
        if (exec.error || exec.tests.some((t) => !t.passed && !t.skipped)) iterFailed = true;
        summary.executions.push(exec);
        emit({ type: 'request', exec });
        if (opts.bail && iterFailed) { summary.stopped = 'Stopped at the first failure (bail).'; summary.iterations.failed++; break outer; }
        if (next === null) break;
        if (typeof next === 'string') { const j = list.findIndex((x) => x.item.name === next || x.item.id === next); if (j < 0) { summary.failures.push({ iteration: it, request: exec.path, test: null, message: `setNextRequest("${next}") names no request in this run.` }); break; } idx = j - 1; }
        if (opts.delayMs) await sleep(Math.min(opts.delayMs, 600000));
      }
      if (iterFailed) summary.iterations.failed++;
    }
  } finally { if (!opts.sandbox) sandbox.stop(); }
  const rt = summary.responseTimes.slice().sort((a, b) => a - b);
  summary.timing = { finished: new Date().toISOString(), average: rt.length ? Math.round(rt.reduce((a, b) => a + b, 0) / rt.length) : 0, min: rt[0] || 0, max: rt[rt.length - 1] || 0, p95: rt.length ? rt[Math.min(rt.length - 1, Math.floor(rt.length * 0.95))] : 0 };
  delete summary.responseTimes;
  summary.variables = { environment: env.values, collection: collVars, globals };
  summary.ok = !summary.failures.length && !summary.stopped;
  return summary;
}

// ---------- reports ----------
const xmlEsc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
function junitReport(s) {
  const byReq = new Map();
  for (const e of s.executions) { const k = e.path; if (!byReq.has(k)) byReq.set(k, []); byReq.get(k).push(e); }
  const suites = [...byReq.entries()].map(([name, ex]) => {
    const cases = ex.flatMap((e) => (e.tests.length ? e.tests : [{ name: e.error ? 'request' : 'request sent', passed: !e.error, error: e.error }]).map((t) => `    <testcase name="${xmlEsc(t.name)}" classname="${xmlEsc(name)}" time="${((e.response && e.response.time) || 0) / 1000}">${t.skipped ? '<skipped/>' : t.passed ? '' : `<failure message="${xmlEsc(t.error)}">${xmlEsc(t.error)}</failure>`}</testcase>`));
    const fails = ex.reduce((n, e) => n + (e.tests.length ? e.tests.filter((t) => !t.passed && !t.skipped).length : e.error ? 1 : 0), 0);
    return `  <testsuite name="${xmlEsc(name)}" tests="${cases.length}" failures="${fails}">\n${cases.join('\n')}\n  </testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xmlEsc(s.collection)}" tests="${s.tests.total}" failures="${s.tests.failed}">\n${suites.join('\n')}\n</testsuites>\n`;
}
function cliReport(s) {
  const lines = [s.collection, ''];
  let last = -1;
  for (const e of s.executions) {
    if (e.iteration !== last) { last = e.iteration; if (s.iterations.total > 1) lines.push(`Iteration ${e.iteration + 1}/${s.iterations.total}`); }
    lines.push(`→ ${e.path}`);
    if (e.skipped) { lines.push('  skipped by the pre-request script'); continue; }
    if (e.request) lines.push(`  ${e.request.method} ${e.request.url}` + (e.response ? ` [${e.response.code} ${e.response.status}, ${e.response.size} B, ${e.response.time} ms]` : ''));
    for (const t of e.tests) lines.push(`  ${t.skipped ? '-' : t.passed ? '✓' : '✗'} ${t.name}${t.passed ? '' : ' — ' + t.error}`);
    if (e.error) lines.push(`  ! ${e.error}`);
  }
  lines.push('', `iterations ${s.iterations.total} (failed ${s.iterations.failed}) · requests ${s.requests.total} (failed ${s.requests.failed}) · tests ${s.tests.total} (failed ${s.tests.failed}, skipped ${s.tests.skipped}) · scripts failed ${s.scripts.failed}`);
  lines.push(`response time average ${s.timing.average} ms, min ${s.timing.min} ms, max ${s.timing.max} ms, p95 ${s.timing.p95} ms`);
  if (s.stopped) lines.push(s.stopped);
  if (s.failures.length) { lines.push('', 'Failures:'); s.failures.forEach((f, i) => lines.push(`${i + 1}. ${f.request}${f.test ? ' — ' + f.test : ''}: ${f.message}`)); }
  return lines.join('\n') + '\n';
}
function htmlReport(s) {
  const row = (e) => `<tr class="${e.error || e.tests.some((t) => !t.passed && !t.skipped) ? 'bad' : 'ok'}"><td>${e.iteration + 1}</td><td>${xmlEsc(e.path)}</td><td>${e.request ? xmlEsc(e.request.method + ' ' + e.request.url) : ''}</td><td>${e.response ? e.response.code : ''}</td><td>${e.response ? e.response.time + ' ms' : ''}</td><td>${e.tests.map((t) => (t.passed ? '✓ ' : '✗ ') + xmlEsc(t.name) + (t.passed ? '' : ' — ' + xmlEsc(t.error))).join('<br>')}${e.error ? '<br>! ' + xmlEsc(e.error) : ''}</td></tr>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${xmlEsc(s.collection)} run</title><style>body{font:15px system-ui,sans-serif;margin:24px;color:#1d1b20;background:#fffbfe}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}tr.bad td{background:#fde7e9}@media(prefers-color-scheme:dark){body{background:#141218;color:#e6e0e9}tr.bad td{background:#4a1c22}td,th{border-color:#49454f}}</style></head><body><h1>${xmlEsc(s.collection)}</h1><p>Started ${xmlEsc(s.started)} · ${s.requests.total} requests · ${s.tests.total} tests, ${s.tests.failed} failed · average ${s.timing.average} ms</p><table><thead><tr><th>#</th><th>Request</th><th>Sent</th><th>Code</th><th>Time</th><th>Tests</th></tr></thead><tbody>${s.executions.map(row).join('')}</tbody></table></body></html>`;
}

// ---------- mock server ----------
// Serves saved examples from a collection on 127.0.0.1 only. Returns { url, stop }.
function startMock(collection, { port = 0, delayMs = 0, onHit } = {}) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      const ex = core.mockMatch(collection, req.method, u.pathname, req.headers);
      const answer = () => {
        if (!ex) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'No saved example matches ' + req.method + ' ' + u.pathname })); }
        else { const h = {}; for (const x of ex.header || []) if (!/^(content-length|transfer-encoding|content-encoding)$/i.test(x.key)) h[x.key] = x.value; res.writeHead(Number(ex.code) || 200, h); res.end(ex.body || ''); }
        onHit && onHit({ method: req.method, path: u.pathname, matched: ex ? ex.name : null, code: ex ? Number(ex.code) || 200 : 404, at: new Date().toISOString() });
      };
      req.resume(); req.on('end', () => (delayMs ? setTimeout(answer, Math.min(delayMs, 60000)) : answer()));
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => { const a = server.address(); resolve({ url: `http://127.0.0.1:${a.port}`, port: a.port, stop: () => new Promise((r) => server.close(() => r())) }); });
  });
}

// ---------- WebSocket and server-sent events ----------
function openSocket(url, { headers = {}, protocols, onEvent }) {
  if (typeof WebSocket !== 'function') throw new Error('This runtime has no WebSocket client.');
  if (!/^wss?:\/\//i.test(url)) throw new Error('A WebSocket address starts with ws:// or wss://.');
  const ws = new WebSocket(url, protocols && protocols.length ? protocols : undefined, { headers });
  const t0 = Date.now();
  ws.binaryType = 'arraybuffer';
  ws.addEventListener('open', () => onEvent({ type: 'open', at: Date.now() - t0, protocol: ws.protocol }));
  ws.addEventListener('message', (m) => onEvent({ type: 'message', dir: 'in', at: Date.now() - t0, data: typeof m.data === 'string' ? m.data : Buffer.from(m.data).toString('base64'), binary: typeof m.data !== 'string' }));
  ws.addEventListener('error', (e) => onEvent({ type: 'error', at: Date.now() - t0, message: (e && e.message) || 'The connection failed.' }));
  ws.addEventListener('close', (c) => onEvent({ type: 'close', at: Date.now() - t0, code: c.code, reason: c.reason }));
  return { send: (data) => { ws.send(data); onEvent({ type: 'message', dir: 'out', at: Date.now() - t0, data: String(data) }); }, close: (code = 1000, reason = '') => ws.close(code, reason) };
}
function openSse(url, { headers = {}, onEvent, verifyTls }) {
  const u = new URL(url); const lib = u.protocol === 'https:' ? https : http;
  const t0 = Date.now(); let buf = '';
  const req = lib.request(u, { method: 'GET', headers: Object.assign({ Accept: 'text/event-stream', 'Cache-Control': 'no-cache' }, headers), rejectUnauthorized: verifyTls !== false });
  req.on('response', (res) => {
    onEvent({ type: 'open', at: Date.now() - t0, code: res.statusCode, contentType: res.headers['content-type'] || '' });
    res.setEncoding('utf8');
    res.on('data', (c) => {
      buf += c; let i;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
        const ev = { type: 'message', dir: 'in', at: Date.now() - t0, event: 'message', data: [], id: null };
        for (const line of block.split(/\r?\n/)) { if (line.startsWith(':')) continue; const j = line.indexOf(':'); const k = j < 0 ? line : line.slice(0, j); const v = j < 0 ? '' : line.slice(j + 1).replace(/^ /, ''); if (k === 'data') ev.data.push(v); else if (k === 'event') ev.event = v; else if (k === 'id') ev.id = v; }
        ev.data = ev.data.join('\n'); onEvent(ev);
      }
    });
    res.on('end', () => onEvent({ type: 'close', at: Date.now() - t0 }));
  });
  req.on('error', (e) => onEvent({ type: 'error', at: Date.now() - t0, message: e.message }));
  req.end();
  return { close: () => req.destroy() };
}
// gRPC and MQTT are listed so people see them, with the reason they cannot be sent yet.
const UNAVAILABLE_PROTOCOLS = {
  grpc: 'Server reflection is not built yet; import the service\'s .proto file in the gRPC tab instead. Imports of other .proto files and compressed messages are not read either.',
  socketio: 'Socket.IO needs its own framing on top of WebSocket; it is not built yet. Plain WebSocket works.'
};

module.exports = { LIMITS, CookieJar, send, fetchOAuth2Token, pkcePair, Sandbox, runCollection, junitReport, cliReport, htmlReport, startMock, openSocket, openSse, UNAVAILABLE_PROTOCOLS, scriptOf };
