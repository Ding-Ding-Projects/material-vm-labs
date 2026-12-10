'use strict';
(function () {
// API running machine: the pure engine. No network and no Electron, so the main process, the
// command-line runner (src/api-cli) and the tests share one implementation.
//
// Collections are kept in the Postman collection v2.1 shape, so a Postman export opens unchanged and
// an export from here opens in Postman. This file turns an item into a ready request: inherited
// authorization, variables with Postman's precedence (local, data, environment, collection, global),
// dynamic variables, query and body encoding. It also imports cURL, OpenAPI 3, Swagger 2 and HAR,
// writes code snippets, and parses CSV data files.
// The same file runs in the documentation site's browser, with api-web-shim.js standing in for
// Node's Buffer and crypto; everything is inside one function so nothing leaks into the page.
const crypto = typeof module === 'object' && module.exports ? require('crypto') : self.MVLWebCrypto;
const Buffer = typeof module === 'object' && module.exports ? globalThis.Buffer : self.MVLBuffer;

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE', 'CONNECT', 'COPY', 'LINK', 'UNLINK', 'PURGE', 'LOCK', 'UNLOCK', 'PROPFIND', 'VIEW'];
const AUTH_TYPES = ['inherit', 'noauth', 'apikey', 'bearer', 'basic', 'digest', 'oauth1', 'oauth2', 'hawk', 'awsv4', 'ntlm', 'edgegrid', 'jwt', 'asap'];
// Types whose signing is not built yet say so instead of sending something wrong.
const AUTH_UNBUILT = { ntlm: 'NTLM needs a Windows challenge exchange that is not built yet.', asap: 'Atlassian ASAP (RS256 with a key id) is not built yet.' };
const SCHEMA_V21 = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';

// ---------- variables ----------
const DYNAMIC = {
  $guid: () => crypto.randomUUID(), $randomUUID: () => crypto.randomUUID(),
  $timestamp: () => String(Math.floor(Date.now() / 1000)), $isoTimestamp: () => new Date().toISOString(),
  $randomInt: () => String(Math.floor(Math.random() * 1001)), $randomBoolean: () => String(Math.random() < 0.5),
  $randomAlphaNumeric: () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)],
  $randomEmail: () => 'user' + Math.floor(Math.random() * 1e6) + '@example.com', $randomColor: () => ['red', 'green', 'blue', 'yellow', 'purple'][Math.floor(Math.random() * 5)]
};
// A scope list, highest priority first: local, data, environment, collection, global. Each is a
// plain object or a Postman variable array ({ key, value, disabled }).
function toMap(v) {
  if (!v) return {};
  if (Array.isArray(v)) { const m = {}; for (const x of v) if (x && x.key != null && !x.disabled) m[x.key] = x.value == null ? '' : String(x.value); return m; }
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x == null ? '' : String(x)]));
}
function makeScope({ local, data, environment, collection, globals } = {}) {
  const layers = [local, data, environment, collection, globals].map(toMap);
  return { layers, get(name) { for (const l of layers) if (Object.prototype.hasOwnProperty.call(l, name)) return l[name]; return undefined; } };
}
// Replaces {{name}} up to 10 levels deep; unknown names stay as they are and are reported.
function resolve(text, scope, missing) {
  if (text == null) return text;
  let s = String(text);
  for (let depth = 0; depth < 10 && /\{\{[^{}]+\}\}/.test(s); depth++) {
    const before = s;
    s = s.replace(/\{\{([^{}]+)\}\}/g, (all, raw) => {
      const name = raw.trim();
      if (scope.keep) return 'MVLVAR' + Buffer.from(name).toString('hex') + 'MVLEND';
      if (DYNAMIC[name]) return DYNAMIC[name]();
      const v = scope.get(name);
      if (v === undefined) { if (missing) missing.add(name); return all; }
      return v;
    });
    if (s === before) break;
  }
  return s;
}

// ---------- collection walking ----------
const isFolder = (it) => Array.isArray(it && it.item);
function* walk(items, parents = []) {
  for (const it of items || []) {
    if (isFolder(it)) yield* walk(it.item, parents.concat(it));
    else if (it && it.request) yield { item: it, parents };
  }
}
function findItem(collection, id) { for (const x of walk(collection.item, [collection])) if (x.item.id === id || x.item.name === id) return x; return null; }
// The nearest authorization that is not "inherit": request, then folders inward-out, then collection.
function effectiveAuth(item, parents) {
  const chain = [item.request && item.request.auth].concat(parents.slice().reverse().map((p) => p.auth));
  for (const a of chain) if (a && a.type && a.type !== 'inherit') return a;
  return { type: 'noauth' };
}
const authParams = (a) => { const list = a && a[a.type]; const m = {}; if (Array.isArray(list)) for (const p of list) m[p.key] = p.value; else if (list && typeof list === 'object') Object.assign(m, list); return m; };

// ---------- URLs ----------
function urlRaw(u) {
  if (typeof u === 'string') return u;
  if (!u) return '';
  if (u.raw) return u.raw;
  const host = Array.isArray(u.host) ? u.host.join('.') : (u.host || '');
  const p = Array.isArray(u.path) ? '/' + u.path.join('/') : (u.path || '');
  const q = (u.query || []).filter((x) => !x.disabled).map((x) => x.key + (x.value != null ? '=' + x.value : '')).join('&');
  return (u.protocol ? u.protocol + '://' : '') + host + (u.port ? ':' + u.port : '') + p + (q ? '?' + q : '');
}
// Path variables (:name) come from url.variable.
function applyPathVars(raw, vars, scope) {
  if (!Array.isArray(vars) || !vars.length) return raw;
  return raw.replace(/\/:([A-Za-z_][A-Za-z0-9_]*)/g, (all, name) => { const v = vars.find((x) => x.key === name); return v ? '/' + encodeURIComponent(resolve(v.value, scope)) : all; });
}

// ---------- body ----------
function encodeBody(body, scope, headers) {
  if (!body || !body.mode || body.mode === 'none' || body.disabled) return null;
  const setType = (t) => { if (!headers.some((h) => h.key.toLowerCase() === 'content-type')) headers.push({ key: 'Content-Type', value: t, auto: true }); };
  switch (body.mode) {
    case 'raw': {
      const lang = (body.options && body.options.raw && body.options.raw.language) || 'text';
      setType({ json: 'application/json', xml: 'application/xml', html: 'text/html', javascript: 'application/javascript' }[lang] || 'text/plain');
      return { kind: 'text', text: resolve(body.raw || '', scope) };
    }
    case 'urlencoded': {
      setType('application/x-www-form-urlencoded');
      return { kind: 'text', text: (body.urlencoded || []).filter((x) => !x.disabled).map((x) => encodeURIComponent(resolve(x.key, scope)) + '=' + encodeURIComponent(resolve(x.value || '', scope))).join('&') };
    }
    case 'formdata': {
      const boundary = '----MaterialVmLabs' + crypto.randomBytes(12).toString('hex');
      headers.push({ key: 'Content-Type', value: 'multipart/form-data; boundary=' + boundary, auto: true });
      return { kind: 'multipart', boundary, parts: (body.formdata || []).filter((x) => !x.disabled).map((x) => (x.type === 'file' ? { name: resolve(x.key, scope), file: x.src } : { name: resolve(x.key, scope), value: resolve(x.value || '', scope) })) };
    }
    case 'graphql': {
      setType('application/json');
      let variables = {};
      try { variables = body.graphql && body.graphql.variables ? JSON.parse(resolve(body.graphql.variables, scope)) : {}; } catch { throw new Error('The GraphQL variables are not valid JSON.'); }
      return { kind: 'text', text: JSON.stringify({ query: resolve((body.graphql && body.graphql.query) || '', scope), variables }) };
    }
    case 'file': return { kind: 'file', file: body.file && body.file.src };
    default: return null;
  }
}

// ---------- authorization ----------
const sha256hex = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (alg, key, s, enc) => crypto.createHmac(alg, key).update(s).digest(enc);
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const pct = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

function awsV4(req, p, now) {
  const u = new URL(req.url);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = amzDate.slice(0, 8);
  const region = p.region || 'us-east-1', service = p.service || 'execute-api';
  const payload = req.bodyText != null ? req.bodyText : '';
  const payloadHash = sha256hex(payload);
  const h = { host: u.host, 'x-amz-date': amzDate, 'x-amz-content-sha256': payloadHash };
  if (p.sessionToken) h['x-amz-security-token'] = p.sessionToken;
  const names = Object.keys(h).sort();
  const query = [...u.searchParams.entries()].map(([k, v]) => [pct(k), pct(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map(([k, v]) => k + '=' + v).join('&');
  const canonical = [req.method, u.pathname.split('/').map((x) => pct(decodeURIComponent(x))).join('/') || '/', query, names.map((n) => n + ':' + String(h[n]).trim()).join('\n') + '\n', names.join(';'), payloadHash].join('\n');
  const scope = `${date}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n');
  let k = hmac('sha256', 'AWS4' + (p.secretKey || ''), date); k = hmac('sha256', k, region); k = hmac('sha256', k, service); k = hmac('sha256', k, 'aws4_request');
  const sig = hmac('sha256', k, toSign, 'hex');
  return Object.assign({}, h, { Authorization: `AWS4-HMAC-SHA256 Credential=${p.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}` });
}
function oauth1(req, p, now, nonce) {
  const u = new URL(req.url);
  const op = { oauth_consumer_key: p.consumerKey || '', oauth_nonce: nonce, oauth_signature_method: p.signatureMethod || 'HMAC-SHA1', oauth_timestamp: String(Math.floor(now.getTime() / 1000)), oauth_version: '1.0' };
  if (p.token) op.oauth_token = p.token;
  const all = [...u.searchParams.entries()].concat(Object.entries(op));
  if (req.formParams) all.push(...req.formParams);
  const norm = all.map(([k, v]) => [pct(k), pct(v)]).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1)).map(([k, v]) => k + '=' + v).join('&');
  const base = [req.method.toUpperCase(), pct(u.origin + u.pathname), pct(norm)].join('&');
  const key = pct(p.consumerSecret || '') + '&' + pct(p.tokenSecret || '');
  if (op.oauth_signature_method === 'PLAINTEXT') op.oauth_signature = key;
  else if (op.oauth_signature_method === 'HMAC-SHA256') op.oauth_signature = hmac('sha256', key, base, 'base64');
  else if (op.oauth_signature_method === 'HMAC-SHA1') op.oauth_signature = hmac('sha1', key, base, 'base64');
  else throw new Error(`OAuth 1.0 signature method ${op.oauth_signature_method} is not built yet.`);
  return 'OAuth ' + Object.keys(op).sort().map((k) => `${pct(k)}="${pct(op[k])}"`).join(', ');
}
function hawk(req, p, now, nonce) {
  const u = new URL(req.url);
  const ts = Math.floor(now.getTime() / 1000);
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  const alg = (p.algorithm || 'sha256').toLowerCase();
  const norm = ['hawk.1.header', ts, nonce, req.method.toUpperCase(), u.pathname + u.search, u.hostname.toLowerCase(), port, '', p.extraData || ''].join('\n') + '\n';
  const mac = hmac(alg, p.authKey || '', norm, 'base64');
  return `Hawk id="${p.authId || ''}", ts="${ts}", nonce="${nonce}", mac="${mac}"` + (p.extraData ? `, ext="${p.extraData}"` : '');
}
function edgegrid(req, p, now, nonce) {
  const u = new URL(req.url);
  const ts = now.toISOString().replace(/[:-]|\.\d{3}/g, '').replace(/Z$/, '+0000');
  const authHeader = `EG1-HMAC-SHA256 client_token=${p.clientToken};access_token=${p.accessToken};timestamp=${ts};nonce=${nonce};`;
  const bodyHash = req.method.toUpperCase() === 'POST' && req.bodyText ? crypto.createHash('sha256').update(req.bodyText.slice(0, Number(p.maxBody) || 131072)).digest('base64') : '';
  const data = [req.method.toUpperCase(), u.protocol.replace(':', ''), u.host, u.pathname + u.search, '', bodyHash, authHeader].join('\t');
  const signingKey = hmac('sha256', p.clientSecret || '', ts, 'base64');
  return authHeader + 'signature=' + hmac('sha256', signingKey, data, 'base64');
}
function jwt(p, now) {
  const alg = p.algorithm || 'HS256';
  if (!/^HS(256|384|512)$/.test(alg)) throw new Error(`JWT ${alg} needs a private key, which is not built yet; HS256, HS384 and HS512 are.`);
  let payload = {};
  try { payload = typeof p.payload === 'string' ? JSON.parse(p.payload || '{}') : (p.payload || {}); } catch { throw new Error('The JWT payload is not valid JSON.'); }
  if (payload.iat === undefined) payload.iat = Math.floor(now.getTime() / 1000);
  let header = {};
  try { header = typeof p.header === 'string' && p.header ? JSON.parse(p.header) : (p.header || {}); } catch { throw new Error('The JWT header is not valid JSON.'); }
  const head = b64url(JSON.stringify(Object.assign({ alg, typ: 'JWT' }, header)));
  const body = b64url(JSON.stringify(payload));
  const secret = p.isSecretBase64Encoded === true || p.isSecretBase64Encoded === 'true' ? Buffer.from(p.secret || '', 'base64') : (p.secret || '');
  const sig = b64url(crypto.createHmac('sha' + alg.slice(2), secret).update(head + '.' + body).digest());
  return head + '.' + body + '.' + sig;
}
// Digest needs the server's challenge; this answers one (RFC 7616, MD5 and SHA-256, qop auth).
function digestAnswer(challenge, req, p, cnonce, nc = '00000001') {
  const f = {}; String(challenge).replace(/^Digest\s+/i, '').replace(/(\w+)=("([^"]*)"|[^,]*)/g, (_, k, __, q, v) => { f[k.toLowerCase()] = q !== undefined ? q : v; });
  const alg = (f.algorithm || 'MD5').toUpperCase();
  const H = (s) => crypto.createHash(alg.startsWith('SHA-256') ? 'sha256' : 'md5').update(s).digest('hex');
  const u = new URL(req.url); const uri = u.pathname + u.search;
  let ha1 = H(`${p.username}:${f.realm}:${p.password}`);
  if (alg.endsWith('-SESS')) ha1 = H(`${ha1}:${f.nonce}:${cnonce}`);
  const ha2 = H(`${req.method}:${uri}`);
  const qop = f.qop ? f.qop.split(',').map((x) => x.trim()).find((x) => x === 'auth') : null;
  const response = qop ? H(`${ha1}:${f.nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : H(`${ha1}:${f.nonce}:${ha2}`);
  return `Digest username="${p.username}", realm="${f.realm}", nonce="${f.nonce}", uri="${uri}", algorithm=${f.algorithm || 'MD5'}, response="${response}"` + (qop ? `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"` : '') + (f.opaque ? `, opaque="${f.opaque}"` : '');
}
// Adds the authorization to a built request. Returns { headers, url, needs } where needs names a
// step the sender must do first ('digest-challenge' or 'oauth2-token').
function applyAuth(req, auth, scope, opts = {}) {
  const now = opts.now || new Date();
  const nonce = opts.nonce || crypto.randomBytes(8).toString('hex');
  const p = Object.fromEntries(Object.entries(authParams(auth)).map(([k, v]) => [k, typeof v === 'string' ? resolve(v, scope) : v]));
  const out = { headers: {}, url: req.url, needs: null, type: auth.type };
  switch (auth.type) {
    case 'noauth': case 'inherit': break;
    case 'apikey': {
      if ((p.in || 'header') === 'query') { try { const u = new URL(req.url); u.searchParams.append(p.key || 'api_key', p.value || ''); out.url = u.href; } catch { out.url = req.url + (req.url.includes('?') ? '&' : '?') + encodeURIComponent(p.key || 'api_key') + '=' + encodeURIComponent(p.value || ''); } }
      else out.headers[p.key || 'X-API-Key'] = p.value || '';
      break;
    }
    case 'bearer': out.headers.Authorization = 'Bearer ' + (p.token || ''); break;
    case 'basic': out.headers.Authorization = 'Basic ' + Buffer.from((p.username || '') + ':' + (p.password || '')).toString('base64'); break;
    case 'digest': if (opts.challenge) out.headers.Authorization = digestAnswer(opts.challenge, req, p, opts.cnonce || nonce); else out.needs = 'digest-challenge'; break;
    case 'oauth1': {
      const v = oauth1(req, p, now, nonce);
      if (p.addParamsToHeader === false || p.addParamsToHeader === 'false') { const u = new URL(req.url); for (const kv of v.slice(6).split(', ')) { const [k, q] = kv.split('='); u.searchParams.append(decodeURIComponent(k), decodeURIComponent(q.slice(1, -1))); } out.url = u.href; }
      else out.headers.Authorization = v;
      break;
    }
    case 'oauth2': {
      const token = p.accessToken || opts.oauth2Token;
      if (!token) { out.needs = 'oauth2-token'; break; }
      if ((p.addTokenTo || 'header') === 'queryParams') { const u = new URL(req.url); u.searchParams.append('access_token', token); out.url = u.href; }
      else out.headers.Authorization = (p.headerPrefix != null ? p.headerPrefix : 'Bearer') + ' ' + token;
      break;
    }
    case 'hawk': out.headers.Authorization = hawk(req, p, now, nonce); break;
    case 'awsv4': Object.assign(out.headers, awsV4(req, p, now)); break;
    case 'edgegrid': out.headers.Authorization = edgegrid(req, p, now, nonce); break;
    case 'jwt': {
      const t = jwt(p, now);
      if ((p.addTokenTo || 'header') === 'queryParam') { const u = new URL(req.url); u.searchParams.append(p.queryParamKey || 'token', t); out.url = u.href; }
      else out.headers.Authorization = (p.headerPrefix != null ? p.headerPrefix : 'Bearer') + ' ' + t;
      break;
    }
    default: throw new Error(AUTH_UNBUILT[auth.type] || `Unknown authorization type ${auth.type}.`);
  }
  return out;
}

// Builds a ready request from an item. scope: makeScope(...). Returns { method, url, headers, body,
// bodyText, auth, missing, item }; headers is an ordered array of { key, value, auto? }.
function buildRequest(item, parents, scope, opts = {}) {
  const r = item.request || {};
  const missing = new Set();
  const method = String(resolve(r.method || 'GET', scope, missing)).toUpperCase();
  let url = resolve(applyPathVars(urlRaw(r.url), r.url && r.url.variable, scope), scope, missing).trim();
  if (!scope.keep) {
    if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'http://' + url;
    try { url = new URL(url).href; } catch { throw new Error(`The address "${url}" is not a valid URL.`); }
  }
  const headers = (r.header || []).filter((h) => !h.disabled && h.key).map((h) => ({ key: resolve(h.key, scope, missing), value: resolve(h.value || '', scope, missing) }));
  const body = encodeBody(r.body, scope, headers);
  const bodyText = body && body.kind === 'text' ? body.text : null;
  const auth = effectiveAuth(item, parents);
  if (scope.keep && !['noauth', 'inherit', 'bearer', 'basic', 'apikey'].includes(effectiveAuth(item, parents).type)) throw new Error('This request is signed (' + effectiveAuth(item, parents).type + '), so the snippet needs resolved variables; turn "Keep variables" off.');
  const a = applyAuth({ method, url, bodyText, formParams: r.body && r.body.mode === 'urlencoded' ? (r.body.urlencoded || []).filter((x) => !x.disabled).map((x) => [resolve(x.key, scope), resolve(x.value || '', scope)]) : null }, auth, scope, opts);
  for (const [k, v] of Object.entries(a.headers)) { const i = headers.findIndex((h) => h.key.toLowerCase() === k.toLowerCase()); if (i >= 0) headers[i].value = v; else headers.push({ key: k, value: v, auto: true }); }
  if (!headers.some((h) => h.key.toLowerCase() === 'user-agent')) headers.push({ key: 'User-Agent', value: 'MaterialVmLabs-API/1.0', auto: true });
  if (!headers.some((h) => h.key.toLowerCase() === 'accept')) headers.push({ key: 'Accept', value: '*/*', auto: true });
  return { method, url: a.url, headers, body, bodyText, auth, needs: a.needs, missing: [...missing] };
}

// ---------- import ----------
function shellSplit(s) {
  const out = []; let cur = '', q = null, esc = false, has = false;
  for (const c of s.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ')) {
    if (esc) { cur += c; esc = false; continue; }
    if (c === '\\' && q !== "'") { esc = true; continue; }
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; has = true; continue; }
    if (/\s/.test(c)) { if (cur || has) { out.push(cur); cur = ''; has = false; } continue; }
    cur += c;
  }
  if (q) throw new Error('A quote in the cURL command is not closed.');
  if (cur || has) out.push(cur);
  return out;
}
function fromCurl(cmd) {
  const a = shellSplit(String(cmd).trim());
  if (!a.length || !/^curl(\.exe)?$/i.test(a[0])) throw new Error('The command does not start with curl.');
  const req = { method: null, header: [], url: '' }; const data = []; let form = [], user = null, get = false;
  for (let i = 1; i < a.length; i++) {
    const t = a[i], next = () => { if (i + 1 >= a.length) throw new Error(`${t} needs a value.`); return a[++i]; };
    if (t === '-X' || t === '--request') req.method = next().toUpperCase();
    else if (t === '-H' || t === '--header') { const h = next(); const j = h.indexOf(':'); if (j > 0) req.header.push({ key: h.slice(0, j).trim(), value: h.slice(j + 1).trim() }); }
    else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode'].includes(t)) data.push(next());
    else if (t === '--json') { data.push(next()); req.header.push({ key: 'Content-Type', value: 'application/json' }); }
    else if (t === '-F' || t === '--form') form.push(next());
    else if (t === '-u' || t === '--user') user = next();
    else if (t === '-G' || t === '--get') get = true;
    else if (t === '--url') req.url = next();
    else if (t === '-A' || t === '--user-agent') req.header.push({ key: 'User-Agent', value: next() });
    else if (t === '-b' || t === '--cookie') req.header.push({ key: 'Cookie', value: next() });
    else if (t === '-e' || t === '--referer') req.header.push({ key: 'Referer', value: next() });
    else if (['-o', '--output', '-w', '--write-out', '--connect-timeout', '-m', '--max-time', '--retry', '--proxy', '-x', '--cacert', '--cert', '--key'].includes(t)) next();
    else if (t.startsWith('-')) { /* flags without values (-s, -L, -k, -v, -i, --compressed) */ }
    else if (!req.url) req.url = t;
  }
  if (!req.url) throw new Error('The cURL command has no URL.');
  if (get && data.length) { const u = new URL(/^\w+:\/\//.test(req.url) ? req.url : 'http://' + req.url); for (const d of data) for (const kv of d.split('&')) { const [k, v = ''] = kv.split('='); u.searchParams.append(k, v); } req.url = u.href; data.length = 0; }
  if (user) { const j = user.indexOf(':'); req.auth = { type: 'basic', basic: [{ key: 'username', value: j < 0 ? user : user.slice(0, j) }, { key: 'password', value: j < 0 ? '' : user.slice(j + 1) }] }; }
  if (form.length) req.body = { mode: 'formdata', formdata: form.map((f) => { const j = f.indexOf('='); const k = f.slice(0, j), v = f.slice(j + 1); return v.startsWith('@') ? { key: k, type: 'file', src: v.slice(1) } : { key: k, value: v, type: 'text' }; }) };
  else if (data.length) {
    const raw = data.join('&');
    const ct = (req.header.find((h) => h.key.toLowerCase() === 'content-type') || {}).value || '';
    if (/json/i.test(ct) || /^\s*[[{]/.test(raw)) req.body = { mode: 'raw', raw, options: { raw: { language: 'json' } } };
    else req.body = { mode: 'urlencoded', urlencoded: raw.split('&').map((kv) => { const [k, v = ''] = kv.split('='); return { key: decodeURIComponent(k), value: decodeURIComponent(v) }; }) };
  }
  req.method = req.method || (req.body ? 'POST' : 'GET');
  req.url = { raw: req.url };
  return { name: req.method + ' ' + req.url.raw.replace(/^\w+:\/\//, '').slice(0, 60), request: req };
}

function sampleFromSchema(s, defs, depth = 0) {
  if (!s || depth > 6) return null;
  if (s.$ref) { const k = s.$ref.split('/').pop(); return sampleFromSchema(defs[k], defs, depth + 1); }
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
  if (s.allOf) return Object.assign({}, ...s.allOf.map((x) => sampleFromSchema(x, defs, depth + 1) || {}));
  if (s.oneOf || s.anyOf) return sampleFromSchema((s.oneOf || s.anyOf)[0], defs, depth + 1);
  switch (s.type) {
    case 'object': case undefined: if (!s.properties) return s.type ? {} : null; return Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, sampleFromSchema(v, defs, depth + 1)]));
    case 'array': return [sampleFromSchema(s.items, defs, depth + 1)];
    case 'integer': case 'number': return 0;
    case 'boolean': return true;
    default: return s.format === 'date-time' ? '2026-01-01T00:00:00Z' : s.format === 'uuid' ? '00000000-0000-0000-0000-000000000000' : 'string';
  }
}
// OpenAPI 3.x and Swagger 2.0 (JSON) to a collection: one folder per tag, a request per operation,
// a baseUrl collection variable, parameters, sample bodies from schemas, and the security scheme.
function fromOpenApi(doc) {
  if (typeof doc === 'string') { try { doc = JSON.parse(doc); } catch { throw new Error('Only JSON OpenAPI documents are read; convert YAML to JSON first.'); } }
  const v3 = !!doc.openapi, v2 = doc.swagger === '2.0';
  if (!v3 && !v2) throw new Error('This is not an OpenAPI 3 or Swagger 2 document.');
  const defs = v3 ? ((doc.components && doc.components.schemas) || {}) : (doc.definitions || {});
  const base = v3 ? ((doc.servers && doc.servers[0] && doc.servers[0].url) || 'http://localhost') : `${(doc.schemes && doc.schemes[0]) || 'https'}://${doc.host || 'localhost'}${doc.basePath || ''}`;
  const folders = new Map(); const loose = []; const skipped = [];
  for (const [p, ops] of Object.entries(doc.paths || {})) {
    for (const [m, op] of Object.entries(ops || {})) {
      if (!METHODS.includes(m.toUpperCase())) continue;
      const params = (op.parameters || []).concat(ops.parameters || []).map((x) => (x.$ref ? (v3 ? (doc.components.parameters || {})[x.$ref.split('/').pop()] : (doc.parameters || {})[x.$ref.split('/').pop()]) : x)).filter(Boolean);
      const query = params.filter((x) => x.in === 'query').map((x) => ({ key: x.name, value: String(x.example != null ? x.example : ''), disabled: !x.required, description: x.description || '' }));
      const header = params.filter((x) => x.in === 'header').map((x) => ({ key: x.name, value: String(x.example != null ? x.example : '') }));
      const pathVars = params.filter((x) => x.in === 'path').map((x) => ({ key: x.name, value: String(x.example != null ? x.example : '') }));
      const rawPath = p.replace(/\{([^}]+)\}/g, ':$1');
      const req = { method: m.toUpperCase(), header, url: { raw: '{{baseUrl}}' + rawPath + (query.filter((q) => !q.disabled).length ? '?' + query.filter((q) => !q.disabled).map((q) => q.key + '=' + q.value).join('&') : ''), host: ['{{baseUrl}}'], path: rawPath.split('/').filter(Boolean), query, variable: pathVars }, description: op.description || op.summary || '' };
      let schema = null;
      if (v3 && op.requestBody) { const c = (op.requestBody.content || {}); const ct = Object.keys(c)[0]; if (ct) { schema = c[ct].schema; req.header.push({ key: 'Content-Type', value: ct }); if (c[ct].example) req.body = { mode: 'raw', raw: JSON.stringify(c[ct].example, null, 2), options: { raw: { language: 'json' } } }; } }
      if (v2) { const b = params.find((x) => x.in === 'body'); if (b) { schema = b.schema; req.header.push({ key: 'Content-Type', value: 'application/json' }); } }
      if (schema && !req.body) req.body = { mode: 'raw', raw: JSON.stringify(sampleFromSchema(schema, defs), null, 2), options: { raw: { language: 'json' } } };
      const item = { name: op.summary || op.operationId || `${m.toUpperCase()} ${p}`, request: req };
      const tag = (op.tags && op.tags[0]) || null;
      if (tag) { if (!folders.has(tag)) folders.set(tag, { name: tag, item: [] }); folders.get(tag).item.push(item); } else loose.push(item);
    }
  }
  const schemes = v3 ? ((doc.components && doc.components.securitySchemes) || {}) : (doc.securityDefinitions || {});
  const first = Object.values(schemes)[0];
  let auth;
  if (first) {
    if ((first.type === 'http' && first.scheme === 'bearer') || first.type === 'oauth2' || first.type === 'openIdConnect') auth = { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] };
    else if (first.type === 'http' && first.scheme === 'basic' || first.type === 'basic') auth = { type: 'basic', basic: [{ key: 'username', value: '{{username}}' }, { key: 'password', value: '{{password}}' }] };
    else if (first.type === 'apiKey') auth = { type: 'apikey', apikey: [{ key: 'key', value: first.name }, { key: 'value', value: '{{apiKey}}' }, { key: 'in', value: first.in === 'query' ? 'query' : 'header' }] };
    else skipped.push('security scheme ' + first.type);
  }
  return { info: { name: (doc.info && doc.info.title) || 'Imported API', description: (doc.info && doc.info.description) || '', schema: SCHEMA_V21 }, item: [...folders.values(), ...loose], variable: [{ key: 'baseUrl', value: base }], auth, _notRead: skipped };
}
function fromHar(har) {
  if (typeof har === 'string') har = JSON.parse(har);
  const entries = (har && har.log && har.log.entries) || [];
  if (!entries.length) throw new Error('The HAR file has no entries.');
  return { info: { name: 'Imported HAR', schema: SCHEMA_V21 }, item: entries.map((e, i) => {
    const r = e.request;
    const req = { method: r.method, url: { raw: r.url }, header: (r.headers || []).filter((h) => !/^:/.test(h.name) && !/^(content-length|host)$/i.test(h.name)).map((h) => ({ key: h.name, value: h.value })) };
    if (r.postData) req.body = r.postData.params && r.postData.params.length ? { mode: 'urlencoded', urlencoded: r.postData.params.map((p) => ({ key: p.name, value: p.value || '' })) } : { mode: 'raw', raw: r.postData.text || '', options: { raw: { language: /json/.test(r.postData.mimeType || '') ? 'json' : 'text' } } };
    return { name: `${i + 1}. ${r.method} ${r.url.replace(/^\w+:\/\//, '').slice(0, 60)}`, request: req };
  }) };
}
// Accepts a Postman v2.0 or v2.1 collection and returns v2.1. v2.0 differs mainly in auth (an
// object instead of a key-value list) and URLs as strings.
function normalizeCollection(c) {
  if (typeof c === 'string') c = JSON.parse(c);
  if (c && c.collection && c.collection.info) c = c.collection; // Postman API wrapper
  if (!c || !c.info || !Array.isArray(c.item)) throw new Error('This is not a Postman collection (no info and item).');
  const notRead = [];
  const fixAuth = (a) => { if (!a || !a.type) return a; const v = a[a.type]; if (v && !Array.isArray(v) && typeof v === 'object') a[a.type] = Object.entries(v).map(([key, value]) => ({ key, value })); if (!AUTH_TYPES.includes(a.type)) notRead.push('authorization type ' + a.type); return a; };
  let n = 0;
  const fix = (it) => {
    if (!it.id) it.id = 'i' + (++n).toString(36) + crypto.randomBytes(3).toString('hex');
    if (it.auth) fixAuth(it.auth);
    if (isFolder(it)) it.item.forEach(fix);
    else if (it.request) { if (typeof it.request === 'string') it.request = { method: 'GET', url: { raw: it.request } }; if (typeof it.request.url === 'string') it.request.url = { raw: it.request.url }; if (it.request.auth) fixAuth(it.request.auth); }
    else notRead.push('item "' + (it.name || '?') + '" with no request');
  };
  if (c.auth) fixAuth(c.auth);
  c.item.forEach(fix);
  c.info.schema = SCHEMA_V21;
  return { collection: c, notRead };
}
function normalizeEnvironment(e) {
  if (typeof e === 'string') e = JSON.parse(e);
  if (e && e.environment) e = e.environment;
  if (!e || !Array.isArray(e.values)) throw new Error('This is not a Postman environment (no values).');
  return { name: e.name || 'Environment', values: e.values.map((v) => ({ key: v.key, value: v.value == null ? '' : String(v.value), type: v.type === 'secret' ? 'secret' : 'default', enabled: v.enabled !== false })) };
}
// What kind of file is this? 'collection', 'environment', 'openapi', 'har', 'curl' or null.
function sniff(text) {
  const t = String(text).trim();
  if (/^curl(\.exe)?\s/i.test(t)) return 'curl';
  let j; try { j = JSON.parse(t); } catch { return null; }
  if (j.info && j.item || j.collection && j.collection.info) return 'collection';
  if (Array.isArray(j.values) || j.environment && Array.isArray(j.environment.values)) return 'environment';
  if (j.openapi || j.swagger) return 'openapi';
  if (j.log && j.log.entries) return 'har';
  if (j._type === 'export' && j.__export_format) return 'insomnia';
  return null;
}
function fromInsomnia(doc) {
  if (typeof doc === 'string') doc = JSON.parse(doc);
  const res = doc.resources || [];
  const groups = new Map(res.filter((r) => r._type === 'request_group').map((g) => [g._id, { name: g.name, item: [], parentId: g.parentId }]));
  const root = { info: { name: (res.find((r) => r._type === 'workspace') || {}).name || 'Imported from Insomnia', schema: SCHEMA_V21 }, item: [] };
  const conv = (s) => String(s || '').replace(/\{\{\s*_\.([\w.-]+)\s*\}\}/g, '{{$1}}');
  for (const r of res.filter((x) => x._type === 'request')) {
    const req = { method: r.method || 'GET', url: { raw: conv(r.url) }, header: (r.headers || []).map((h) => ({ key: h.name, value: conv(h.value), disabled: !!h.disabled })) };
    if (r.body && r.body.text) req.body = { mode: 'raw', raw: conv(r.body.text), options: { raw: { language: /json/.test(r.body.mimeType || '') ? 'json' : 'text' } } };
    if (r.authentication && r.authentication.type === 'bearer') req.auth = { type: 'bearer', bearer: [{ key: 'token', value: conv(r.authentication.token) }] };
    if (r.authentication && r.authentication.type === 'basic') req.auth = { type: 'basic', basic: [{ key: 'username', value: conv(r.authentication.username) }, { key: 'password', value: conv(r.authentication.password) }] };
    const it = { name: r.name, request: req };
    (groups.get(r.parentId) || root).item.push(it);
  }
  for (const g of groups.values()) (groups.get(g.parentId) || root).item.push({ name: g.name, item: g.item });
  const env = res.find((r) => r._type === 'environment');
  if (env && env.data) root.variable = Object.entries(env.data).map(([key, value]) => ({ key, value: typeof value === 'string' ? value : JSON.stringify(value) }));
  return root;
}

// ---------- export ----------
function toPostman(c) {
  const strip = (it) => { const o = Object.assign({}, it); delete o._ui; if (o.item) o.item = o.item.map(strip); return o; };
  const out = strip(c); out.info = Object.assign({}, c.info, { schema: SCHEMA_V21 }); delete out._notRead;
  return out;
}
// Secret values never leave: environments export with secret values blanked.
function toEnvironmentExport(env) { return { name: env.name, values: env.values.map((v) => ({ key: v.key, value: v.type === 'secret' ? '' : v.value, type: v.type, enabled: v.enabled })), _postman_variable_scope: 'environment' }; }
function toOpenApi(c) {
  const paths = {};
  for (const { item } of walk(c.item)) {
    const r = item.request; const raw = urlRaw(r.url).replace(/^\{\{baseUrl\}\}/, '').replace(/^\w+:\/\/[^/]+/, '').split('?')[0] || '/';
    const p = raw.replace(/:([A-Za-z_]\w*)/g, '{$1}').replace(/\{\{([^}]+)\}\}/g, '{$1}');
    paths[p] = paths[p] || {};
    paths[p][String(r.method || 'GET').toLowerCase()] = { summary: item.name, parameters: [...p.matchAll(/\{([^}]+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })), responses: { default: { description: 'Response' } } };
  }
  const base = (toMap(c.variable).baseUrl) || 'http://localhost';
  return { openapi: '3.0.3', info: { title: c.info.name, version: '1.0.0' }, servers: [{ url: base }], paths };
}

// ---------- code snippets ----------
const sq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const dq = (s) => JSON.stringify(String(s));
const SNIPPETS = {
  curl: (r) => ['curl --request ' + r.method + ' \\', '  --url ' + sq(r.url) + (r.headers.length || r.bodyText != null ? ' \\' : '')].concat(r.headers.map((h, i) => '  --header ' + sq(h.key + ': ' + h.value) + (i < r.headers.length - 1 || r.bodyText != null ? ' \\' : ''))).concat(r.bodyText != null ? ['  --data ' + sq(r.bodyText)] : []).join('\n'),
  powershell: (r) => `$headers = @{\n${r.headers.map((h) => `    ${dq(h.key)} = ${dq(h.value)}`).join('\n')}\n}\n$response = Invoke-RestMethod -Uri ${dq(r.url)} -Method ${r.method} -Headers $headers${r.bodyText != null ? ` -Body ${dq(r.bodyText)}` : ''}\n$response | ConvertTo-Json -Depth 10`,
  fetch: (r) => `const response = await fetch(${dq(r.url)}, {\n  method: ${dq(r.method)},\n  headers: {\n${r.headers.map((h) => `    ${dq(h.key)}: ${dq(h.value)}`).join(',\n')}\n  }${r.bodyText != null ? `,\n  body: ${dq(r.bodyText)}` : ''}\n});\nconsole.log(response.status, await response.text());`,
  node: (r) => `const https = require(${dq(/^http:/i.test(r.url) ? 'http' : 'https')});\nconst req = https.request(${dq(r.url)}, {\n  method: ${dq(r.method)},\n  headers: {\n${r.headers.map((h) => `    ${dq(h.key)}: ${dq(h.value)}`).join(',\n')}\n  }\n}, (res) => {\n  let body = '';\n  res.on('data', (c) => { body += c; });\n  res.on('end', () => console.log(res.statusCode, body));\n});\n${r.bodyText != null ? `req.write(${dq(r.bodyText)});\n` : ''}req.end();`,
  python: (r) => `import requests\n\nresponse = requests.request(\n    ${dq(r.method)},\n    ${dq(r.url)},\n    headers={\n${r.headers.map((h) => `        ${dq(h.key)}: ${dq(h.value)},`).join('\n')}\n    },${r.bodyText != null ? `\n    data=${dq(r.bodyText)},` : ''}\n)\nprint(response.status_code, response.text)`,
  csharp: (r) => `using var client = new HttpClient();\nvar request = new HttpRequestMessage(new HttpMethod(${dq(r.method)}), ${dq(r.url)});\n${r.headers.filter((h) => !/^content-type$/i.test(h.key)).map((h) => `request.Headers.TryAddWithoutValidation(${dq(h.key)}, ${dq(h.value)});`).join('\n')}${r.bodyText != null ? `\nrequest.Content = new StringContent(${dq(r.bodyText)}, System.Text.Encoding.UTF8, ${dq((r.headers.find((h) => /^content-type$/i.test(h.key)) || { value: 'text/plain' }).value.split(';')[0])});` : ''}\nvar response = await client.SendAsync(request);\nConsole.WriteLine($"{(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}");`,
  go: (r) => `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n\t"strings"\n)\n\nfunc main() {\n\treq, _ := http.NewRequest(${dq(r.method)}, ${dq(r.url)}, ${r.bodyText != null ? `strings.NewReader(${dq(r.bodyText)})` : 'nil'})\n${r.headers.map((h) => `\treq.Header.Set(${dq(h.key)}, ${dq(h.value)})`).join('\n')}\n\tres, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer res.Body.Close()\n\tbody, _ := io.ReadAll(res.Body)\n\tfmt.Println(res.StatusCode, string(body))\n\t_ = strings.NewReader\n}`,
  java: (r) => `HttpClient client = HttpClient.newHttpClient();\nHttpRequest request = HttpRequest.newBuilder()\n    .uri(URI.create(${dq(r.url)}))\n${r.headers.filter((h) => !/^(user-agent|host|content-length)$/i.test(h.key)).map((h) => `    .header(${dq(h.key)}, ${dq(h.value)})`).join('\n')}\n    .method(${dq(r.method)}, ${r.bodyText != null ? `HttpRequest.BodyPublishers.ofString(${dq(r.bodyText)})` : 'HttpRequest.BodyPublishers.noBody()'})\n    .build();\nHttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());\nSystem.out.println(response.statusCode() + " " + response.body());`,
  kotlin: (r) => `val client = OkHttpClient()\nval request = Request.Builder()\n    .url(${dq(r.url)})\n    .method(${dq(r.method)}, ${r.bodyText != null ? `${dq(r.bodyText)}.toRequestBody()` : 'null'})\n${r.headers.map((h) => `    .addHeader(${dq(h.key)}, ${dq(h.value)})`).join('\n')}\n    .build()\nclient.newCall(request).execute().use { println("\${it.code} \${it.body?.string()}") }`,
  swift: (r) => `var request = URLRequest(url: URL(string: ${dq(r.url)})!)\nrequest.httpMethod = ${dq(r.method)}\n${r.headers.map((h) => `request.setValue(${dq(h.value)}, forHTTPHeaderField: ${dq(h.key)})`).join('\n')}${r.bodyText != null ? `\nrequest.httpBody = ${dq(r.bodyText)}.data(using: .utf8)` : ''}\nlet (data, response) = try await URLSession.shared.data(for: request)\nprint((response as? HTTPURLResponse)?.statusCode ?? 0, String(decoding: data, as: UTF8.self))`,
  php: (r) => `<?php\n$ch = curl_init(${dq(r.url)});\ncurl_setopt_array($ch, [\n    CURLOPT_CUSTOMREQUEST => ${dq(r.method)},\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_HTTPHEADER => [\n${r.headers.map((h) => `        ${dq(h.key + ': ' + h.value)},`).join('\n')}\n    ],${r.bodyText != null ? `\n    CURLOPT_POSTFIELDS => ${dq(r.bodyText)},` : ''}\n]);\n$body = curl_exec($ch);\necho curl_getinfo($ch, CURLINFO_HTTP_CODE) . ' ' . $body;`,
  ruby: (r) => `require 'net/http'\nrequire 'uri'\n\nuri = URI(${dq(r.url)})\nhttp = Net::HTTP.new(uri.host, uri.port)\nhttp.use_ssl = uri.scheme == 'https'\nrequest = Net::HTTPGenericRequest.new(${dq(r.method)}, ${r.bodyText != null}, true, uri.request_uri)\n${r.headers.map((h) => `request[${dq(h.key)}] = ${dq(h.value)}`).join('\n')}${r.bodyText != null ? `\nrequest.body = ${dq(r.bodyText)}` : ''}\nresponse = http.request(request)\nputs "#{response.code} #{response.body}"`
};
const SNIPPET_LANGS = [['curl', 'cURL'], ['powershell', 'PowerShell'], ['fetch', 'JavaScript fetch'], ['node', 'Node.js'], ['python', 'Python requests'], ['csharp', 'C# HttpClient'], ['go', 'Go'], ['java', 'Java HttpClient'], ['kotlin', 'Kotlin OkHttp'], ['swift', 'Swift URLSession'], ['php', 'PHP cURL'], ['ruby', 'Ruby Net::HTTP']];
// The snippet generator: one request or a whole folder or collection as one script.
// opts: { keepVariables, comments, secretValues: [values to swap back to their names, by name] }
const COMMENT = { curl: '#', powershell: '#', python: '#', ruby: '#' };
const WRAP = { fetch: ['{', '}'], node: ['{', '}'], csharp: ['{', '}'], java: ['{', '}'], kotlin: ['run {', '}'], swift: ['do {', '}'] };
const keepScope = () => ({ keep: true, get: () => '' });
function restoreVars(text) { return text.replace(/MVLVAR([0-9a-f]+)MVLEND/g, (_, h) => '{{' + Buffer.from(h, 'hex').toString() + '}}').replace(/MVLVAR([0-9a-f]+)MVLEND/gi, (_, h) => '{{' + Buffer.from(h, 'hex').toString() + '}}'); }
function generateSnippets(list, lang, scope, opts = {}) {
  if (!SNIPPETS[lang]) throw new Error('Unknown snippet language ' + lang);
  if (list.length > 1 && lang === 'go') throw new Error('Go needs one main function per program; pick one request, or choose another language for a whole folder.');
  const c = COMMENT[lang] || '//';
  const parts = list.map(({ item, parents }, i) => {
    let built;
    try { built = buildRequest(item, parents, opts.keepVariables ? keepScope() : scope); }
    catch (e) { return `${c} ${item.name}: ${e.message}`; }
    let text = snippet(lang, built);
    // Percent-encoding by URL parsing can turn the marker into upper-case hex; both are restored.
    text = restoreVars(text.replace(/MVLVAR([0-9A-Fa-f]+)MVLEND/g, (m) => m));
    for (const [name, value] of opts.secretValues || []) if (value && value.length >= 4) text = text.split(value).join('{{' + name + '}}');
    if (lang === 'php' && i > 0) text = text.replace(/^<\?php\n/, '');
    if (list.length > 1 && WRAP[lang]) text = WRAP[lang][0] + '\n' + text.split('\n').map((l) => (l ? '    ' + l : l)).join('\n') + '\n' + WRAP[lang][1];
    const head = opts.comments === false ? '' : `${c} ${parents.slice(1).map((p) => p.name).concat(item.name).join(' / ')}\n${built.missing && built.missing.length && !opts.keepVariables ? `${c} Not defined: ${built.missing.join(', ')}\n` : ''}`;
    return head + text;
  });
  return parts.join('\n\n') + '\n';
}
function snippet(lang, built) { const f = SNIPPETS[lang]; if (!f) throw new Error('Unknown snippet language ' + lang); return f(Object.assign({}, built, { headers: built.headers.filter((h) => !/^(user-agent|accept)$/i.test(h.key) || !h.auto) })); }

// ---------- data files ----------
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (q) throw new Error('A quoted value in the CSV file is not closed.');
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = (rows.shift() || []).map((h) => h.trim());
  return rows.filter((r) => r.some((x) => x !== '')).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : r[i]])));
}
function parseDataFile(name, text) {
  if (/\.json$/i.test(name) || /^\s*\[/.test(text)) { const j = JSON.parse(text); if (!Array.isArray(j)) throw new Error('A JSON data file must be an array of objects.'); return j.map((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]))); }
  return parseCsv(text);
}

// ---------- documentation ----------
function toMarkdownDocs(c) {
  const lines = ['# ' + c.info.name, '', c.info.description || '', ''];
  const emit = (items, depth) => {
    for (const it of items) {
      if (isFolder(it)) { lines.push('#'.repeat(Math.min(6, depth + 1)) + ' ' + it.name, '', it.description || '', ''); emit(it.item, depth + 1); continue; }
      const r = it.request || {};
      lines.push('#'.repeat(Math.min(6, depth + 1)) + ' ' + it.name, '', '`' + (r.method || 'GET') + ' ' + urlRaw(r.url) + '`', '');
      if (r.description) lines.push(typeof r.description === 'string' ? r.description : r.description.content || '', '');
      const hs = (r.header || []).filter((h) => !h.disabled);
      if (hs.length) { lines.push('| Header | Value |', '| --- | --- |', ...hs.map((h) => `| ${h.key} | ${h.value} |`), ''); }
      if (r.body && r.body.mode === 'raw' && r.body.raw) lines.push('```' + ((r.body.options && r.body.options.raw && r.body.options.raw.language) || ''), r.body.raw, '```', '');
      for (const ex of it.response || []) lines.push('Example response: ' + (ex.name || '') + ' (' + (ex.code || '') + ')', '', '```', String(ex.body || '').slice(0, 4000), '```', '');
    }
  };
  emit(c.item, 1);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

// ---------- mock server matching ----------
// Finds the saved example that answers a request: same method, the path matching with :vars and
// {{vars}} as wildcards; an x-mock-response-name header picks an example by name.
function mockMatch(collection, method, pathname, headers = {}) {
  const want = headers['x-mock-response-name'];
  const cands = [];
  for (const { item } of walk(collection.item)) {
    for (const ex of item.response || []) {
      const r = ex.originalRequest || item.request;
      if (String(r.method || 'GET').toUpperCase() !== method.toUpperCase()) continue;
      const raw = urlRaw(r.url).replace(/^\{\{[^}]+\}\}/, '').replace(/^\w+:\/\/[^/]+/, '').split('?')[0] || '/';
      const rx = new RegExp('^' + raw.split('/').map((seg) => (/^:|\{\{/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/') + '/?$');
      if (rx.test(pathname)) cands.push({ ex, score: raw.split('/').filter((s) => s && !/^:|\{\{/.test(s)).length });
    }
  }
  if (!cands.length) return null;
  if (want) { const n = cands.find((c) => c.ex.name === want); if (n) return n.ex; }
  cands.sort((a, b) => b.score - a.score || (Number(a.ex.code) === 200 ? -1 : 1));
  return cands[0].ex;
}

const API = {
  METHODS, AUTH_TYPES, AUTH_UNBUILT, SCHEMA_V21, SNIPPET_LANGS,
  makeScope, resolve, walk, findItem, isFolder, effectiveAuth, authParams, urlRaw, buildRequest, applyAuth, digestAnswer,
  fromCurl, fromOpenApi, fromHar, fromInsomnia, normalizeCollection, normalizeEnvironment, sniff,
  toPostman, toEnvironmentExport, toOpenApi, snippet, generateSnippets, parseCsv, parseDataFile, toMarkdownDocs, mockMatch,
  _internal: { awsV4, oauth1, hawk, edgegrid, jwt, shellSplit, sampleFromSchema }
};
if (typeof module === 'object' && module.exports) module.exports = API; else self.MVLApiCore = API;
})();
