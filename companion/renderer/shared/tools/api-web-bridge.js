'use strict';
// The API running machine in a web browser (the documentation site): the same window.mvlApi the
// desktop apps' main process provides, built on fetch, localStorage and a sandboxed frame for
// scripts. It is installed only where no desktop bridge exists. What a web page cannot do (cookies
// and forbidden headers, cross-origin answers a server does not allow, gRPC, MQTT, mock servers,
// containers and SSH, the operating-system credential store) is reported as unavailable with why.
(function () {
  if (window.mvlApi || !window.MVLApiCore || !window.MVLApiRun || !window.MVLApiPm) return;
  const core = window.MVLApiCore;
  const here = (document.currentScript && document.currentScript.src) || location.href;
  const asset = (rel) => new URL(rel, here).href;
  const KEY = 'mvl.api.web.v1';
  const MAX = 4 * 1024 * 1024;
  const id = (p) => p + Math.random().toString(36).slice(2, 10);
  const WEB_LIMITS = {
    grpc: 'gRPC needs HTTP/2 trailers that a web page cannot read; use the desktop app.',
    mqtt: 'MQTT needs a TCP connection that a web page cannot open; use the desktop app.',
    socketio: 'Socket.IO is not built; plain WebSocket works.',
    remote: 'Containers and SSH hosts need the desktop app.',
    mock: 'A mock server needs to listen on a port, which a web page cannot do; use the desktop app.',
    cors: 'The browser only shows an answer from another site when that site allows it (CORS), never sends cookies or forbidden headers such as User-Agent, and does not show connection timings.'
  };
  const blank = () => ({ collections: [], environments: [], globals: [], history: [], activeEnvironment: null, settings: { verifyTls: true, followRedirects: true, timeoutMs: 30000, runScripts: true, trustedScripts: [], sshHosts: [] }, cookies: [] });
  let ws; try { ws = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { ws = blank(); }
  const save = () => { try { const t = JSON.stringify(ws); if (t.length > MAX) throw new Error('size'); localStorage.setItem(KEY, t); return true; } catch { return false; } };
  let example = null;
  const exampleReady = fetch(asset('../../collections/material-vm-labs.postman_collection.json')).then((r) => (r.ok ? r.text() : null)).then((t) => { if (t) { example = core.normalizeCollection(t).collection; example.id = 'example-material-vm-labs'; example.readOnly = true; } }).catch(() => {});
  const findColl = (cid) => { if (example && cid === example.id) return example; const c = ws.collections.find((x) => x.id === cid); if (!c) throw new Error('That collection no longer exists.'); return c; };
  const findEnv = (eid) => (eid ? ws.environments.find((x) => x.id === eid) || null : null);
  const ok = (v) => Promise.resolve(Object.assign({ ok: true }, v));
  const wrap = (fn) => async (a) => { try { return Object.assign({ ok: true }, await fn(a)); } catch (e) { return { ok: false, error: e.message }; } };
  const scopeFor = (c, eid) => { const e = findEnv(eid); return core.makeScope({ environment: e ? e.values.filter((v) => v.enabled !== false) : [], collection: c ? c.variable : [], globals: ws.globals }); };

  // ---------- sending with fetch ----------
  const FORBIDDEN = /^(accept-charset|accept-encoding|access-control-request-(headers|method)|connection|content-length|cookie2?|date|dnt|expect|host|keep-alive|origin|referer|te|trailer|transfer-encoding|upgrade|via|user-agent|proxy-.*|sec-.*)$/i;
  async function webSend(built, opts = {}) {
    const headers = new Headers(); const dropped = [];
    for (const h of built.headers) { if (FORBIDDEN.test(h.key)) { if (!h.auto) dropped.push(h.key); continue; } try { headers.append(h.key, h.value); } catch { dropped.push(h.key); } }
    let body;
    if (built.body && built.body.kind === 'text') body = built.body.text;
    else if (built.body && built.body.kind === 'multipart') { const fd = new FormData(); for (const p of built.body.parts) if (!p.file) fd.append(p.name, p.value); body = fd; headers.delete('Content-Type'); }
    const ac = new AbortController(); const timer = setTimeout(() => ac.abort(), opts.timeoutMs || 30000);
    if (opts.signal) opts.signal.addEventListener('abort', () => ac.abort(), { once: true });
    const t0 = performance.now();
    let r;
    try { r = await fetch(built.url, { method: built.method, headers, body: ['GET', 'HEAD'].includes(built.method) ? undefined : body, redirect: opts.followRedirects === false ? 'manual' : 'follow', credentials: 'omit', signal: ac.signal, cache: 'no-store' }); }
    catch (e) { clearTimeout(timer); throw new Error(ac.signal.aborted ? (opts.signal && opts.signal.aborted ? 'Cancelled.' : 'No answer in time.') : 'The browser could not send this request or read its answer. The server may not allow pages from other sites (CORS), may be unreachable, or the address may be http from an https page. The desktop app has none of these limits.'); }
    const buf = await r.arrayBuffer(); clearTimeout(timer);
    const total = performance.now() - t0; const ct = r.headers.get('content-type') || '';
    const text = /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|[\w.+-]*\+(json|xml)))/i.test(ct) || !ct ? new TextDecoder().decode(buf) : null;
    return {
      code: r.status, status: r.statusText, httpVersion: '', headers: [...r.headers.entries()].map(([key, value]) => ({ key, value })), contentType: ct,
      body: text, bodyBase64: text == null ? btoa(String.fromCharCode(...new Uint8Array(buf).slice(0, 3e6))) : null, truncated: false,
      size: { body: buf.byteLength }, time: Math.round(total), timings: { total }, redirects: r.redirected ? [{ to: r.url }] : [], finalUrl: r.url, cookies: [],
      sent: { method: built.method, url: built.url, headers: [...headers.entries()].map(([key, value]) => ({ key, value })), bodySize: typeof body === 'string' ? new TextEncoder().encode(body).length : 0 },
      webNote: dropped.length ? `The browser does not let a page set ${dropped.join(', ')}; ${dropped.length === 1 ? 'it was' : 'they were'} left out.` : WEB_LIMITS.cors
    };
  }
  async function webToken(p) {
    const form = new URLSearchParams({ grant_type: p.grant_type || 'client_credentials' });
    if (p.scope) form.set('scope', p.scope); if (p.grant_type === 'password') { form.set('username', p.username || ''); form.set('password', p.password || ''); }
    const headers = [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }];
    if ((p.client_authentication || 'header') === 'header') headers.push({ key: 'Authorization', value: 'Basic ' + btoa(encodeURIComponent(p.clientId || '') + ':' + encodeURIComponent(p.clientSecret || '')) });
    else { form.set('client_id', p.clientId || ''); if (p.clientSecret) form.set('client_secret', p.clientSecret); }
    const r = await webSend({ method: 'POST', url: p.accessTokenUrl, headers, body: { kind: 'text', text: form.toString() } });
    let j = {}; try { j = JSON.parse(r.body || ''); } catch { /* not JSON */ }
    if (r.code >= 400 || !j.access_token) throw new Error(`The token endpoint answered ${r.code}${j.error ? ': ' + j.error : ''}.`);
    return { accessToken: j.access_token, refreshToken: j.refresh_token || null, expiresAt: j.expires_in ? Date.now() + j.expires_in * 1000 : null, tokenType: j.token_type || 'Bearer', scope: j.scope || '' };
  }

  // ---------- scripts in a sandboxed frame ----------
  // The frame has its own opaque origin, no storage, and a content security policy that refuses every
  // network request; pm.sendRequest asks this page to send instead.
  let pmSource = null;
  const pmReady = fetch(asset('../../shared/tools/api-pm.js')).then((r) => r.text()).then((t) => { pmSource = t; }).catch(() => {});
  function makeSandbox(sendFor) {
    let frame = null, ready = null, seq = 0; const waits = new Map();
    const onMsg = async (e) => {
      if (!frame || e.source !== frame.contentWindow) return;
      const m = e.data || {};
      if (m.type === 'ready') ready.resolve();
      else if (m.type === 'done') { const w = waits.get(m.id); if (w) { waits.delete(m.id); w(m.result); } }
      else if (m.type === 'send') { try { const r = await sendFor(m.request); frame.contentWindow.postMessage({ type: 'sent', id: m.sid, response: { code: r.code, status: r.status, headers: r.headers, body: r.body || '', time: r.time } }, '*'); } catch (err) { frame.contentWindow.postMessage({ type: 'sent', id: m.sid, error: err.message }, '*'); } }
    };
    async function start() {
      if (frame) return ready.promise;
      await pmReady; if (!pmSource) throw new Error('The script runtime could not be loaded on this page.');
      ready = {}; ready.promise = new Promise((r) => { ready.resolve = r; });
      window.addEventListener('message', onMsg);
      frame = document.createElement('iframe'); frame.hidden = true; frame.setAttribute('sandbox', 'allow-scripts'); frame.title = 'Script sandbox';
      const boot = `const pending=new Map();let s=0;const rt=MVLApiPm.createRuntime({inspect:(v)=>{try{return JSON.stringify(v,null,1)}catch{return String(v)}},sendRequest:(request)=>{const sid=++s;const p=new Promise((res,rej)=>pending.set(sid,{res,rej}));parent.postMessage({type:'send',sid,request},'*');return p},exec:(code,sb)=>{const keys=Object.keys(sb).filter((k)=>/^[A-Za-z_$][\\w$]*$/.test(k));const fn=new Function(...keys,'"use strict";return (async()=>{\\n'+code+'\\n})()');return fn(...keys.map((k)=>sb[k]))},atob,btoa});addEventListener('message',async(e)=>{const m=e.data||{};if(m.type==='run'){const result=await rt.runScript(m.code,m.ctx).catch((err)=>({tests:[],logs:[],changes:[],flow:{},error:err.message}));parent.postMessage({type:'done',id:m.id,result},'*')}else if(m.type==='sent'){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.rej(new Error(m.error)):p.res(m.response)}}});parent.postMessage({type:'ready'},'*');`;
      frame.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'"><script>${pmSource.replace(/<\/script/gi, '<\\/script')}<\/script><script>${boot}<\/script>`;
      document.body.append(frame);
      await Promise.race([ready.promise, new Promise((_, rej) => setTimeout(() => rej(new Error('The script sandbox did not start.')), 10000))]);
    }
    return {
      async run(code, ctx) {
        if (!String(code || '').trim()) return null;
        await start(); const rid = ++seq;
        return Promise.race([new Promise((res) => { waits.set(rid, res); frame.contentWindow.postMessage({ type: 'run', id: rid, code, ctx: JSON.parse(JSON.stringify(ctx)) }, '*'); }), new Promise((_, rej) => setTimeout(() => rej(new Error('The script did not finish within 60 seconds.')), 60000))]);
      },
      stop() { window.removeEventListener('message', onMsg); if (frame) frame.remove(); frame = null; }
    };
  }
  const jar = () => ({ header: () => '', take: () => {}, forUrl: () => [], list: [] });
  const RUN = window.MVLApiRun.createRun({ core, send: webSend, fetchOAuth2Token: webToken, makeJar: jar, makeSandbox });

  // ---------- the bridge ----------
  const listeners = { run: new Set(), socket: new Set() };
  const on = (k) => (fn) => { listeners[k].add(fn); return () => listeners[k].delete(fn); };
  const emit = (k, v) => listeners[k].forEach((f) => { try { f(v); } catch { /* a listener problem */ } });
  const pushHistory = (item, req, res) => { ws.history.unshift({ id: id('h'), at: new Date().toISOString(), name: item.name || '', method: req.method, url: req.url, code: res.code, time: res.time, size: res.size.body, request: JSON.parse(JSON.stringify(item.request || {})) }); ws.history.length = Math.min(ws.history.length, 200); };
  const stripScripts = (c) => { const x = JSON.parse(JSON.stringify(c)); const s = (n) => { delete n.event; (n.item || []).forEach(s); }; s(x); return x; };
  const trusted = (c) => c && (c.readOnly || (ws.settings.trustedScripts || []).includes(c.id));
  const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text])); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); return { path: 'your downloads (' + name + ')' }; };
  const pickFile = (accept) => new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.onchange = async () => { const f = i.files[0]; if (!f) return res({ cancelled: true }); if (f.size > MAX) return res({ ok: false, error: 'The file is larger than 4 MB.' }); res({ name: f.name, text: await f.text() }); }; i.click(); });
  const sockets = new Map();
  const unavailable = (k) => wrap(() => { throw new Error(WEB_LIMITS[k]); });

  window.mvlApi = {
    web: true,
    state: wrap(async () => { await exampleReady; return { collections: (example ? [example] : []).concat(ws.collections), environments: ws.environments.map((e) => ({ id: e.id, name: e.name, values: e.values.map((v) => (v.type === 'secret' ? { key: v.key, type: 'secret', enabled: v.enabled !== false, value: '', set: !!v.value } : v)) })), globals: ws.globals, history: ws.history, activeEnvironment: ws.activeEnvironment, settings: ws.settings, vault: false, cookies: [], meta: { methods: core.METHODS, authTypes: core.AUTH_TYPES, authUnbuilt: Object.assign({}, core.AUTH_UNBUILT, { digest: 'Digest needs the server\'s challenge header, which a browser hides from pages; use the desktop app.' }), snippets: core.SNIPPET_LANGS, unavailable: { grpc: WEB_LIMITS.grpc, mqtt: WEB_LIMITS.mqtt, socketio: WEB_LIMITS.socketio }, baseImage: '', exampleId: 'example-material-vm-labs', web: true, webLimits: WEB_LIMITS } }; }),
    saveCollection: wrap((c) => { if (!c || !c.info || !Array.isArray(c.item)) throw new Error('That is not a collection.'); if (c.readOnly) throw new Error('The example collection is read-only. Make a copy to edit it.'); c.id = c.id || id('c'); const i = ws.collections.findIndex((x) => x.id === c.id); if (i >= 0) ws.collections[i] = JSON.parse(JSON.stringify(c)); else ws.collections.push(JSON.parse(JSON.stringify(c))); if (!save()) throw new Error('This browser\'s storage is full or turned off, so the collection was not kept.'); return { id: c.id }; }),
    deleteCollection: wrap((cid) => { if (example && cid === example.id) throw new Error('The example collection ships with the site and cannot be deleted.'); ws.collections = ws.collections.filter((x) => x.id !== cid); save(); return {}; }),
    copyExample: wrap(async () => { await exampleReady; if (!example) throw new Error('The example collection could not be loaded on this page.'); const c = JSON.parse(JSON.stringify(example)); delete c.readOnly; c.id = id('c'); c.info.name += ' (my copy)'; ws.collections.push(c); ws.settings.trustedScripts.push(c.id); save(); return { id: c.id }; }),
    exampleEnvironment: wrap(async () => { const t = await (await fetch(asset('../../collections/material-vm-labs.postman_environment.json'))).text(); const e = core.normalizeEnvironment(t); const env = { id: id('e'), name: e.name, values: e.values }; ws.environments.push(env); if (!ws.activeEnvironment) ws.activeEnvironment = env.id; save(); return { id: env.id }; }),
    saveEnvironment: wrap((e) => { const env = { id: e.id || id('e'), name: String(e.name || '').trim() || 'Environment', values: [] }; const old = findEnv(env.id); for (const v of e.values || []) { if (!v.key) continue; if (v.type === 'secret') { const prev = old && old.values.find((x) => x.key === v.key && x.type === 'secret'); env.values.push({ key: v.key, type: 'secret', enabled: v.enabled !== false, value: v.value || (prev ? prev.value : '') }); } else env.values.push({ key: v.key, value: String(v.value || ''), type: 'default', enabled: v.enabled !== false }); } const i = ws.environments.findIndex((x) => x.id === env.id); if (i >= 0) ws.environments[i] = env; else ws.environments.push(env); save(); return { id: env.id }; }),
    deleteEnvironment: wrap((eid) => { ws.environments = ws.environments.filter((x) => x.id !== eid); if (ws.activeEnvironment === eid) ws.activeEnvironment = null; save(); return {}; }),
    setActiveEnvironment: wrap((eid) => { ws.activeEnvironment = eid || null; save(); return {}; }),
    saveGlobals: wrap((g) => { ws.globals = g; save(); return {}; }), saveSettings: wrap((s) => { Object.assign(ws.settings, s); save(); return {}; }),
    trustScripts: wrap((cid) => { ws.settings.trustedScripts = [...new Set(ws.settings.trustedScripts.concat(cid))]; save(); return {}; }),
    clearHistory: wrap(() => { ws.history = []; save(); return {}; }), clearCookies: wrap(() => ({})),
    send: wrap(async (a) => {
      const coll = a.collectionId ? findColl(a.collectionId) : null;
      const found = a.item ? { item: a.item, parents: coll ? [coll] : [] } : core.findItem(coll, a.itemId);
      if (!found) throw new Error('That request no longer exists.');
      const { item, parents } = found; const envId = a.environmentId === undefined ? ws.activeEnvironment : a.environmentId; const env = findEnv(envId);
      const hasScripts = RUN.scriptOf(item.event, 'prerequest') || RUN.scriptOf(item.event, 'test') || parents.some((p) => RUN.scriptOf(p.event, 'prerequest') || RUN.scriptOf(p.event, 'test'));
      if (coll && hasScripts && trusted(coll) && ws.settings.runScripts !== false) {
        let wrapped = Object.assign({}, item, { id: item.id || 'adhoc' }); for (const p of parents.slice(1).reverse()) wrapped = Object.assign({}, p, { item: [wrapped] });
        const sum = await RUN.runCollection({ collection: Object.assign({}, coll, { item: [wrapped] }), environment: env ? { name: env.name, values: env.values } : { values: [] }, globals: ws.globals, iterations: 1, sendOpts: ws.settings });
        const ex = sum.executions[0] || {};
        if (ex.error && !ex.response) throw new Error(ex.error);
        if (env) for (const [k, v] of Object.entries(sum.variables.environment)) { const x = env.values.find((y) => y.key === k); if (x) x.value = v; else env.values.push({ key: k, value: v, type: 'default', enabled: true }); }
        const res = Object.assign({}, ex.response, { tests: ex.tests, logs: ex.logs, scriptError: ex.error, request: ex.request, webNote: WEB_LIMITS.cors });
        pushHistory(item, ex.request || {}, Object.assign({ size: { body: res.size } }, res)); save(); return { response: res };
      }
      const built = core.buildRequest(item, parents, scopeFor(coll, envId));
      if (built.needs === 'digest-challenge') throw new Error('Digest needs the server\'s challenge header, which a browser hides from pages; use the desktop app.');
      if (built.needs === 'oauth2-token') throw new Error('Get the OAuth 2.0 token with "Get new access token" first.');
      const res = await webSend(built, ws.settings); res.missing = built.missing;
      if (hasScripts && !trusted(coll)) res.scriptsSkipped = 'This collection has scripts; trust them first to run them.';
      pushHistory(item, built, res); save(); return { response: res };
    }),
    cancel: () => ok({}),
    oauth2Token: wrap(async (a) => { const coll = findColl(a.collectionId); const f = core.findItem(coll, a.itemId); const auth = core.effectiveAuth(f.item, f.parents); if (/^authorization_code/.test(core.authParams(auth).grant_type || '')) throw new Error('The authorization-code grant needs the desktop app.'); const p = Object.fromEntries(Object.entries(core.authParams(auth)).map(([k, v]) => [k, core.resolve(v, scopeFor(coll, ws.activeEnvironment))])); const t = await webToken(p); return { token: { type: t.tokenType, preview: t.accessToken.slice(0, 6) + '…', expiresAt: t.expiresAt } }; }),
    oauth2Forget: () => ok({}),
    snippet: wrap((a) => { const coll = a.collectionId ? findColl(a.collectionId) : null; let list; if (a.item) list = [{ item: a.item, parents: coll ? [coll] : [] }]; else if (a.itemId) list = [core.findItem(coll, a.itemId)]; else if (a.folderId) list = [...core.walk(coll.item, [coll])].filter((x) => x.parents.some((p) => p.id === a.folderId)); else list = [...core.walk(coll.item, [coll])]; const env = findEnv(ws.activeEnvironment); const secretValues = env ? env.values.filter((v) => v.type === 'secret' && v.value).map((v) => [v.key, v.value]) : []; return { text: core.generateSnippets(list, a.lang || 'curl', scopeFor(coll, ws.activeEnvironment), { keepVariables: !!a.keepVariables, comments: a.comments !== false, secretValues }), requests: list.length }; }),
    import: wrap((a) => { const kind = core.sniff(a.text); let c; if (kind === 'environment') { const e = core.normalizeEnvironment(a.text); const env = { id: id('e'), name: e.name, values: e.values }; ws.environments.push(env); save(); return { kind, environmentId: env.id, name: env.name }; } if (kind === 'collection') c = core.normalizeCollection(a.text).collection; else if (kind === 'openapi') { c = core.fromOpenApi(a.text); delete c._notRead; c = core.normalizeCollection(c).collection; } else if (kind === 'har') c = core.normalizeCollection(core.fromHar(a.text)).collection; else if (kind === 'insomnia') c = core.normalizeCollection(core.fromInsomnia(a.text)).collection; else if (kind === 'curl') { const it = core.fromCurl(a.text); if (a.intoCollectionId) { const t = findColl(a.intoCollectionId); if (t.readOnly) throw new Error('The example collection is read-only.'); it.id = id('i'); t.item.push(it); save(); return { kind, collectionId: t.id }; } c = core.normalizeCollection({ info: { name: 'Imported cURL' }, item: [it] }).collection; } else throw new Error('This is not a Postman collection or environment, an OpenAPI or Swagger document, a HAR file, an Insomnia export or a cURL command.'); c.id = id('c'); ws.collections.push(c); if (!save()) throw new Error('This browser\'s storage is full or turned off.'); return { kind, collectionId: c.id, name: c.info.name, requests: [...core.walk(c.item)].length, notRead: [], hasScripts: [...core.walk(c.item, [c])].some(({ item }) => RUN.scriptOf(item.event, 'test') || RUN.scriptOf(item.event, 'prerequest')) }; }),
    export: wrap((a) => { const c = findColl(a.collectionId); if (a.format === 'postman') return { text: JSON.stringify(core.toPostman(c), null, 2), name: c.info.name + '.postman_collection.json' }; if (a.format === 'openapi') return { text: JSON.stringify(core.toOpenApi(c), null, 2), name: c.info.name + '.openapi.json' }; return { text: core.toMarkdownDocs(c), name: c.info.name + '.md' }; }),
    exportEnvironment: wrap((eid) => { const e = findEnv(eid); return { text: JSON.stringify(core.toEnvironmentExport(e), null, 2), name: e.name + '.postman_environment.json', secretsLeftOut: e.values.filter((v) => v.type === 'secret').length }; }),
    openFile: wrap((a) => pickFile(a && a.data ? '.csv,.json' : '.json,.txt,.har,.sh')),
    saveFile: wrap((a) => download(a.name || 'export.json', a.text)),
    run: wrap(async (a) => { const c = findColl(a.collectionId); const coll = trusted(c) && ws.settings.runScripts !== false ? c : stripScripts(c); const env = findEnv(a.environmentId === undefined ? ws.activeEnvironment : a.environmentId); const data = a.dataText ? core.parseDataFile(a.dataName || 'data.csv', a.dataText) : []; const sum = await RUN.runCollection({ collection: coll, environment: env ? { name: env.name, values: env.values } : { values: [] }, globals: ws.globals, data, iterations: Math.max(1, Math.min(1000, Number(a.iterations) || data.length || 1)), delayMs: Number(a.delayMs) || 0, folder: a.folder || null, bail: !!a.bail, sendOpts: ws.settings, onEvent: (e) => emit('run', Object.assign({ runId: 'web' }, e)) }); sum.scriptsSkipped = coll !== c; return { summary: sum, reports: { junit: RUN.junitReport(sum), html: RUN.htmlReport(sum), cli: RUN.cliReport(sum) } }; }),
    runCancel: () => ok({}), onRunEvent: on('run'),
    mockStart: unavailable('mock'), mockStop: () => ok({}), mocks: () => ok({ mocks: [] }), onMockHit: () => () => {},
    socketOpen: wrap((a) => { const sid = id('s'); const url = core.resolve(String(a.url || ''), scopeFor(null, ws.activeEnvironment)); const t0 = Date.now(); const ev = (e) => emit('socket', Object.assign({ sid, at: Date.now() - t0 }, e));
      if (a.kind === 'mqtt') throw new Error(WEB_LIMITS.mqtt);
      if (a.kind === 'sse') { const es = new EventSource(url); es.onopen = () => ev({ type: 'open' }); es.onmessage = (m) => ev({ type: 'message', dir: 'in', event: 'message', data: m.data }); es.onerror = () => { ev({ type: 'error', message: 'The stream failed or closed (the browser hides why; custom headers cannot be sent).' }); es.close(); sockets.delete(sid); }; sockets.set(sid, { close: () => es.close() }); return { sid }; }
      const s = new WebSocket(url, a.protocols && a.protocols.length ? a.protocols : undefined); s.onopen = () => ev({ type: 'open', protocol: s.protocol }); s.onmessage = (m) => ev({ type: 'message', dir: 'in', data: typeof m.data === 'string' ? m.data : '[binary]' }); s.onerror = () => ev({ type: 'error', message: 'The connection failed (the browser hides why).' }); s.onclose = (c) => { ev({ type: 'close', code: c.code, reason: c.reason }); sockets.delete(sid); };
      sockets.set(sid, { send: (d) => { s.send(d); ev({ type: 'message', dir: 'out', data: d }); }, close: () => s.close() }); return { sid }; }),
    socketSend: wrap((a) => { const s = sockets.get(a.sid); if (!s || !s.send) throw new Error('That connection is closed.'); s.send(a.data); return {}; }),
    socketSubscribe: unavailable('mqtt'), socketClose: wrap((sid) => { const s = sockets.get(sid); if (s) s.close(); sockets.delete(sid); return {}; }), onSocketEvent: on('socket'),
    protos: () => ok({ protos: [] }), protoAdd: unavailable('grpc'), protoRemove: () => ok({}), grpcCall: unavailable('grpc'), grpcCancel: () => ok({}), onGrpcEvent: () => () => {},
    hostsSave: unavailable('remote'), pickIdentity: unavailable('remote'), remoteRun: unavailable('remote'), remoteBuild: unavailable('remote'), remoteDisposeAll: unavailable('remote'), remoteCancel: () => ok({}), remoteLogs: () => ok({ logs: [] }), remoteLog: unavailable('remote'), remoteOpenLog: unavailable('remote'), onRemoteEvent: () => () => {}
  };
})();
