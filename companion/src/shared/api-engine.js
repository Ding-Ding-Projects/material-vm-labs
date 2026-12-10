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
      const child = spawn(this.execPath, ['--permission', '--allow-fs-read=' + file, '--allow-fs-read=' + path.join(__dirname, 'api-pm.js'), file], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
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
const RUN = require('./api-run.js').createRun({ core, send, fetchOAuth2Token, makeJar: () => new CookieJar(), makeSandbox: (sendFor) => new Sandbox({ sendFor }) });
const { runCollection, junitReport, cliReport, htmlReport, scriptOf } = RUN;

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
