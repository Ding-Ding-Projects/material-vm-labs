'use strict';
// API running machine, main-process side. The page asks here for everything that needs the
// network, files or a process, and gets plain data back.
//
// Workspace file: <userData>/api-workspace.json (collections, environments, globals, history,
// settings). Environment values marked secret are sealed with the operating-system credential
// store (Electron safeStorage) and the page only ever sees whether one is set. OAuth 2.0 tokens
// are sealed the same way.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('./api-core');
const engine = require('./api-engine');
const remote = require('./api-remote');
const mqtt = require('./api-mqtt');
const grpc = require('./api-grpc');

const MAX = { collections: 500, items: 5000, history: 300, text: 20 * 1024 * 1024, name: 200 };
const id = (p) => p + crypto.randomBytes(6).toString('hex');
const str = (v, n = MAX.name) => { if (typeof v !== 'string' || !v.trim() || v.length > n) throw new Error('A name is empty or too long.'); return v.trim(); };

function register(ipcMain, app, opts = {}) {
  let electron = {};
  try { electron = require('electron'); } catch { /* tests run without Electron */ }
  const { safeStorage, dialog, shell } = electron;
  const dir = () => app.getPath('userData');
  const file = () => path.join(dir(), 'api-workspace.json');
  const sealedFile = () => path.join(dir(), 'api-secrets.json');
  const vaultOk = () => { try { return !!safeStorage && safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function' && safeStorage.getSelectedStorageBackend() === 'basic_text'); } catch { return false; } };
  const atomic = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, f); };
  const blank = () => ({ version: 1, collections: [], environments: [], globals: [], history: [], activeEnvironment: null, settings: { verifyTls: true, followRedirects: true, timeoutMs: 30000, runScripts: true, trustedScripts: [], sshHosts: [] }, cookies: [], protos: [] });
  let ws = null;
  const load = () => { if (ws) return ws; try { ws = Object.assign(blank(), JSON.parse(fs.readFileSync(file(), 'utf8'))); } catch { ws = blank(); } return ws; };
  const save = () => atomic(file(), ws);
  const sealedAll = () => { try { return JSON.parse(fs.readFileSync(sealedFile(), 'utf8')) || {}; } catch { return {}; } };
  const seal = (key, value) => { const all = sealedAll(); if (value == null || value === '') delete all[key]; else { if (!vaultOk()) throw new Error('The operating-system credential store is not available, so secret values cannot be kept.'); all[key] = safeStorage.encryptString(String(value)).toString('base64'); } atomic(sealedFile(), all); };
  const unseal = (key) => { const v = sealedAll()[key]; if (!v || !vaultOk()) return null; try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return null; } };
  const secretKey = (envId, k) => 'env:' + envId + ':' + k;

  // The page sees secret values only as { secret: true, set: bool }.
  const publicEnv = (e) => ({ id: e.id, name: e.name, values: e.values.map((v) => (v.type === 'secret' ? { key: v.key, type: 'secret', enabled: v.enabled !== false, value: '', set: !!sealedAll()[secretKey(e.id, v.key)] } : v)) });
  const fullEnv = (e) => (e ? { name: e.name, values: e.values.map((v) => (v.type === 'secret' ? Object.assign({}, v, { value: unseal(secretKey(e.id, v.key)) || '' }) : v)) } : { name: '', values: [] });
  // The app's own master collection ships read-only as the example; it is read from the build each
  // time, so an update refreshes it and never touches a copy the person made.
  const EXAMPLE_ID = 'example-material-vm-labs';
  const exampleDir = () => [opts.collectionsDir, path.join(__dirname, '..', '..', '..', 'collections'), path.join(process.resourcesPath || '', 'collections')].filter(Boolean).find((d) => { try { return fs.existsSync(path.join(d, 'material-vm-labs.postman_collection.json')); } catch { return false; } });
  let exampleCache = null;
  const example = () => {
    if (exampleCache) return exampleCache;
    const d = exampleDir(); if (!d) return null;
    try { const c = core.normalizeCollection(fs.readFileSync(path.join(d, 'material-vm-labs.postman_collection.json'), 'utf8')).collection; c.id = EXAMPLE_ID; c.readOnly = true; c.example = true; exampleCache = c; return c; } catch { return null; }
  };
  const findColl = (cid) => { if (cid === EXAMPLE_ID && example()) return example(); const c = load().collections.find((x) => x.id === cid); if (!c) throw new Error('That collection no longer exists.'); return c; };
  const findEnv = (eid) => (eid ? load().environments.find((x) => x.id === eid) || null : null);
  const countItems = (items) => { let n = 0; for (const it of items || []) n += 1 + (it.item ? countItems(it.item) : 0); return n; };
  const sendOpts = () => ({ verifyTls: load().settings.verifyTls !== false, followRedirects: load().settings.followRedirects !== false, timeoutMs: Math.min(300000, Math.max(1000, Number(load().settings.timeoutMs) || 30000)), httpVersion: load().settings.httpVersion === '2' ? '2' : '1.1' });
  const jar = () => { const j = new engine.CookieJar(load().cookies); return j; };
  const keepJar = (j) => { ws.cookies = j.list.slice(-500); };

  const handle = (ch, fn) => { ipcMain.removeHandler(ch); ipcMain.handle(ch, async (e, a) => { try { const r = await fn(a, e); return Object.assign({ ok: true }, r); } catch (err) { return { ok: false, error: err.message }; } }); };

  handle('api:state', () => {
    const w = load();
    return { collections: (example() ? [example()] : []).concat(w.collections), environments: w.environments.map(publicEnv), globals: w.globals, history: w.history, activeEnvironment: w.activeEnvironment, settings: w.settings, vault: vaultOk(), cookies: w.cookies.map((c) => ({ name: c.name, domain: c.domain, path: c.path, secure: c.secure, expires: c.expires })), meta: { methods: core.METHODS, authTypes: core.AUTH_TYPES, authUnbuilt: core.AUTH_UNBUILT, snippets: core.SNIPPET_LANGS, unavailable: engine.UNAVAILABLE_PROTOCOLS, baseImage: remote.BASE_IMAGE, exampleId: EXAMPLE_ID } };
  });
  handle('api:save-collection', (c) => {
    if (!c || typeof c !== 'object' || !c.info || !Array.isArray(c.item)) throw new Error('That is not a collection.');
    str(c.info.name);
    if (c.id === EXAMPLE_ID || c.readOnly) throw new Error('The example collection is read-only. Make a copy to edit it.');
    if (countItems(c.item) > MAX.items) throw new Error(`A collection can hold at most ${MAX.items} requests and folders.`);
    if (JSON.stringify(c).length > MAX.text) throw new Error('The collection is larger than 20 MB.');
    const w = load(); c.id = c.id || id('c');
    const i = w.collections.findIndex((x) => x.id === c.id);
    if (i >= 0) w.collections[i] = c; else { if (w.collections.length >= MAX.collections) throw new Error('There are too many collections.'); w.collections.push(c); }
    save(); return { id: c.id };
  });
  handle('api:copy-example', () => {
    const e = example(); if (!e) throw new Error('The example collection is missing from this build.');
    const c = JSON.parse(JSON.stringify(e)); delete c.readOnly; delete c.example; c.id = id('c'); c.info.name = e.info.name + ' (my copy)';
    const w = load(); w.collections.push(c); w.settings.trustedScripts = [...new Set((w.settings.trustedScripts || []).concat(c.id))]; save();
    return { id: c.id };
  });
  handle('api:example-environment', () => {
    const d = exampleDir(); if (!d) throw new Error('The example environment is missing from this build.');
    const e = core.normalizeEnvironment(fs.readFileSync(path.join(d, 'material-vm-labs.postman_environment.json'), 'utf8'));
    const w = load(); const env = { id: id('e'), name: e.name, values: e.values.map((v) => (v.type === 'secret' ? { key: v.key, type: 'secret', enabled: true } : v)) };
    w.environments.push(env); if (!w.activeEnvironment) w.activeEnvironment = env.id; save(); return { id: env.id };
  });
  handle('api:delete-collection', (cid) => {
    if (cid === EXAMPLE_ID) throw new Error('The example collection ships with the app and cannot be deleted.'); const w = load(); const n = w.collections.length; w.collections = w.collections.filter((x) => x.id !== cid); if (n === w.collections.length) throw new Error('That collection no longer exists.'); w.settings.trustedScripts = (w.settings.trustedScripts || []).filter((x) => x !== cid); save(); return {}; });
  handle('api:save-environment', (e) => {
    if (!e || !Array.isArray(e.values)) throw new Error('That is not an environment.');
    const w = load(); const env = { id: e.id || id('e'), name: str(e.name), values: [] };
    for (const v of e.values.slice(0, 1000)) {
      if (!v || typeof v.key !== 'string' || !v.key.trim()) continue;
      if (v.type === 'secret') { if (typeof v.value === 'string' && v.value !== '') seal(secretKey(env.id, v.key), v.value); if (v.clear) seal(secretKey(env.id, v.key), null); env.values.push({ key: v.key, type: 'secret', enabled: v.enabled !== false }); }
      else env.values.push({ key: v.key, value: v.value == null ? '' : String(v.value), type: 'default', enabled: v.enabled !== false });
    }
    // A secret whose key was removed loses its sealed value.
    const old = w.environments.find((x) => x.id === env.id);
    if (old) for (const v of old.values) if (v.type === 'secret' && !env.values.some((x) => x.type === 'secret' && x.key === v.key)) seal(secretKey(env.id, v.key), null);
    const i = w.environments.findIndex((x) => x.id === env.id);
    if (i >= 0) w.environments[i] = env; else w.environments.push(env);
    save(); return { id: env.id };
  });
  handle('api:delete-environment', (eid) => { const w = load(); const e = w.environments.find((x) => x.id === eid); if (!e) throw new Error('That environment no longer exists.'); for (const v of e.values) if (v.type === 'secret') seal(secretKey(e.id, v.key), null); w.environments = w.environments.filter((x) => x.id !== eid); if (w.activeEnvironment === eid) w.activeEnvironment = null; save(); return {}; });
  handle('api:set-active-environment', (eid) => { const w = load(); if (eid && !findEnv(eid)) throw new Error('That environment no longer exists.'); w.activeEnvironment = eid || null; save(); return {}; });
  handle('api:save-globals', (list) => { if (!Array.isArray(list)) throw new Error('Globals must be a list.'); load().globals = list.slice(0, 1000).filter((v) => v && typeof v.key === 'string' && v.key.trim()).map((v) => ({ key: v.key, value: String(v.value == null ? '' : v.value), enabled: v.enabled !== false })); save(); return {}; });
  handle('api:save-settings', (s) => { const w = load(); w.settings = Object.assign(w.settings, { verifyTls: s.verifyTls !== false, followRedirects: s.followRedirects !== false, timeoutMs: Math.min(300000, Math.max(1000, Number(s.timeoutMs) || 30000)), runScripts: s.runScripts !== false, httpVersion: s.httpVersion === '2' ? '2' : '1.1' }); save(); return {}; });
  handle('api:trust-scripts', (cid) => { if (cid === EXAMPLE_ID) return {}; findColl(cid); const w = load(); w.settings.trustedScripts = [...new Set((w.settings.trustedScripts || []).concat(cid))]; save(); return {}; });
  handle('api:clear-history', () => { load().history = []; save(); return {}; });
  handle('api:clear-cookies', (domain) => { const w = load(); w.cookies = domain ? w.cookies.filter((c) => c.domain !== domain) : []; save(); return {}; });

  const scopeFor = (c, envId, extra = {}) => { const env = fullEnv(findEnv(envId)); return core.makeScope({ local: extra.local, data: extra.data, environment: env.values.filter((v) => v.enabled !== false), collection: c ? c.variable : [], globals: load().globals }); };
  const resolveAuthParams = (auth, scope) => Object.fromEntries(Object.entries(core.authParams(auth)).map(([k, v]) => [k, typeof v === 'string' ? core.resolve(v, scope) : v]));
  const tokenKey = (cid, auth) => 'oauth2:' + cid + ':' + crypto.createHash('sha256').update(JSON.stringify(core.authParams(auth))).digest('hex').slice(0, 16);
  const itemFrom = (a) => {
    if (a.item) return { item: a.item, parents: a.collectionId ? [findColl(a.collectionId)] : [], coll: a.collectionId ? findColl(a.collectionId) : null };
    const c = findColl(a.collectionId); const f = core.findItem(c, a.itemId); if (!f) throw new Error('That request no longer exists.');
    return { item: f.item, parents: f.parents, coll: c };
  };

  // One request, with the scripts of its folders when the collection's scripts are trusted.
  let sandbox = null;
  const getSandbox = () => { if (!sandbox) sandbox = new engine.Sandbox({ execPath: opts.execPath || process.execPath, sendFor: (r) => engine.send(core.buildRequest({ request: { method: r.method, url: { raw: r.url }, header: r.header, body: r.body } }, [], core.makeScope({})), Object.assign({ jar: jar() }, sendOpts())) }); return sandbox; };
  const sends = new Map();
  handle('api:send', async (a, e) => {
    const { item, parents, coll } = itemFrom(a || {});
    const w = load(); const envObj = findEnv(a.environmentId === undefined ? w.activeEnvironment : a.environmentId);
    const ac = new AbortController(); const key = String(a.requestKey || 'one'); sends.set(key, ac);
    const j = jar();
    const scriptsOk = !!coll && w.settings.runScripts !== false && (coll.id === EXAMPLE_ID || (w.settings.trustedScripts || []).includes(coll.id));
    const hasScripts = !!(engine.scriptOf(item.event, 'prerequest') || engine.scriptOf(item.event, 'test') || parents.some((p) => engine.scriptOf(p.event, 'prerequest') || engine.scriptOf(p.event, 'test')));
    try {
      if (coll && hasScripts && scriptsOk) {
        // Reuse the runner for one request so scripts, flow and variable changes behave the same.
        const single = Object.assign({}, coll, { item: [Object.assign({}, item, { id: item.id || 'adhoc' })] });
        // Keep folder scripts by nesting the request back into its folders.
        let wrapped = single.item[0];
        for (const p of parents.slice(1).reverse()) wrapped = Object.assign({}, p, { item: [wrapped] });
        single.item = [wrapped];
        const env = fullEnv(envObj);
        const sum = await engine.runCollection({ collection: single, environment: env, globals: w.globals, iterations: 1, sandbox: getSandbox(), jar: j, sendOpts: sendOpts(), signal: ac.signal });
        const ex = sum.executions[0] || {};
        // Script variable changes are kept, as Postman keeps them.
        if (envObj) for (const v of envObj.values) if (v.type !== 'secret' && sum.variables.environment[v.key] !== undefined) v.value = sum.variables.environment[v.key];
        if (envObj) for (const [k, v] of Object.entries(sum.variables.environment)) if (!envObj.values.some((x) => x.key === k)) envObj.values.push({ key: k, value: v, type: 'default', enabled: true });
        for (const [k, v] of Object.entries(sum.variables.collection)) { const cv = (coll.variable = coll.variable || []).find((x) => x.key === k); if (cv) cv.value = v; else coll.variable.push({ key: k, value: v }); }
        w.globals = Object.entries(sum.variables.globals).map(([k, v]) => ({ key: k, value: v, enabled: true }));
        if (ex.error && !ex.response) throw new Error(ex.error);
        const res = Object.assign({}, ex.response, { tests: ex.tests, logs: ex.logs, scriptError: ex.error, skipped: ex.skipped, request: ex.request });
        pushHistory(item, ex.request, res);
        keepJar(j); save(); return { response: res };
      }
      const scope = scopeFor(coll, envObj && envObj.id);
      let built = core.buildRequest(item, parents, scope);
      if (built.needs === 'oauth2-token') {
        const k = tokenKey(coll ? coll.id : 'adhoc', built.auth); const saved = unseal(k);
        let tok = saved ? JSON.parse(saved) : null;
        if (!tok || (tok.expiresAt && tok.expiresAt < Date.now() + 30000)) {
          const p = resolveAuthParams(built.auth, scope);
          if (tok && tok.refreshToken) { try { tok = await engine.fetchOAuth2Token(Object.assign({}, p, { grant_type: 'refresh_token', refreshToken: tok.refreshToken }), sendOpts()); } catch { tok = null; } }
          if (!tok) { if (/^authorization_code/.test(p.grant_type || '')) throw new Error('Get a token with "Get new access token" first; the authorization-code grant signs in through your browser.'); tok = await engine.fetchOAuth2Token(p, sendOpts()); }
          if (vaultOk()) seal(k, JSON.stringify(tok));
        }
        built = core.buildRequest(item, parents, scope, { oauth2Token: tok.accessToken });
      }
      const digest = built.needs === 'digest-challenge' ? resolveAuthParams(built.auth, scope) : null;
      const res = await engine.send(built, Object.assign({ jar: j, signal: ac.signal, digestAuth: digest }, sendOpts(), item.protocolProfileBehavior && item.protocolProfileBehavior.httpVersion ? { httpVersion: item.protocolProfileBehavior.httpVersion } : {}));
      res.missing = built.missing;
      res.scriptsSkipped = hasScripts && !scriptsOk ? (w.settings.runScripts === false ? 'Scripts are turned off in settings.' : 'This collection has scripts; trust them first to run them.') : null;
      pushHistory(item, { method: built.method, url: built.url }, res);
      keepJar(j); save(); return { response: res };
    } finally { sends.delete(key); }
  });
  handle('api:cancel', (key) => { const ac = sends.get(String(key || 'one')); if (ac) ac.abort(); return { cancelled: !!ac }; });
  function pushHistory(item, req, res) {
    const w = load();
    w.history.unshift({ id: id('h'), at: new Date().toISOString(), name: item.name || '', method: req ? req.method : (item.request && item.request.method) || 'GET', url: req ? req.url : core.urlRaw(item.request && item.request.url), code: res.code, time: res.time, size: res.size && res.size.body !== undefined ? res.size.body : res.size, request: JSON.parse(JSON.stringify(item.request || {})) });
    w.history.length = Math.min(w.history.length, MAX.history);
  }

  handle('api:oauth2-token', async (a) => {
    const { item, parents, coll } = itemFrom(a || {});
    const auth = core.effectiveAuth(item, parents);
    if (auth.type !== 'oauth2') throw new Error('This request does not use OAuth 2.0.');
    const scope = scopeFor(coll, a.environmentId === undefined ? load().activeEnvironment : a.environmentId);
    const p = resolveAuthParams(auth, scope);
    let tok;
    if (/^authorization_code/.test(p.grant_type || '')) {
      if (!p.authUrl || !p.accessTokenUrl) throw new Error('Set the authorization URL and access token URL first.');
      tok = await authCodeFlow(p);
    } else tok = await engine.fetchOAuth2Token(p, sendOpts());
    seal(tokenKey(coll ? coll.id : 'adhoc', auth), JSON.stringify(tok));
    return { token: { type: tok.tokenType, scope: tok.scope, expiresAt: tok.expiresAt, hasRefresh: !!tok.refreshToken, preview: tok.accessToken.slice(0, 6) + '…' } };
  });
  handle('api:oauth2-forget', (a) => { const { item, parents, coll } = itemFrom(a || {}); seal(tokenKey(coll ? coll.id : 'adhoc', core.effectiveAuth(item, parents)), null); return {}; });
  // Authorization code (with PKCE when asked): a one-shot local listener on 127.0.0.1 receives the
  // redirect, the browser does the sign-in, and the code is exchanged here.
  function authCodeFlow(p) {
    const http = require('node:http');
    return new Promise((resolve, reject) => {
      const state = crypto.randomBytes(12).toString('hex'); const pk = engine.pkcePair();
      const srv = http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!DOCTYPE html><meta charset="utf-8"><title>Signed in</title><p style="font:16px system-ui;margin:2em">You can close this tab and go back to Material VM Labs.</p>');
        srv.close(); clearTimeout(timer);
        if (u.searchParams.get('state') !== state) return reject(new Error('The sign-in answer did not match this request, so it was refused.'));
        if (u.searchParams.get('error')) return reject(new Error('Sign-in failed: ' + u.searchParams.get('error')));
        try { resolve(await engine.fetchOAuth2Token(Object.assign({}, p, { grant_type: 'authorization_code', code: u.searchParams.get('code'), redirect_uri: redirect, code_verifier: p.grant_type === 'authorization_code_with_pkce' ? pk.verifier : undefined }), sendOpts())); } catch (e) { reject(e); }
      });
      let redirect = '';
      const timer = setTimeout(() => { srv.close(); reject(new Error('No sign-in answer within 5 minutes.')); }, 300000);
      srv.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${srv.address().port}/callback`;
        const u = new URL(p.authUrl); u.searchParams.set('response_type', 'code'); u.searchParams.set('client_id', p.clientId || ''); u.searchParams.set('redirect_uri', redirect); u.searchParams.set('state', state);
        if (p.scope) u.searchParams.set('scope', p.scope);
        if (p.grant_type === 'authorization_code_with_pkce') { u.searchParams.set('code_challenge', pk.challenge); u.searchParams.set('code_challenge_method', 'S256'); }
        if (!/^https?:$/.test(u.protocol)) { srv.close(); clearTimeout(timer); return reject(new Error('The authorization URL must be http or https.')); }
        if (shell && shell.openExternal) shell.openExternal(u.href); else { srv.close(); clearTimeout(timer); reject(new Error('No browser is available to sign in.')); }
      });
    });
  }

  // The snippet generator: one request, a folder or the whole collection as one script.
  handle('api:snippet', (a) => {
    a = a || {};
    const envId = a.environmentId === undefined ? load().activeEnvironment : a.environmentId;
    const env = findEnv(envId);
    let list, coll = null;
    if (a.item) list = [{ item: a.item, parents: a.collectionId ? [findColl(a.collectionId)] : [] }];
    else {
      coll = findColl(a.collectionId);
      if (a.itemId) { const f = core.findItem(coll, a.itemId); if (!f) throw new Error('That request no longer exists.'); list = [f]; }
      else if (a.folderId) { list = [...core.walk(coll.item, [coll])].filter((x) => x.parents.some((p) => p.id === a.folderId)); if (!list.length) throw new Error('That folder has no requests.'); }
      else list = [...core.walk(coll.item, [coll])];
    }
    if (list.length > 200) throw new Error('A script can hold at most 200 requests.');
    const secretValues = env ? env.values.filter((v) => v.type === 'secret').map((v) => [v.key, unseal(secretKey(env.id, v.key))]).filter((x) => x[1]) : [];
    const text = core.generateSnippets(list, String(a.lang || 'curl'), scopeFor(coll || (a.collectionId ? findColl(a.collectionId) : null), envId), { keepVariables: !!a.keepVariables, comments: a.comments !== false, secretValues });
    return { text, requests: list.length };
  });
  handle('api:import', (a) => {
    if (!a || typeof a.text !== 'string' || a.text.length > MAX.text) throw new Error('Paste or open the file to import (20 MB at most).');
    const kind = a.kind || core.sniff(a.text);
    const w = load();
    if (kind === 'environment') { const e = core.normalizeEnvironment(a.text); const env = { id: id('e'), name: e.name, values: [] }; for (const v of e.values) { if (v.type === 'secret') { if (v.value) seal(secretKey(env.id, v.key), v.value); env.values.push({ key: v.key, type: 'secret', enabled: v.enabled }); } else env.values.push(v); } w.environments.push(env); save(); return { kind, environmentId: env.id, name: env.name }; }
    let c, notRead = [];
    if (kind === 'collection') ({ collection: c, notRead } = core.normalizeCollection(a.text));
    else if (kind === 'openapi') { c = core.fromOpenApi(a.text); notRead = c._notRead || []; delete c._notRead; c = core.normalizeCollection(c).collection; }
    else if (kind === 'har') c = core.normalizeCollection(core.fromHar(a.text)).collection;
    else if (kind === 'insomnia') c = core.normalizeCollection(core.fromInsomnia(a.text)).collection;
    else if (kind === 'curl') {
      const it = core.fromCurl(a.text);
      if (a.intoCollectionId) { const t = findColl(a.intoCollectionId); if (t.readOnly) throw new Error('The example collection is read-only. Make a copy to add requests.'); it.id = id('i'); t.item.push(it); save(); return { kind, collectionId: t.id, itemId: it.id }; }
      c = core.normalizeCollection({ info: { name: 'Imported cURL' }, item: [it] }).collection;
    } else throw new Error('This is not a Postman collection or environment, an OpenAPI or Swagger document, a HAR file, an Insomnia export or a cURL command.');
    c.id = id('c'); if (a.name) c.info.name = String(a.name).slice(0, MAX.name);
    if (countItems(c.item) > MAX.items) throw new Error(`A collection can hold at most ${MAX.items} requests and folders.`);
    w.collections.push(c); save();
    const hasScripts = [...core.walk(c.item, [c])].some(({ item, parents }) => engine.scriptOf(item.event, 'prerequest') || engine.scriptOf(item.event, 'test') || parents.some((p) => engine.scriptOf(p.event, 'prerequest') || engine.scriptOf(p.event, 'test')));
    return { kind, collectionId: c.id, name: c.info.name, requests: [...core.walk(c.item)].length, notRead, hasScripts };
  });
  handle('api:export', (a) => {
    const c = findColl(a && a.collectionId);
    if (a.format === 'postman') return { text: JSON.stringify(core.toPostman(c), null, 2), name: c.info.name + '.postman_collection.json' };
    if (a.format === 'openapi') return { text: JSON.stringify(core.toOpenApi(c), null, 2), name: c.info.name + '.openapi.json' };
    if (a.format === 'markdown') return { text: core.toMarkdownDocs(c), name: c.info.name + '.md' };
    throw new Error('Choose Postman, OpenAPI or Markdown.');
  });
  handle('api:export-environment', (eid) => { const e = findEnv(eid); if (!e) throw new Error('That environment no longer exists.'); return { text: JSON.stringify(core.toEnvironmentExport(fullEnv(e)), null, 2), name: e.name + '.postman_environment.json', secretsLeftOut: e.values.filter((v) => v.type === 'secret').length }; });
  handle('api:open-file', async (a, e) => {
    if (!dialog) throw new Error('No file dialog is available here.');
    const win = e && e.sender && electron.BrowserWindow ? electron.BrowserWindow.fromWebContents(e.sender) : undefined;
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: a && a.data ? [{ name: 'Data files', extensions: ['csv', 'json'] }] : [{ name: 'API files', extensions: ['json', 'txt', 'har', 'sh'] }, { name: 'All files', extensions: ['*'] }] });
    if (r.canceled || !r.filePaths[0]) return { cancelled: true };
    const st = fs.statSync(r.filePaths[0]); if (st.size > MAX.text) throw new Error('The file is larger than 20 MB.');
    return { name: path.basename(r.filePaths[0]), text: fs.readFileSync(r.filePaths[0], 'utf8') };
  });
  handle('api:save-file', async (a, e) => {
    if (!dialog) throw new Error('No file dialog is available here.');
    if (!a || typeof a.text !== 'string' || a.text.length > MAX.text) throw new Error('Nothing to save.');
    const win = e && e.sender && electron.BrowserWindow ? electron.BrowserWindow.fromWebContents(e.sender) : undefined;
    const r = await dialog.showSaveDialog(win, { defaultPath: String(a.name || 'export.json').replace(/[\\/:*?"<>|]/g, '_') });
    if (r.canceled || !r.filePath) return { cancelled: true };
    fs.writeFileSync(r.filePath, a.text); return { path: r.filePath };
  });

  // The collection runner, streaming one event per request to the page.
  const runs = new Map();
  handle('api:run', async (a, e) => {
    const c = findColl(a && a.collectionId);
    const w = load();
    const scriptsOk = w.settings.runScripts !== false && (c.id === EXAMPLE_ID || (w.settings.trustedScripts || []).includes(c.id));
    const coll = scriptsOk ? c : stripScripts(c);
    let data = [];
    if (a.dataText) data = core.parseDataFile(String(a.dataName || 'data.csv'), String(a.dataText));
    const runId = id('r'); const ac = new AbortController(); runs.set(runId, ac);
    const env = fullEnv(findEnv(a.environmentId === undefined ? w.activeEnvironment : a.environmentId));
    const ping = (ev) => { try { e.sender.send('api:run-event', Object.assign({ runId }, ev)); } catch { /* window closed */ } };
    ping({ type: 'start', scriptsSkipped: scriptsOk ? null : 'Scripts were not run: trust this collection\'s scripts first.' });
    try {
      const sum = await engine.runCollection({ collection: coll, environment: env, globals: w.globals, data, iterations: Math.max(1, Math.min(10000, Number(a.iterations) || data.length || 1)), delayMs: Math.max(0, Math.min(600000, Number(a.delayMs) || 0)), folder: a.folder || null, bail: !!a.bail, sendOpts: sendOpts(), signal: ac.signal, onEvent: ping, jar: jar() });
      sum.scriptsSkipped = !scriptsOk;
      ping({ type: 'done', summary: { ok: sum.ok, tests: sum.tests, requests: sum.requests, timing: sum.timing } });
      return { runId, summary: sum, reports: { junit: engine.junitReport(sum), html: engine.htmlReport(sum), cli: engine.cliReport(sum) } };
    } finally { runs.delete(runId); }
  });
  handle('api:run-cancel', () => { for (const ac of runs.values()) ac.abort(); return { cancelled: runs.size }; });
  function stripScripts(c) { const copy = JSON.parse(JSON.stringify(c)); const strip = (x) => { delete x.event; (x.item || []).forEach(strip); }; strip(copy); return copy; }

  // Mock servers on 127.0.0.1 only.
  const mocks = new Map();
  handle('api:mock-start', async (a, e) => {
    const c = findColl(a && a.collectionId);
    if (mocks.has(c.id)) return { url: mocks.get(c.id).url };
    const examples = [...core.walk(c.item)].reduce((n, x) => n + ((x.item.response || []).length), 0);
    if (!examples) throw new Error('Save at least one example response in this collection first; the mock answers only from saved examples.');
    const port = a.port ? Number(a.port) : 0; if (port && (port < 1024 || port > 65535)) throw new Error('Choose a port from 1024 to 65535, or leave it empty.');
    const m = await engine.startMock(c, { port, delayMs: Number(a.delayMs) || 0, onHit: (h) => { try { e.sender.send('api:mock-hit', Object.assign({ collectionId: c.id }, h)); } catch { /* window closed */ } } });
    mocks.set(c.id, m); return { url: m.url, examples };
  });
  handle('api:mock-stop', async (cid) => { const m = mocks.get(cid); if (m) { await m.stop(); mocks.delete(cid); } return {}; });
  handle('api:mocks', () => ({ mocks: [...mocks.entries()].map(([cid, m]) => ({ collectionId: cid, url: m.url })) }));

  // WebSocket and server-sent events sessions.
  const sockets = new Map();
  handle('api:socket-open', (a, e) => {
    const sid = id('s'); const url = core.resolve(String(a.url || ''), scopeFor(null, load().activeEnvironment));
    const hdr = {}; for (const h of a.headers || []) if (h && h.key && !h.disabled) hdr[h.key] = String(h.value || '');
    const onEvent = (ev) => { try { e.sender.send('api:socket-event', Object.assign({ sid }, ev)); } catch { /* closed */ } if (ev.type === 'close' || (ev.type === 'error' && a.kind === 'sse')) sockets.delete(sid); };
    const scope = scopeFor(null, load().activeEnvironment);
    const s = a.kind === 'sse' ? engine.openSse(url, { headers: hdr, onEvent, verifyTls: load().settings.verifyTls })
      : a.kind === 'mqtt' ? mqtt.openMqtt({ url, clientId: a.clientId ? core.resolve(String(a.clientId), scope) : undefined, username: a.username ? core.resolve(String(a.username), scope) : undefined, password: a.password ? core.resolve(String(a.password), scope) : undefined, keepalive: Math.max(5, Math.min(3600, Number(a.keepalive) || 60)), verifyTls: load().settings.verifyTls, onEvent })
      : engine.openSocket(url, { headers: hdr, protocols: a.protocols, onEvent });
    sockets.set(sid, s); return { sid };
  });
  handle('api:socket-send', (a) => { const s = sockets.get(a && a.sid); if (!s || !s.send) throw new Error('That connection is closed.'); if (typeof a.data !== 'string' || a.data.length > 1024 * 1024) throw new Error('A message is text of 1 MB at most.'); if (a.topic && s.publish) s.publish(String(a.topic), a.data, { qos: Number(a.qos) === 1 ? 1 : 0, retain: !!a.retain }); else s.send(a.data); return {}; });
  handle('api:socket-subscribe', (a) => { const s = sockets.get(a && a.sid); if (!s || !s.subscribe) throw new Error('That is not an open MQTT connection.'); if (a.unsubscribe) s.unsubscribe(String(a.topic || '')); else s.subscribe(String(a.topic || ''), Number(a.qos) === 1 ? 1 : 0); return {}; });
  handle('api:socket-close', (sid) => { const s = sockets.get(sid); if (s) { s.close(); sockets.delete(sid); } return {}; });

  // gRPC: .proto files the person imported, kept in the workspace, and calls over HTTP/2.
  const describe = (text) => { const p = grpc.parseProto(text); return { proto: p, services: p.services.map((sv) => ({ name: sv.name, methods: sv.methods.map((m) => ({ name: m.name, path: m.path, input: m.in.name, output: m.out.name, clientStreaming: m.clientStreaming, serverStreaming: m.serverStreaming, missing: [m.in, m.out].filter((t) => t.kind === 'missing').map((t) => t.why), sample: m.in.kind === 'message' ? grpc.sample(p, m.in.name) : null })) })), imports: p.imports }; };
  handle('api:protos', () => ({ protos: (load().protos || []).map((x) => { try { return Object.assign({ id: x.id, name: x.name }, describe(x.text), { proto: undefined }); } catch (e) { return { id: x.id, name: x.name, error: e.message, services: [] }; } }) }));
  handle('api:proto-add', (a) => {
    if (!a || typeof a.text !== 'string' || a.text.length > 2e6) throw new Error('Paste or open a .proto file (2 MB at most).');
    const d = describe(a.text); if (!d.services.length) throw new Error('This .proto file declares no service to call.');
    const w = load(); w.protos = w.protos || []; const p = { id: id('p'), name: String(a.name || d.services[0].name).slice(0, MAX.name), text: a.text }; w.protos.push(p); save();
    return { id: p.id, services: d.services.length, imports: d.imports };
  });
  handle('api:proto-remove', (pid) => { const w = load(); w.protos = (w.protos || []).filter((x) => x.id !== pid); save(); return {}; });
  const grpcCalls = new Map();
  handle('api:grpc-call', async (a, e) => {
    a = a || {}; const p = (load().protos || []).find((x) => x.id === a.protoId); if (!p) throw new Error('Import the service\'s .proto file first.');
    const scope = scopeFor(null, a.environmentId === undefined ? load().activeEnvironment : a.environmentId);
    let messages; try { messages = JSON.parse(core.resolve(String(a.messagesJson || '{}'), scope)); } catch (err) { throw new Error('The message is not valid JSON: ' + err.message); }
    const key = String(a.callKey || 'grpc'); const ac = new AbortController(); grpcCalls.set(key, ac);
    try {
      const r = await grpc.call({ address: core.resolve(String(a.address || ''), scope), proto: grpc.parseProto(p.text), method: String(a.method || ''), messages: Array.isArray(messages) ? messages : [messages], metadata: (a.metadata || []).map((m) => ({ key: m.key, value: core.resolve(String(m.value || ''), scope), disabled: m.disabled })), deadlineMs: Math.max(100, Math.min(300000, Number(a.deadlineMs) || 30000)), verifyTls: load().settings.verifyTls !== false, signal: ac.signal, onEvent: (ev) => { try { e.sender.send('api:grpc-event', Object.assign({ callKey: key }, ev)); } catch { /* closed */ } } });
      return { result: r };
    } finally { grpcCalls.delete(key); }
  });
  handle('api:grpc-cancel', (key) => { const ac = grpcCalls.get(String(key || 'grpc')); if (ac) ac.abort(); return {}; });

  // Disposable container and SSH host runs. Saved hosts keep only user@host, port and an identity
  // file path (never a key or a passphrase). Logs go to <userData>/api-runs/<id>.log.
  const remoteRuns = new Map();
  const sharedDir = __dirname;
  const cliFile = () => { const c = [path.join(__dirname, '..', '..', '..', 'src', 'api-cli', 'run.mjs'), path.join(process.resourcesPath || '', 'app.asar.unpacked', 'src', 'api-cli', 'run.mjs'), path.join(process.resourcesPath || '', 'api-cli', 'run.mjs')].find((f) => { try { return fs.existsSync(f); } catch { return false; } }); if (!c) throw new Error('The command-line runner is missing from this build, so remote runs are unavailable.'); return c; };
  const logFor = (rid) => path.join(dir(), 'api-runs', rid + '.log');
  handle('api:hosts-save', (list) => { if (!Array.isArray(list)) throw new Error('Hosts must be a list.'); const clean = list.slice(0, 50).map((h) => { remote.checkTarget(Object.assign({ kind: 'ssh' }, h)); return { name: String(h.name || h.host).slice(0, 80), host: h.host, port: h.port ? Number(h.port) : null, identity: h.identity || null, network: h.network || 'bridge' }; }); load().settings.sshHosts = clean; save(); return { hosts: clean }; });
  handle('api:pick-identity', async (a, e) => { if (!dialog) throw new Error('No file dialog is available here.'); const r = await dialog.showOpenDialog(undefined, { properties: ['openFile', 'showHiddenFiles'] }); return r.canceled ? { cancelled: true } : { path: r.filePaths[0] }; });
  handle('api:remote-run', async (a, e) => {
    a = a || {};
    const c = findColl(a.collectionId); const w = load();
    const target = remote.checkTarget(a.target);
    const scriptsOk = w.settings.runScripts !== false && (c.id === EXAMPLE_ID || (w.settings.trustedScripts || []).includes(c.id));
    const coll = scriptsOk ? c : stripScripts(c);
    let sub = coll;
    if (a.folderId) { const f = [...core.walk(coll.item, [coll])].find((x) => x.parents.some((p) => p.id === a.folderId)); if (!f) throw new Error('That folder has no requests.'); }
    const envObj = findEnv(a.environmentId === undefined ? w.activeEnvironment : a.environmentId);
    const env = fullEnv(envObj);
    const secrets = env.values.filter((v) => v.type === 'secret').map((v) => v.value);
    const rid = id('x'); const ac = new AbortController(); remoteRuns.set(rid, ac);
    const ping = (ev) => { try { e.sender.send('api:remote-event', Object.assign({ runId: rid }, ev)); } catch { /* window closed */ } };
    const runArgs = [];
    if (a.iterations) runArgs.push('-n', String(Math.max(1, Math.min(10000, Number(a.iterations) || 1))));
    if (a.delayMs) runArgs.push('--delay-request', String(Math.max(0, Math.min(600000, Number(a.delayMs) || 0))));
    if (a.bail) runArgs.push('--bail');
    if (a.folderId) { const f = [...core.walk(coll.item, [coll])].flatMap((x) => x.parents).find((p) => p.id === a.folderId); runArgs.push('--folder', f.name); }
    if (w.settings.verifyTls === false) runArgs.push('-k');
    ping({ type: 'start', logFile: logFor(rid), scriptsSkipped: !scriptsOk });
    try {
      const r = await remote.remoteRun({ target, sharedDir, cliFile: cliFile(), logFile: logFor(rid), onLine: (line) => ping({ type: 'line', line }), signal: ac.signal, collection: core.toPostman(sub), environment: env, globals: w.globals, data: a.dataText || null, dataName: a.dataName, runArgs, secrets, dispose: a.keepImage ? 'keep' : 'after' });
      ping({ type: 'done', ok: !!(r.summary && r.summary.ok), exitCode: r.exitCode });
      return { runId: rid, result: r };
    } finally { remoteRuns.delete(rid); }
  });
  handle('api:remote-build', async (a, e) => {
    const rid = id('b'); const ac = new AbortController(); remoteRuns.set(rid, ac);
    try { return Object.assign({ runId: rid }, await remote.buildOnly({ target: remote.checkTarget(a && a.target), sharedDir, cliFile: cliFile(), logFile: logFor(rid), signal: ac.signal, onLine: (line) => { try { e.sender.send('api:remote-event', { runId: rid, type: 'line', line }); } catch { /* closed */ } } })); }
    finally { remoteRuns.delete(rid); }
  });
  handle('api:remote-dispose-all', async (a, e) => { const rid = id('d'); return Object.assign({ runId: rid }, await remote.disposeAll({ target: remote.checkTarget(a && a.target), logFile: logFor(rid), onLine: (line) => { try { e.sender.send('api:remote-event', { runId: rid, type: 'line', line }); } catch { /* closed */ } } })); });
  handle('api:remote-cancel', (rid) => { const ac = rid ? remoteRuns.get(rid) : null; if (ac) ac.abort(); else for (const x of remoteRuns.values()) x.abort(); return {}; });
  handle('api:remote-logs', () => { const d = path.join(dir(), 'api-runs'); let files = []; try { files = fs.readdirSync(d).filter((f) => /\.log$/.test(f)).map((f) => { const st = fs.statSync(path.join(d, f)); return { id: f.slice(0, -4), size: st.size, at: st.mtime.toISOString() }; }).sort((x, y) => (x.at < y.at ? 1 : -1)).slice(0, 100); } catch { /* none yet */ } return { logs: files }; });
  handle('api:remote-log', (rid) => { if (!/^[a-z][0-9a-f]{12}$/.test(String(rid))) throw new Error('That is not a run log.'); const f = logFor(rid); if (!fs.existsSync(f)) throw new Error('That log no longer exists.'); return { text: fs.readFileSync(f, 'utf8').slice(-2e6), name: rid + '.log' }; });
  handle('api:remote-open-log', (rid) => { if (!/^[a-z][0-9a-f]{12}$/.test(String(rid))) throw new Error('That is not a run log.'); if (!shell) throw new Error('Opening files is not available here.'); shell.showItemInFolder(logFor(rid)); return {}; });

  if (app && app.on) app.on('before-quit', () => { if (sandbox) sandbox.stop(); for (const m of mocks.values()) m.stop(); for (const s of sockets.values()) try { s.close(); } catch { /* gone */ } });
  return { _ws: () => load(), _reset: () => { ws = null; }, stop: () => { if (sandbox) sandbox.stop(); sandbox = null; for (const m of mocks.values()) m.stop(); mocks.clear(); } };
}

module.exports = { register };
