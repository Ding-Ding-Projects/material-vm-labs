'use strict';
// API running machine (feature api-running-machine): the screen. Everything that needs the network,
// files or a process goes through window.mvlApi (companion/src/shared/api-ipc.js); this page only
// edits collections and shows results. Built from the ApiRunner board on the design canvas.
(function () {
  if (!window.MVLTools) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (t) => { if (window.MVL && window.MVL.toast) window.MVL.toast(t); };
  const fmtSize = (n) => (n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  const uid = () => 'i' + Math.random().toString(36).slice(2, 10);
  const OPT_KEY = 'mvl.api.view.v1';
  const AUTH_LABEL = { inherit: 'Inherit from parent', noauth: 'No authorization', apikey: 'API key', bearer: 'Bearer token', basic: 'Basic', digest: 'Digest', oauth1: 'OAuth 1.0', oauth2: 'OAuth 2.0', hawk: 'Hawk', awsv4: 'AWS Signature v4', ntlm: 'NTLM', edgegrid: 'Akamai EdgeGrid', jwt: 'JWT Bearer', asap: 'Atlassian ASAP' };
  const AUTH_FIELDS = {
    apikey: [['key', 'Key name'], ['value', 'Value'], ['in', 'Add to', ['header', 'query']]],
    bearer: [['token', 'Token']], basic: [['username', 'User name'], ['password', 'Password']], digest: [['username', 'User name'], ['password', 'Password']],
    oauth1: [['consumerKey', 'Consumer key'], ['consumerSecret', 'Consumer secret'], ['token', 'Access token'], ['tokenSecret', 'Token secret'], ['signatureMethod', 'Signature method', ['HMAC-SHA1', 'HMAC-SHA256', 'PLAINTEXT']]],
    oauth2: [['grant_type', 'Grant type', ['client_credentials', 'password', 'authorization_code', 'authorization_code_with_pkce']], ['accessTokenUrl', 'Access token URL'], ['authUrl', 'Authorization URL'], ['clientId', 'Client ID'], ['clientSecret', 'Client secret'], ['scope', 'Scope'], ['username', 'User name (password grant)'], ['password', 'Password (password grant)'], ['client_authentication', 'Send client credentials', ['header', 'body']]],
    hawk: [['authId', 'Hawk ID'], ['authKey', 'Hawk key'], ['algorithm', 'Algorithm', ['sha256', 'sha1']]],
    awsv4: [['accessKey', 'Access key'], ['secretKey', 'Secret key'], ['region', 'Region'], ['service', 'Service name'], ['sessionToken', 'Session token']],
    edgegrid: [['clientToken', 'Client token'], ['clientSecret', 'Client secret'], ['accessToken', 'Access token']],
    jwt: [['algorithm', 'Algorithm', ['HS256', 'HS384', 'HS512']], ['secret', 'Secret'], ['payload', 'Payload (JSON)'], ['header', 'Extra header (JSON)'], ['headerPrefix', 'Header prefix']]
  };
  const SECRETISH = /secret|password|token|key$/i;

  function mount(root) {
    const api = window.mvlApi;
    root.classList.add('ar-root');
    if (!api) { root.innerHTML = '<p class="ar-unavail">The API running machine needs the desktop app: this page has no way to send requests by itself.</p>'; return () => {}; }
    let view = {}; try { view = JSON.parse(localStorage.getItem(OPT_KEY) || '{}'); } catch { /* per-window */ }
    const saveView = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(view)); } catch { /* per-window */ } };
    const S = { st: null, coll: null, item: null, dirty: new Set(), tab: view.tab || 'params', resTab: 'body', response: null, sending: false, runLines: [], runSummary: null, running: false, target: view.target || 'here', remoteLines: [], remoteResult: null, remoteBusy: false, sid: null, sockLines: [], snip: null };
    const offs = [];

    root.innerHTML = `
<p class="small" data-x="lead">Build, send, script and run API requests. Postman collections and environments open unchanged; secret values stay sealed on this computer.</p>
<div class="ar-cols">
  <aside class="ar-side" aria-label="Collections">
    <section class="ar-card"><p class="ar-h"><span>Collections</span><button type="button" class="iconbtn" data-a="import" aria-label="Import" title="Import a collection, environment, OpenAPI, HAR, Insomnia or cURL">⇪</button><button type="button" class="iconbtn" data-a="new-coll" aria-label="New collection" title="New collection">＋</button></p>
      <div class="ar-search"></div>
      <div class="ar-tree" role="tree" aria-label="Collections and requests"></div>
    </section>
    <section class="ar-card"><p class="ar-h"><span>Environment</span><button type="button" class="iconbtn" data-a="edit-env" aria-label="Edit environments" title="Edit environments">✎</button></p>
      <select class="ar-sel" data-a="env" aria-label="Active environment"></select>
      <p class="small" data-x="vault"></p>
    </section>
    <section class="ar-card"><p class="ar-h"><span>History</span><button type="button" class="iconbtn" data-a="clear-history" aria-label="Clear the history" title="Clear the history">⌫</button></p><div class="ar-list" data-x="history"></div></section>
  </aside>
  <section class="ar-main" aria-label="Request">
    <div class="ar-card" data-x="editor"></div>
    <div class="ar-card" data-x="response" aria-live="polite"></div>
  </section>
  <aside class="ar-run" aria-label="Collection runner">
    <section class="ar-card" data-x="runner"></section>
    <section class="ar-card" data-x="remote"></section>
    <section class="ar-card" data-x="mock"></section>
  </aside>
</div>
<section class="ar-card" data-x="snippets" hidden aria-label="Code snippet generator"></section>
<section class="ar-card" data-x="importer" hidden aria-label="Import"></section>
<section class="ar-card" data-x="envedit" hidden aria-label="Environments"></section>`;
    const $ = (sel) => root.querySelector(sel);
    const X = (k) => root.querySelector(`[data-x="${k}"]`);

    // ---------- search with the regex builder ----------
    const search = window.MVL && window.MVL.makeSearch ? window.MVL.makeSearch({ placeholder: 'Filter requests', label: 'Filter requests', snippetKey: 'api-requests', onChange: () => drawTree() }) : null;
    if (search) {
      const slot = $('.ar-search');
      if (window.MVLPanels && window.MVLPanels.hideableSearch) { const hs = window.MVLPanels.hideableSearch({ id: 'api-search', search }); slot.classList.add('hs-host'); slot.append(hs.el); hs.mount(slot); } else slot.append(search.el);
    }

    if (api.web) X('lead').textContent = 'Build, send, script and run API requests in this browser. Postman collections and environments open unchanged. Your collections stay in this browser\'s storage; secret values are kept there too, not in an operating-system credential store.';
    async function refresh(keep) {
      const r = await api.state();
      if (!r.ok) { X('editor').innerHTML = `<p class="ar-unavail">${esc(r.error)}</p>`; return; }
      S.st = r;
      if (keep && S.coll) { S.coll = r.collections.find((c) => c.id === S.coll.id) || null; if (S.coll && S.item) S.item = findItem(S.coll, S.item.id); }
      if (!S.coll && r.collections[0]) { S.coll = r.collections.find((c) => c.id === view.coll) || r.collections[0]; }
      drawAll();
    }
    function findItem(c, id) { let hit = null; (function walk(items) { for (const it of items || []) { if (hit) return; if (it.id === id) hit = it; if (it.item) walk(it.item); } })(c.item); return hit; }
    function parentsOf(c, id) { const out = []; (function walk(items, trail) { for (const it of items || []) { if (it.id === id) { out.push(...trail); return true; } if (it.item && walk(it.item, trail.concat(it))) return true; } return false; })(c.item, [c]); return out; }
    const urlRaw = (u) => (typeof u === 'string' ? u : u ? u.raw || '' : '');
    const markDirty = () => { if (S.coll) S.dirty.add(S.coll.id); drawTree(); const b = $('[data-a="save"]'); if (b) b.textContent = 'Save •'; };

    function drawAll() { drawTree(); drawEnv(); drawHistory(); drawEditor(); drawResponse(); drawRunner(); drawRemote(); drawMock(); }

    function drawTree() {
      const el = $('.ar-tree'); const st = S.st; if (!st) return;
      if (!st.collections.length) { el.innerHTML = '<p class="small">No collections yet. Import a Postman collection, an OpenAPI document, a HAR file or a cURL command, or start a new collection.</p>'; return; }
      const rows = [];
      const match = (it) => !search || !search.active() || !!search.test((it.request ? (it.request.method || 'GET') + ' ' + urlRaw(it.request.url) + ' ' : '') + it.name);
      const walk = (items, depth) => {
        for (const it of items || []) {
          if (it.item) { const before = rows.length; rows.push(null); walk(it.item, depth + 1); if (rows.length > before + 1 || !search || !search.active()) rows[before] = `<button type="button" class="ar-node" role="treeitem" data-folder="${esc(it.id)}" style="padding-left:${8 + depth * 14}px">📁 <span class="ar-name">${esc(it.name)}</span></button>`; else rows.length = before; }
          else if (match(it)) rows.push(`<button type="button" class="ar-node" role="treeitem" data-item="${esc(it.id)}" aria-current="${S.item && S.item.id === it.id}" style="padding-left:${8 + depth * 14}px"><span class="ar-m ${esc((it.request.method || 'GET').toUpperCase())}">${esc((it.request.method || 'GET').toUpperCase())}</span><span class="ar-name">${esc(it.name)}</span></button>`);
        }
      };
      for (const c of st.collections) {
        rows.push(`<button type="button" class="ar-node" role="treeitem" data-coll="${esc(c.id)}" aria-current="${S.coll && S.coll.id === c.id && !S.item}" style="font-weight:720">🗂 <span class="ar-name">${esc(c.info.name)}${c.readOnly ? ' (example)' : ''}${S.dirty.has(c.id) ? ' •' : ''}</span></button>`);
        if (S.coll && S.coll.id === c.id) walk(c.item, 1);
      }
      el.innerHTML = rows.filter(Boolean).join('');
    }
    function drawEnv() {
      const sel = $('[data-a="env"]'); const st = S.st;
      sel.innerHTML = `<option value="">No environment</option>` + st.environments.map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('');
      sel.value = st.activeEnvironment || '';
      X('vault').textContent = st.vault ? 'Secret values are sealed by the operating-system credential store.' : 'The operating-system credential store is not available, so secret values cannot be kept.';
    }
    function drawHistory() {
      const h = S.st.history.slice(0, 40);
      X('history').innerHTML = h.length ? h.map((x) => `<button type="button" class="ar-node" data-hist="${esc(x.id)}"><span class="ar-m ${esc(x.method)}">${esc(x.method)}</span><span class="ar-name">${esc(x.url)}</span><span class="small">${esc(x.code)}</span></button>`).join('') : '<p class="small">Requests you send appear here.</p>';
    }

    // ---------- request editor ----------
    const TABS = [['params', 'Params'], ['auth', 'Authorization'], ['headers', 'Headers'], ['body', 'Body'], ['scripts', 'Scripts'], ['socket', 'WebSocket, events and MQTT'], ['grpc', 'gRPC'], ['settings', 'Settings']];
    function drawEditor() {
      const el = X('editor');
      if (!S.coll) { el.innerHTML = '<p class="small">Choose or import a collection to start.</p>'; return; }
      if (!S.item) {
        el.innerHTML = `<p class="ar-h"><span>${esc(S.coll.info.name)}</span></p>
<div class="row" style="flex-wrap:wrap;gap:8px"><button type="button" class="btn" data-a="new-req">New request</button><button type="button" class="btn" data-a="new-folder">New folder</button><button type="button" class="btn" data-a="snip-coll">Generate code for the collection</button><button type="button" class="btn" data-a="export" data-f="postman">Export Postman v2.1</button><button type="button" class="btn" data-a="export" data-f="openapi">Export OpenAPI 3</button><button type="button" class="btn" data-a="export" data-f="markdown">Export documentation</button>${S.coll.readOnly ? '' : `<button type="button" class="btn" data-a="save">${S.dirty.has(S.coll.id) ? 'Save •' : 'Save'}</button><button type="button" class="btn danger" data-a="del-coll">Delete collection…</button>`}</div>
<label class="ar-field"><span>Name</span><input class="ar-in" data-f="coll-name" value="${esc(S.coll.info.name)}"></label>
${scriptsNote()}`;
        return;
      }
      const r = S.item.request; const m = (r.method || 'GET').toUpperCase();
      el.innerHTML = `<div class="ar-urlrow"><div class="ar-urlbox"><select data-f="method" aria-label="Method">${S.st.meta.methods.map((x) => `<option${x === m ? ' selected' : ''}>${x}</option>`).join('')}</select><input data-f="url" aria-label="Request URL" spellcheck="false" value="${esc(urlRaw(r.url))}" placeholder="{{baseUrl}}/path"></div>
<button type="button" class="btn primary" data-a="send">${S.sending ? 'Cancel' : 'Send'}</button>${S.coll.readOnly ? '<button type="button" class="btn" data-a="copy-example">Make a copy</button>' : `<button type="button" class="btn" data-a="save">${S.dirty.has(S.coll.id) ? 'Save •' : 'Save'}</button>`}<button type="button" class="iconbtn" data-a="snip" aria-label="Generate code" title="Generate code (Ctrl+Shift+C)">&lt;/&gt;</button></div>
<label class="ar-field"><span>Name</span><input class="ar-in" data-f="name" value="${esc(S.item.name)}"></label>
<div class="ar-tabs" role="tablist" aria-label="Request parts">${TABS.map(([k, t]) => `<button type="button" role="tab" class="ar-tab" data-tab="${k}" aria-selected="${S.tab === k}">${esc(t)}${count(k)}</button>`).join('')}</div>
<div data-x="tabbody" role="tabpanel"></div>
${scriptsNote()}`;
      drawTab();
    }
    function count(k) { const r = S.item.request; const n = k === 'headers' ? (r.header || []).filter((h) => !h.disabled).length : k === 'params' ? queryOf(urlRaw(r.url)).length : k === 'scripts' ? (S.item.event || []).filter((e) => [].concat(e.script && e.script.exec || []).join('').trim()).length : 0; return n ? `<span class="ar-n">${n}</span>` : ''; }
    function scriptsNote() {
      if (S.coll.readOnly) return `<p class="ar-unavail">This is the example collection: every HTTP API Material VM Labs serves or calls, shipped with the app and refreshed when it updates. It is read-only; you can change and send requests to try them, and Make a copy keeps your changes. ${S.st.environments.some((e) => /\(example\)/.test(e.name)) ? '' : '<button type="button" class="btn sm" data-a="example-env">Add the example environment</button>'} <button type="button" class="btn sm" data-a="copy-example">Make a copy</button></p>`;
      const trusted = (S.st.settings.trustedScripts || []).includes(S.coll.id); return trusted ? '' : `<p class="ar-unavail">Scripts in this collection do not run until you trust it, because an imported file can contain any code. Scripts run in a separate process that cannot read files or start programs. <button type="button" class="btn sm" data-a="trust">Trust this collection's scripts</button></p>`; }
    function queryOf(raw) { const i = raw.indexOf('?'); if (i < 0) return []; return raw.slice(i + 1).split('&').filter(Boolean).map((kv) => { const j = kv.indexOf('='); return { key: j < 0 ? kv : kv.slice(0, j), value: j < 0 ? '' : kv.slice(j + 1) }; }); }
    function kvTable(list, kind) {
      return `<div class="ar-kv" role="table" aria-label="${esc(kind)}"><span></span><span class="small">Key</span><span class="small">Value</span><span></span>${list.map((h, i) => `<input type="checkbox" aria-label="Use ${esc(h.key || 'row ' + (i + 1))}" data-kv="${kind}" data-i="${i}" data-p="on"${h.disabled ? '' : ' checked'}><input type="text" aria-label="Key" data-kv="${kind}" data-i="${i}" data-p="key" value="${esc(h.key)}"><input type="text" aria-label="Value" data-kv="${kind}" data-i="${i}" data-p="value" value="${esc(h.value)}"><button type="button" class="iconbtn" aria-label="Remove ${esc(h.key || 'row')}" data-kvdel="${kind}" data-i="${i}">✕</button>`).join('')}</div><button type="button" class="btn sm" data-kvadd="${kind}">Add a row</button>`;
    }
    function drawTab() {
      const el = X('tabbody'); const r = S.item.request;
      if (S.tab === 'params') el.innerHTML = `<p class="small">Query parameters stay in step with the URL. Path parts written :name take their value from Path variables.</p>${kvTable(queryOf(urlRaw(r.url)), 'query')}<p class="small">Path variables</p>${kvTable((r.url && r.url.variable) || [], 'pathvar')}`;
      else if (S.tab === 'headers') el.innerHTML = kvTable(r.header || [], 'header') + '<p class="small">User-Agent, Accept, Content-Type for the body and the authorization header are added when sending unless you set them here.</p>';
      else if (S.tab === 'auth') {
        const a = r.auth || { type: 'inherit' }; const unbuilt = S.st.meta.authUnbuilt[a.type];
        const p = {}; const list = a[a.type]; if (Array.isArray(list)) for (const x of list) p[x.key] = x.value;
        el.innerHTML = `<label class="ar-field"><span>Type</span><select class="ar-sel" data-f="authtype">${S.st.meta.authTypes.map((t) => `<option value="${t}"${t === a.type ? ' selected' : ''}>${esc(AUTH_LABEL[t] || t)}${S.st.meta.authUnbuilt[t] ? ' (not built yet)' : ''}</option>`).join('')}</select></label>
${unbuilt ? `<p class="ar-unavail">${esc(unbuilt)}</p>` : ''}
${a.type === 'inherit' ? '<p class="small">Uses the authorization of the nearest folder or of the collection.</p>' : ''}
<div class="ar-grid2">${(AUTH_FIELDS[a.type] || []).map(([k, t, opts]) => `<label class="ar-field"><span>${esc(t)}</span>${opts ? `<select class="ar-sel" data-auth="${k}">${opts.map((o) => `<option${o === (p[k] || opts[0]) ? ' selected' : ''}>${o}</option>`).join('')}</select>` : `<input class="ar-in" data-auth="${k}" type="${SECRETISH.test(k) ? 'password' : 'text'}" autocomplete="off" value="${esc(p[k] || '')}" placeholder="${SECRETISH.test(k) ? '{{secretVariable}}' : ''}">`}</label>`).join('')}</div>
${a.type !== 'inherit' && a.type !== 'noauth' ? '<p class="small">Use a {{variable}} from an environment marked secret for passwords and tokens, so the value is sealed and never saved in the collection.</p>' : ''}
${a.type === 'oauth2' ? '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="oauth2">Get new access token</button><button type="button" class="btn" data-a="oauth2-forget">Forget the token</button><span class="small" data-x="tok"></span></div>' : ''}`;
      } else if (S.tab === 'body') {
        const b = r.body || { mode: 'none' };
        const modes = [['none', 'None'], ['raw', 'Raw'], ['urlencoded', 'x-www-form-urlencoded'], ['formdata', 'Form data'], ['graphql', 'GraphQL']];
        el.innerHTML = `<div class="row" role="radiogroup" aria-label="Body type" style="gap:6px;flex-wrap:wrap">${modes.map(([k, t]) => `<button type="button" class="chipbtn" role="radio" aria-checked="${(b.mode || 'none') === k}" data-bodymode="${k}">${esc(t)}</button>`).join('')}</div>
${b.mode === 'raw' ? `<label class="ar-field"><span>Language</span><select class="ar-sel" data-f="rawlang">${['json', 'text', 'xml', 'html', 'javascript'].map((l) => `<option${((b.options && b.options.raw && b.options.raw.language) || 'text') === l ? ' selected' : ''}>${l}</option>`).join('')}</select></label><textarea class="ar-ta" data-f="raw" aria-label="Raw body" spellcheck="false">${esc(b.raw || '')}</textarea><button type="button" class="btn sm" data-a="beautify">Beautify JSON</button>` : ''}
${b.mode === 'urlencoded' ? kvTable(b.urlencoded || [], 'urlencoded') : ''}
${b.mode === 'formdata' ? kvTable((b.formdata || []).filter((x) => x.type !== 'file'), 'formdata') + '<p class="small">File parts in an imported collection are kept and sent from their saved path.</p>' : ''}
${b.mode === 'graphql' ? `<label class="ar-field"><span>Query</span><textarea class="ar-ta" data-f="gql" spellcheck="false">${esc((b.graphql && b.graphql.query) || '')}</textarea></label><label class="ar-field"><span>Variables (JSON)</span><textarea class="ar-ta" data-f="gqlvars" spellcheck="false" style="min-height:80px">${esc((b.graphql && b.graphql.variables) || '')}</textarea></label>` : ''}`;
      } else if (S.tab === 'scripts') {
        const get = (l) => [].concat(((S.item.event || []).find((e) => e.listen === l) || { script: { exec: [] } }).script.exec || []).join('\n');
        el.innerHTML = `<label class="ar-field"><span>Pre-request script</span><textarea class="ar-ta" data-script="prerequest" spellcheck="false" placeholder="pm.environment.set('stamp', Date.now());">${esc(get('prerequest'))}</textarea></label>
<label class="ar-field"><span>Tests (after the response)</span><textarea class="ar-ta" data-script="test" spellcheck="false" placeholder="pm.test('status is 200', () => pm.response.to.have.status(200));">${esc(get('test'))}</textarea></label>
<p class="small">The pm object works as in Postman: pm.environment, pm.collectionVariables, pm.globals, pm.variables, pm.iterationData, pm.request, pm.response, pm.test, pm.expect, pm.sendRequest and pm.execution. require() is not available.</p>`;
      } else if (S.tab === 'socket') {
        el.innerHTML = `<p class="small">Open a WebSocket (ws:// or wss://) or a server-sent events stream (http:// or https://) at the address above. Variables are filled in from the active environment.</p>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="ws-open">${S.sid ? 'Close' : 'Connect WebSocket'}</button><button type="button" class="btn" data-a="sse-open">${S.sid ? 'Close' : 'Listen to events'}</button></div>
<div class="row" style="gap:8px"><input class="ar-in" data-f="wsmsg" aria-label="Message to send" placeholder="Message"><button type="button" class="btn" data-a="ws-send"${S.sid ? '' : ' disabled'}>Send message</button></div>
<details${S.sockKind === 'mqtt' ? ' open' : ''}><summary>MQTT (mqtt:// or mqtts:// in the address above)</summary>
<div class="ar-grid2"><label class="ar-field"><span>Client ID</span><input class="ar-in" data-mq="clientId" placeholder="made up when empty"></label><label class="ar-field"><span>User name</span><input class="ar-in" data-mq="username"></label><label class="ar-field"><span>Password</span><input class="ar-in" type="password" autocomplete="off" data-mq="password" placeholder="{{brokerPassword}}"></label></div>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="mqtt-open">${S.sid && S.sockKind === 'mqtt' ? 'Disconnect' : 'Connect to the broker'}</button></div>
<div class="row" style="gap:8px;flex-wrap:wrap"><input class="ar-in" style="flex:1 1 180px" data-mq="topic" aria-label="Topic or topic filter" placeholder="lab/+/status"><select class="ar-sel" style="width:auto" data-mq="qos" aria-label="Quality of service"><option value="0">QoS 0</option><option value="1">QoS 1</option></select><label class="small"><input type="checkbox" data-mq="retain"> Retain</label><button type="button" class="btn sm" data-a="mqtt-sub"${S.sockKind === 'mqtt' && S.sid ? '' : ' disabled'}>Subscribe</button><button type="button" class="btn sm" data-a="mqtt-pub"${S.sockKind === 'mqtt' && S.sid ? '' : ' disabled'}>Publish the message</button></div>
<p class="small">QoS 2 and MQTT 5 properties are not built yet.</p></details>
<pre class="ar-pre ar-log" data-x="socklog">${esc(S.sockLines.join('\n') || 'No messages yet.')}</pre>
${Object.entries(S.st.meta.unavailable).map(([k, v]) => `<p class="ar-unavail"><strong>${esc(k === 'grpc' ? 'gRPC' : 'Socket.IO')}:</strong> ${esc(v)}</p>`).join('')}`;
      } else if (S.tab === 'grpc') {
        drawGrpc(el); return;
      } else if (S.tab === 'settings') {
        const s = S.st.settings;
        if (api.web) { el.innerHTML = `<p class="ar-unavail">In a browser, certificates are always checked, cookies are the browser's own, and timeouts and redirects follow the browser. ${esc(S.st.meta.webLimits.cors)}</p><label class="switch-row"><span>Run trusted scripts</span><input type="checkbox" role="switch" data-set="runScripts"${s.runScripts !== false ? ' checked' : ''}></label>`; return; }
        el.innerHTML = `<label class="switch-row"><span>Check TLS certificates</span><input type="checkbox" role="switch" data-set="verifyTls"${s.verifyTls !== false ? ' checked' : ''}></label>${s.verifyTls === false ? '<p class="ar-unavail">TLS checking is off: every send trusts any certificate.</p>' : ''}
<label class="ar-field"><span>HTTP version for every request</span><select class="ar-sel" data-set="httpVersion"><option value="1.1"${s.httpVersion !== '2' ? ' selected' : ''}>HTTP/1.1</option><option value="2"${s.httpVersion === '2' ? ' selected' : ''}>HTTP/2</option></select></label>
<label class="ar-field"><span>HTTP version for this request</span><select class="ar-sel" data-f="reqhttp"><option value="">Use the app setting</option><option value="1.1"${(S.item.protocolProfileBehavior || {}).httpVersion === '1.1' ? ' selected' : ''}>HTTP/1.1</option><option value="2"${(S.item.protocolProfileBehavior || {}).httpVersion === '2' ? ' selected' : ''}>HTTP/2</option></select></label>
<label class="switch-row"><span>Follow redirects</span><input type="checkbox" role="switch" data-set="followRedirects"${s.followRedirects !== false ? ' checked' : ''}></label>
<label class="switch-row"><span>Run trusted scripts</span><input type="checkbox" role="switch" data-set="runScripts"${s.runScripts !== false ? ' checked' : ''}></label>
<label class="ar-field"><span>Timeout (seconds)</span><input class="ar-in" type="number" min="1" max="300" data-set="timeoutMs" value="${Math.round((s.timeoutMs || 30000) / 1000)}"></label>
<p class="small">These settings apply to every request in this app. Cookies kept: ${S.st.cookies.length}. <button type="button" class="btn sm" data-a="clear-cookies">Clear cookies</button></p>`;
      }
    }

    // ---------- gRPC ----------
    async function drawGrpc(el) {
      const G = S.grpc = S.grpc || { protoId: null, method: '', msg: '', result: null, busy: false, stream: [] };
      const r = await api.protos(); const protos = r.ok ? r.protos : [];
      if (!G.protoId && protos[0]) G.protoId = protos[0].id;
      const p = protos.find((x) => x.id === G.protoId);
      const methods = p ? p.services.flatMap((sv) => sv.methods) : [];
      if (p && !methods.some((m) => m.path === G.method)) { G.method = methods[0] ? methods[0].path : ''; G.msg = ''; }
      const m = methods.find((x) => x.path === G.method);
      if (m && !G.msg) G.msg = JSON.stringify(m.clientStreaming ? [m.sample || {}] : m.sample || {}, null, 2);
      const res = G.result;
      el.innerHTML = `<p class="small">Calls a gRPC service over HTTP/2 from its .proto file. The address above is the server, http:// for plain text or https:// for TLS; Headers are sent as metadata. ${esc(S.st.meta.unavailable.grpc || '')}</p>
<div class="row" style="gap:8px;flex-wrap:wrap"><select class="ar-sel" style="flex:1 1 200px" data-g="proto" aria-label=".proto file">${protos.length ? protos.map((x) => `<option value="${esc(x.id)}"${x.id === G.protoId ? ' selected' : ''}>${esc(x.name)}${x.error ? ' (cannot be read)' : ''}</option>`).join('') : '<option value="">No .proto files yet</option>'}</select><button type="button" class="btn sm" data-a="proto-import">Import a .proto file</button>${p ? '<button type="button" class="btn sm danger" data-a="proto-remove">Remove…</button>' : ''}</div>
<div data-x="protoimp" hidden><textarea class="ar-ta" data-g="prototext" aria-label=".proto file text" spellcheck="false" placeholder='syntax = "proto3";'></textarea><div class="row" style="gap:8px"><button type="button" class="btn sm" data-a="proto-file">Open a file…</button><button type="button" class="btn sm primary" data-a="proto-save">Add</button></div></div>
${p && p.error ? `<p class="ar-unavail">${esc(p.error)}</p>` : ''}
${p && p.imports && p.imports.length ? `<p class="ar-unavail">Imports are not read: ${esc(p.imports.join(', '))}. Types from them cannot be used.</p>` : ''}
${methods.length ? `<label class="ar-field"><span>Method</span><select class="ar-sel" data-g="method">${methods.map((x) => `<option value="${esc(x.path)}"${x.path === G.method ? ' selected' : ''}>${esc(x.path)}${x.clientStreaming || x.serverStreaming ? ' (' + [x.clientStreaming ? 'client stream' : '', x.serverStreaming ? 'server stream' : ''].filter(Boolean).join(', ') + ')' : ''}</option>`).join('')}</select></label>` : ''}
${m && m.missing.length ? `<p class="ar-unavail">${esc(m.missing.join(' '))}</p>` : ''}
${m ? `<label class="ar-field"><span>${m.clientStreaming ? 'Messages (a JSON list, one per message)' : 'Message (JSON)'}</span><textarea class="ar-ta" data-g="msg" spellcheck="false">${esc(G.msg)}</textarea></label>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-a="grpc-call">${G.busy ? 'Cancel' : 'Invoke'}</button><button type="button" class="btn sm" data-a="grpc-sample">Reset to every field</button></div>` : ''}
${res ? (res.error ? `<p class="ar-unavail">${esc(res.error)}</p>` : `<div class="ar-chips"><span class="ar-chip ${res.status === 0 ? 'ok' : 'bad'}">${esc(res.status + ' ' + res.statusName)}</span><span class="ar-chip">${esc(res.time)} ms</span><span class="ar-chip">${res.responses.length} message${res.responses.length === 1 ? '' : 's'}</span></div>${res.message ? `<p class="ar-unavail">${esc(res.message)}</p>` : ''}<pre class="ar-pre">${esc(res.responses.map((x) => JSON.stringify(x, null, 2)).join('\n\n') || 'No messages.')}</pre><p class="small">Trailers</p><pre class="ar-pre">${esc(Object.entries(res.trailers).map(([k, v]) => k + ': ' + v).join('\n'))}</pre>`) : ''}`;
    }
    offs.push(api.onGrpcEvent ? api.onGrpcEvent((e) => { if (e.type === 'message' && e.dir === 'in' && S.grpc) S.grpc.stream.push(e.data); }) : () => {});

    // ---------- response ----------
    function drawResponse() {
      const el = X('response'); const r = S.response;
      if (S.sending) { el.innerHTML = '<p class="ar-h"><span>Response</span><span class="ar-chip">Sending…</span></p><p class="small">Waiting for the first byte. Cancel stops the request.</p>'; return; }
      if (!r) { el.innerHTML = '<p class="ar-h"><span>Response</span></p><p class="small">Send a request to see its status, headers, body, timing and test results.</p>'; return; }
      if (r.error) { el.innerHTML = `<p class="ar-h"><span>Response</span><span class="ar-chip bad">Not sent</span></p><p class="ar-unavail">${esc(r.error)}</p>`; return; }
      const t = r.timings || {}; const parts = [['DNS', t.dns, '#7c6cf2'], ['Connect', t.tcp, '#f2a65a'], ['TLS', t.tls, '#0f7f5a'], ['First byte', t.firstByte, 'var(--seed,#3b6fd8)'], ['Download', t.download, '#c2185b']].filter((p) => p[1] > 0);
      const tests = r.tests || []; const failed = tests.filter((x) => !x.passed && !x.skipped).length;
      let body = r.body; let pretty = body;
      if (body && /json/i.test(r.contentType || '')) { try { pretty = JSON.stringify(JSON.parse(body), null, 2); } catch { /* shown raw */ } }
      const RT = [['body', 'Body'], ['raw', 'Raw'], ['headers', 'Headers'], ['cookies', 'Cookies'], ['tests', `Tests${tests.length ? ' ' + (tests.length - failed) + '/' + tests.length : ''}`], ['console', 'Console'], ['sent', 'Sent']];
      el.innerHTML = `<div class="ar-chips"><span class="ar-h" style="flex:1"><span>Response</span></span><span class="ar-chip ${r.code < 400 ? 'ok' : 'bad'}">${esc(r.code + ' ' + (r.status || ''))}</span><span class="ar-chip">${esc(r.time)} ms</span><span class="ar-chip">${esc(fmtSize(r.size && r.size.body !== undefined ? r.size.body : r.size))}</span>${tests.length ? `<span class="ar-chip ${failed ? 'bad' : 'ok'}">${tests.length - failed} of ${tests.length} tests passed</span>` : ''}${r.redirects && r.redirects.length ? `<span class="ar-chip">${r.redirects.length} redirect${r.redirects.length > 1 ? 's' : ''}</span>` : ''}</div>
${parts.length ? `<div class="ar-timing" role="img" aria-label="${esc(parts.map((p) => p[0] + ' ' + p[1].toFixed(1) + ' ms').join(', '))}">${parts.map((p) => `<span title="${esc(p[0] + ' ' + p[1].toFixed(1) + ' ms')}" style="flex:${Math.max(p[1], 0.5)};background:${p[2]}"></span>`).join('')}</div>` : ''}
${r.missing && r.missing.length ? `<p class="ar-unavail">Not defined, sent as written: ${esc(r.missing.map((m) => '{{' + m + '}}').join(', '))}</p>` : ''}
${r.scriptsSkipped ? `<p class="ar-unavail">${esc(r.scriptsSkipped)}</p>` : ''}${r.webNote ? `<p class="small">${esc(r.webNote)}</p>` : ''}${r.scriptError ? `<p class="ar-unavail">${esc(r.scriptError)}</p>` : ''}
<div class="ar-tabs" role="tablist" aria-label="Response parts">${RT.map(([k, t]) => `<button type="button" class="ar-tab" role="tab" data-rtab="${k}" aria-selected="${S.resTab === k}">${esc(t)}</button>`).join('')}</div>
<div data-x="rbody"></div>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-a="copy-body">Copy the body</button><button type="button" class="btn sm" data-a="save-body">Save the body as a file</button><button type="button" class="btn sm" data-a="save-example">Save as an example</button></div>`;
      const rb = X('rbody');
      const pre = (s) => `<pre class="ar-pre">${esc(s)}</pre>`;
      if (S.resTab === 'body') rb.innerHTML = body != null ? pre(pretty) : `<p class="small">A ${esc(r.contentType || 'binary')} body of ${esc(fmtSize(r.size && r.size.body))}. Save it as a file to open it.</p>`;
      else if (S.resTab === 'raw') rb.innerHTML = body != null ? pre(body) : pre((r.bodyBase64 || '').slice(0, 20000));
      else if (S.resTab === 'headers') rb.innerHTML = pre((r.headers || []).map((h) => h.key + ': ' + h.value).join('\n'));
      else if (S.resTab === 'cookies') rb.innerHTML = (r.cookies || []).length ? pre(r.cookies.map((c) => c.name + '=' + c.value).join('\n')) : '<p class="small">No cookies for this address.</p>';
      else if (S.resTab === 'tests') rb.innerHTML = tests.length ? `<div class="ar-list">${tests.map((x) => `<div class="ar-li"><span>${x.skipped ? '–' : x.passed ? '✓' : '✗'}</span><span class="ar-name">${esc(x.name)}${x.passed ? '' : ' — ' + esc(x.error)}</span></div>`).join('')}</div>` : '<p class="small">No tests ran. Add tests in Scripts.</p>';
      else if (S.resTab === 'console') rb.innerHTML = (r.logs || []).length ? pre(r.logs.map((l) => l.level + ': ' + l.text).join('\n')) : '<p class="small">Nothing was logged.</p>';
      else if (S.resTab === 'sent') rb.innerHTML = r.sent ? pre(`${r.sent.method} ${r.sent.url}\n${r.sent.headers.map((h) => h.key + ': ' + (/^(authorization|cookie)$/i.test(h.key) ? '••••' : h.value)).join('\n')}\n\n${r.sent.bodySize} bytes of body${r.remote ? `\nConnected to ${r.remote.address} port ${r.remote.port}` : ''}${r.tls ? `\nTLS ${r.tls.protocol || ''}, certificate for ${r.tls.subject || '?'} by ${r.tls.issuer || '?'}, valid to ${r.tls.validTo || '?'}` : ''}`) : '<p class="small">The request was sent by the script runner.</p>';
    }

    // ---------- runner, remote, mock ----------
    function drawRunner() {
      const el = X('runner'); const s = S.runSummary;
      const done = S.runLines.length; const total = S.runTotal || 0;
      el.innerHTML = `<p class="ar-h"><span>Collection runner</span></p>
${S.coll ? `<p class="small">${esc(S.coll.info.name)}${S.runFolder ? ' · folder ' + esc(S.runFolder.name) : ''}</p>` : '<p class="small">Choose a collection first.</p>'}
<div class="ar-grid2"><label class="ar-field"><span>Iterations</span><input class="ar-in" type="number" min="1" max="10000" data-run="iterations" value="${view.iterations || 1}"></label><label class="ar-field"><span>Delay between requests (ms)</span><input class="ar-in" type="number" min="0" max="600000" data-run="delayMs" value="${view.delayMs || 0}"></label></div>
<label class="switch-row"><span>Stop at the first failure</span><input type="checkbox" role="switch" data-run="bail"${view.bail ? ' checked' : ''}></label>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="data-file">${S.data ? 'Data: ' + esc(S.data.name) : 'Choose a data file (CSV or JSON)'}</button>${S.data ? '<button type="button" class="btn sm" data-a="data-clear">Remove the data file</button>' : ''}</div>
<div class="ar-bar" role="progressbar" aria-label="Run progress" aria-valuemin="0" aria-valuemax="${total || 1}" aria-valuenow="${done}"><span style="width:${total ? Math.min(100, Math.round(done / total * 100)) : s ? 100 : 0}%"></span></div>
<div class="ar-list">${S.runLines.slice(-200).map((x) => `<div class="ar-li"><span>${x.skipped ? '–' : x.error || x.tests.some((t) => !t.passed && !t.skipped) ? '✗' : '✓'}</span><span class="ar-m ${esc(x.request ? x.request.method : '')}">${esc(x.request ? x.request.method : '')}</span><span class="ar-name">${esc(x.path)}${x.error ? ' — ' + esc(x.error) : ''}</span><span class="small">${x.response ? esc(x.response.code + ' · ' + x.response.time + ' ms') : ''}</span></div>`).join('')}</div>
${s ? `<p class="small">${s.requests.total} requests, ${s.tests.total} tests, ${s.tests.failed} failed, average ${s.timing.average} ms.${S.runScriptsSkipped ? ' Scripts were not run: trust this collection first.' : ''}</p>` : ''}
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-a="run"${S.coll ? '' : ' disabled'}>${S.running ? 'Stop the run' : 'Run here'}</button>${S.reports ? ['junit', 'html', 'json'].map((k) => `<button type="button" class="btn sm" data-a="report" data-k="${k}">Save ${k === 'junit' ? 'JUnit XML' : k.toUpperCase()}</button>`).join('') : ''}</div>
<p class="small">Command line: <code>mvl api run collection.json -e environment.json -d data.csv -r cli,junit</code></p>`;
    }
    function drawRemote() {
      const el = X('remote');
      if (api.web) { el.innerHTML = `<p class="ar-h"><span>Run somewhere else</span></p><p class="ar-unavail">${esc(S.st.meta.webLimits.remote)}</p>`; return; } const hosts = S.st.settings.sshHosts || [];
      const targets = [['here', 'This app', 'Runs here, now'], ['container', 'Disposable container', `Built on demand from ${S.st.meta.baseImage}, disposed after the run`]].concat(hosts.map((h, i) => ['ssh:' + i, 'SSH host · ' + h.host, 'Docker there, or Node.js 22 in a temporary folder']));
      const rr = S.remoteResult;
      el.innerHTML = `<p class="ar-h"><span>Run somewhere else</span></p>
<div role="radiogroup" aria-label="Where to run" style="display:flex;flex-direction:column;gap:6px">${targets.map(([k, n, d]) => `<button type="button" class="ar-target" role="radio" aria-checked="${S.target === k}" data-target="${esc(k)}"><span style="flex:1"><strong>${esc(n)}</strong><small>${esc(d)}</small></span></button>`).join('')}</div>
<details><summary>Add an SSH host</summary><div class="ar-grid2"><label class="ar-field"><span>user@host</span><input class="ar-in" data-h="host" placeholder="lab@build.example"></label><label class="ar-field"><span>Port</span><input class="ar-in" data-h="port" type="number" min="1" max="65535" placeholder="22"></label></div><div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-a="identity">${S.identity ? 'Key: ' + esc(S.identity.split(/[\\/]/).pop()) : 'Choose an identity file (optional)'}</button><button type="button" class="btn sm" data-a="add-host">Add the host</button></div><p class="small">The host must already be in your known_hosts file, and your key must open it without a prompt. Only the address, port and key path are saved.</p></details>
${S.target.startsWith('ssh:') ? '<button type="button" class="btn sm danger" data-a="del-host">Remove this host…</button>' : ''}
<label class="switch-row"><span>Keep the image for the next run</span><input type="checkbox" role="switch" data-a="keep-image"${view.keepImage ? ' checked' : ''}></label>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-a="remote-run"${S.target === 'here' || !S.coll ? ' disabled' : ''}>${S.remoteBusy ? 'Cancel' : 'Run there'}</button><button type="button" class="btn" data-a="remote-build"${S.target === 'here' || S.remoteBusy ? ' disabled' : ''}>Build image</button><button type="button" class="btn danger" data-a="remote-dispose"${S.target === 'here' || S.remoteBusy ? ' disabled' : ''}>Dispose of everything…</button></div>
${rr ? `<div class="ar-list">${rr.phases.map((p) => `<div class="ar-li"><span>${p.ok ? '✓' : '✗'}</span><span class="ar-name">${esc(p.name)}${p.error ? ' — ' + esc(p.error) : ''}</span><span class="small">${(p.ms / 1000).toFixed(1)} s</span></div>`).join('')}</div>${rr.disposed && rr.disposed.length ? `<p class="small">Removed: ${esc(rr.disposed.join('; '))}.</p>` : ''}${rr.kept && rr.kept.length ? `<p class="small">Kept: ${esc(rr.kept.join('; '))}.</p>` : ''}` : ''}
${S.logId || S.remoteLines.length ? `<p class="ar-h"><span>Log file${S.logId ? ' · ' + esc(S.logId) + '.log' : ''}</span>${S.logId ? '<button type="button" class="iconbtn" data-a="log-folder" aria-label="Show the log in its folder" title="Show in folder">📂</button><button type="button" class="iconbtn" data-a="log-save" aria-label="Save the log" title="Save the log">💾</button>' : ''}</p><pre class="ar-pre ar-log" data-x="rlog">${esc(S.remoteLines.slice(-400).join('\n'))}</pre>` : ''}
<details data-x="pastlogs"><summary>Earlier logs</summary><div class="ar-list" data-x="loglist"><p class="small">Open this to list them.</p></div></details>`;
      const pre = X('rlog'); if (pre) pre.scrollTop = pre.scrollHeight;
    }
    function drawMock() {
      const el = X('mock');
      if (api.web) { el.innerHTML = `<p class="ar-h"><span>Mock server</span></p><p class="ar-unavail">${esc(S.st.meta.webLimits.mock)}</p>`; return; } const m = S.mock;
      el.innerHTML = `<p class="ar-h"><span>Mock server</span></p><p class="small">Answers from this collection's saved examples on 127.0.0.1 only. Save an example from a response first.</p>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="mock"${S.coll ? '' : ' disabled'}>${m ? 'Stop the mock' : 'Start a mock'}</button>${m ? `<code>${esc(m.url)}</code><button type="button" class="btn sm" data-a="mock-copy">Copy the address</button>` : ''}</div>
${(S.mockHits || []).length ? `<div class="ar-list">${S.mockHits.slice(-50).reverse().map((h) => `<div class="ar-li"><span class="ar-m ${esc(h.method)}">${esc(h.method)}</span><span class="ar-name">${esc(h.path)} → ${esc(h.matched || 'no example')}</span><span class="small">${esc(h.code)}</span></div>`).join('')}</div>` : ''}`;
    }

    // ---------- snippet generator ----------
    async function openSnippets(scope) {
      S.snip = Object.assign({ lang: view.snipLang || 'curl', keepVariables: view.snipKeep !== false, comments: view.snipComments !== false }, scope);
      X('snippets').hidden = false; await drawSnippets(); X('snippets').scrollIntoView({ block: 'nearest' }); const f = X('snippets').querySelector('[data-lang][aria-checked="true"]'); if (f) f.focus();
    }
    async function drawSnippets() {
      const s = S.snip; const el = X('snippets');
      const arg = { lang: s.lang, keepVariables: s.keepVariables, comments: s.comments, collectionId: S.coll.id };
      if (s.itemId) arg.itemId = s.itemId; else if (s.folderId) arg.folderId = s.folderId;
      const r = await api.snippet(arg);
      s.text = r.ok ? r.text : '';
      const scopeName = s.itemId ? 'this request' : s.folderId ? 'folder "' + (findItem(S.coll, s.folderId) || {}).name + '"' : 'the whole collection';
      el.innerHTML = `<p class="ar-h"><span>Code snippet generator · ${esc(scopeName)}${r.ok && r.requests > 1 ? ' · ' + r.requests + ' requests' : ''}</span><button type="button" class="iconbtn" data-a="snip-close" aria-label="Close the generator">✕</button></p>
<div class="row" role="radiogroup" aria-label="Language" style="gap:6px;flex-wrap:wrap">${S.st.meta.snippets.map(([k, t]) => `<button type="button" class="chipbtn" role="radio" data-lang="${k}" aria-checked="${k === s.lang}">${esc(t)}</button>`).join('')}</div>
<div class="row" style="gap:16px;flex-wrap:wrap"><label class="switch-row"><span>Keep variables as {{name}}</span><input type="checkbox" role="switch" data-snip="keepVariables"${s.keepVariables ? ' checked' : ''}></label><label class="switch-row"><span>Comments</span><input type="checkbox" role="switch" data-snip="comments"${s.comments ? ' checked' : ''}></label></div>
<div class="row" role="radiogroup" aria-label="What to generate" style="gap:6px;flex-wrap:wrap">${S.item ? `<button type="button" class="chipbtn" role="radio" data-sscope="item" aria-checked="${!!s.itemId}">This request</button>` : ''}${S.item && parentsOf(S.coll, S.item.id).length > 1 ? `<button type="button" class="chipbtn" role="radio" data-sscope="folder" aria-checked="${!!s.folderId}">Its folder as one script</button>` : ''}<button type="button" class="chipbtn" role="radio" data-sscope="all" aria-checked="${!s.itemId && !s.folderId}">The whole collection as one script</button></div>
${r.ok ? `<pre class="ar-pre" tabindex="0" aria-label="Generated code">${esc(r.text)}</pre>` : `<p class="ar-unavail">${esc(r.error)}</p>`}
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-a="snip-copy"${r.ok ? '' : ' disabled'}>Copy</button><button type="button" class="btn" data-a="snip-save"${r.ok ? '' : ' disabled'}>Save as a file</button><span class="small">Secret values are always written as their variable name.</span></div>`;
    }
    const EXT = { curl: 'sh', powershell: 'ps1', fetch: 'mjs', node: 'js', python: 'py', csharp: 'cs', go: 'go', java: 'java', kotlin: 'kt', swift: 'swift', php: 'php', ruby: 'rb' };

    // ---------- import and environments ----------
    function openImporter() {
      const el = X('importer'); el.hidden = false;
      el.innerHTML = `<p class="ar-h"><span>Import</span><button type="button" class="iconbtn" data-a="imp-close" aria-label="Close import">✕</button></p>
<p class="small">Postman collections (v2.0, v2.1) and environments, OpenAPI 3 and Swagger 2 (JSON), HAR, Insomnia exports and cURL commands. Anything that cannot be read is listed by name.</p>
<textarea class="ar-ta" data-f="imptext" aria-label="Paste a file or a cURL command" placeholder="Paste JSON or a curl command"></textarea>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="imp-file">Open a file…</button><button type="button" class="btn primary" data-a="imp-go">Import</button>${S.coll ? '<label class="switch-row"><span>Add a cURL command to the current collection</span><input type="checkbox" role="switch" data-f="impinto"></label>' : ''}</div><div data-x="impres"></div>`;
      el.querySelector('textarea').focus();
    }
    function openEnvEditor() {
      const el = X('envedit'); el.hidden = false;
      const envs = S.st.environments; const cur = envs.find((e) => e.id === S.envEdit) || envs.find((e) => e.id === S.st.activeEnvironment) || envs[0] || null;
      S.envEdit = cur ? cur.id : null; S.envRows = cur ? cur.values.map((v) => Object.assign({}, v)) : [];
      el.innerHTML = `<p class="ar-h"><span>Environments</span><button type="button" class="iconbtn" data-a="env-close" aria-label="Close environments">✕</button></p>
<div class="row" style="gap:6px;flex-wrap:wrap">${envs.map((e) => `<button type="button" class="chipbtn" data-envpick="${esc(e.id)}" aria-pressed="${cur && cur.id === e.id}">${esc(e.name)}</button>`).join('')}<button type="button" class="btn sm" data-a="env-new">New environment</button></div>
${cur ? `<label class="ar-field"><span>Name</span><input class="ar-in" data-f="envname" value="${esc(cur.name)}"></label>
<div class="ar-kv" style="grid-template-columns:32px minmax(0,1fr) minmax(0,1.4fr) 92px 40px">${S.envRows.map((v, i) => `<input type="checkbox" aria-label="Use ${esc(v.key)}" data-ev="${i}" data-p="enabled"${v.enabled !== false ? ' checked' : ''}><input type="text" aria-label="Variable" data-ev="${i}" data-p="key" value="${esc(v.key)}"><input type="${v.type === 'secret' ? 'password' : 'text'}" aria-label="Value" data-ev="${i}" data-p="value" autocomplete="off" value="${v.type === 'secret' ? '' : esc(v.value)}" placeholder="${v.type === 'secret' ? (v.set ? 'Sealed · type to replace' : 'Not set') : ''}"><label class="small"><input type="checkbox" data-ev="${i}" data-p="secret"${v.type === 'secret' ? ' checked' : ''}> Secret</label><button type="button" class="iconbtn" data-evdel="${i}" aria-label="Remove ${esc(v.key)}">✕</button>`).join('')}</div>
<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-a="env-add">Add a variable</button><button type="button" class="btn primary" data-a="env-save">Save</button><button type="button" class="btn" data-a="env-export">Export (secrets left out)</button><button type="button" class="btn danger" data-a="env-del">Delete…</button></div>` : '<p class="small">No environments yet.</p>'}`;
    }

    // ---------- actions ----------
    async function save() { if (!S.coll) return; if (S.coll.readOnly) return toast('The example collection is read-only. Make a copy to keep changes.'); const r = await api.saveCollection(S.coll); if (!r.ok) return toast(r.error); S.dirty.delete(S.coll.id); toast('Saved'); await refresh(true); }
    async function send() {
      if (S.sending) { await api.cancel('ui'); return; }
      if (!S.item) return;
      S.sending = true; drawEditor(); drawResponse();
      const r = await api.send({ collectionId: S.coll.id, item: S.dirty.has(S.coll.id) ? S.item : undefined, itemId: S.dirty.has(S.coll.id) ? undefined : S.item.id, requestKey: 'ui' });
      S.sending = false; S.response = r.ok ? r.response : { error: r.error };
      await refresh(true); drawResponse();
    }
    async function runHere() {
      if (S.running) { await api.runCancel(); return; }
      if (S.dirty.has(S.coll.id) && !S.coll.readOnly) await save();
      S.running = true; S.runLines = []; S.runSummary = null; S.reports = null; S.runTotal = 0; drawRunner();
      const it = Math.max(1, Number(view.iterations) || 1); let n = 0; (function walk(items) { for (const x of items || []) if (x.item) walk(x.item); else n++; })(S.coll.item);
      S.runTotal = n * (S.data ? Math.max(it, S.data.rows || 1) : it);
      const r = await api.run({ collectionId: S.coll.id, iterations: view.iterations, delayMs: view.delayMs, bail: !!view.bail, dataText: S.data && S.data.text, dataName: S.data && S.data.name, folder: S.runFolder ? S.runFolder.id : undefined });
      S.running = false;
      if (!r.ok) toast(r.error); else { S.runSummary = r.summary; S.reports = r.reports; S.runScriptsSkipped = r.summary.scriptsSkipped; }
      drawRunner();
    }
    const targetObj = () => { if (S.target === 'container') return { kind: 'container' }; const h = (S.st.settings.sshHosts || [])[Number(S.target.slice(4))]; return h ? Object.assign({ kind: 'ssh' }, h) : null; };
    async function remoteRun() {
      if (S.remoteBusy) { await api.remoteCancel(S.logId); return; }
      const t = targetObj(); if (!t) return;
      if (S.dirty.has(S.coll.id) && !S.coll.readOnly) await save();
      S.remoteBusy = true; S.remoteLines = []; S.remoteResult = null; S.logId = null; drawRemote();
      const r = await api.remoteRun({ collectionId: S.coll.id, target: t, iterations: view.iterations, delayMs: view.delayMs, bail: !!view.bail, dataText: S.data && S.data.text, dataName: S.data && S.data.name, keepImage: !!view.keepImage });
      S.remoteBusy = false;
      if (!r.ok) { S.remoteLines.push('Stopped: ' + r.error); toast(r.error); } else { S.logId = r.runId; S.remoteResult = r.result; if (r.result.summary) { S.runSummary = r.result.summary; S.runLines = r.result.summary.executions || []; S.reports = { json: r.result.reports.json, junit: r.result.reports.junit, html: r.result.reports.html }; drawRunner(); } }
      drawRemote();
    }

    offs.push(api.onRunEvent((e) => { if (e.type === 'request') { S.runLines.push(e.exec); drawRunner(); } }));
    offs.push(api.onRemoteEvent((e) => { if (e.type === 'start') S.logId = e.runId; if (e.type === 'line') { S.remoteLines.push(`${e.line.at.slice(11, 19)} [${e.line.phase}] ${e.line.text}`); const pre = X('rlog'); if (pre) { pre.textContent = S.remoteLines.slice(-400).join('\n'); pre.scrollTop = pre.scrollHeight; } else drawRemote(); } }));
    offs.push(api.onMockHit((h) => { if (S.coll && h.collectionId === S.coll.id) { (S.mockHits = S.mockHits || []).push(h); drawMock(); } }));
    offs.push(api.onSocketEvent((e) => { if (e.sid !== S.sid) return; S.sockLines.push(`+${(e.at / 1000).toFixed(2)}s ${e.type === 'message' ? (e.dir === 'out' ? '→ ' : '← ') + (e.topic ? e.topic + ' ' : '') + (e.event && e.event !== 'message' ? '[' + e.event + '] ' : '') + e.data : e.type === 'subscribed' ? 'subscribed ' + (e.topics || []).join(', ') + ' (' + e.granted.join(', ') + ')' : e.type + (e.message ? ': ' + e.message : '') + (e.code ? ' ' + e.code : '')}`); if (e.type === 'close' || e.type === 'error') S.sid = null; if (S.tab === 'socket' && S.item) drawTab(); }));

    root.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button,[data-target]'); if (!b || !root.contains(b)) return;
      const a = b.dataset.a;
      if (b.dataset.coll) { S.coll = S.st.collections.find((c) => c.id === b.dataset.coll); S.item = null; S.response = null; S.mockHits = []; view.coll = S.coll.id; saveView(); return drawAll(); }
      if (b.dataset.item) { S.item = findItem(S.coll, b.dataset.item); S.response = null; drawTree(); drawEditor(); drawResponse(); return; }
      if (b.dataset.folder) { const f = findItem(S.coll, b.dataset.folder); S.runFolder = S.runFolder && S.runFolder.id === f.id ? null : f; drawRunner(); toast(S.runFolder ? 'The runner will run folder ' + f.name : 'The runner will run the whole collection'); return; }
      if (b.dataset.hist) { const h = S.st.history.find((x) => x.id === b.dataset.hist); if (!h || !S.coll) return; const it = { id: uid(), name: h.name || h.url, request: JSON.parse(JSON.stringify(h.request)) }; S.coll.item.push(it); S.item = it; markDirty(); drawEditor(); return; }
      if (b.dataset.tab) { S.tab = b.dataset.tab; view.tab = S.tab; saveView(); drawEditor(); return; }
      if (b.dataset.rtab) { S.resTab = b.dataset.rtab; drawResponse(); return; }
      if (b.dataset.lang) { S.snip.lang = b.dataset.lang; view.snipLang = b.dataset.lang; saveView(); return drawSnippets(); }
      if (b.dataset.sscope) { const k = b.dataset.sscope; S.snip.itemId = k === 'item' ? S.item.id : null; S.snip.folderId = k === 'folder' ? parentsOf(S.coll, S.item.id).slice(-1)[0].id : null; return drawSnippets(); }
      if (b.dataset.target) { S.target = b.dataset.target; view.target = S.target; saveView(); return drawRemote(); }
      if (b.dataset.bodymode) { const r = S.item.request; r.body = Object.assign({}, r.body || {}, { mode: b.dataset.bodymode }); if (r.body.mode === 'raw' && !r.body.options) r.body.options = { raw: { language: 'json' } }; markDirty(); drawTab(); return; }
      if (b.dataset.kvadd) { kvList(b.dataset.kvadd, true).push({ key: '', value: '' }); syncQuery(b.dataset.kvadd); markDirty(); drawTab(); return; }
      if (b.dataset.kvdel) { kvList(b.dataset.kvdel, true).splice(Number(b.dataset.i), 1); syncQuery(b.dataset.kvdel); markDirty(); drawTab(); return; }
      if (b.dataset.envpick) { S.envEdit = b.dataset.envpick; return openEnvEditor(); }
      if (b.dataset.evdel) { S.envRows.splice(Number(b.dataset.evdel), 1); return redrawEnvRows(); }
      switch (a) {
        case 'save': return save();
        case 'copy-example': { const r = await api.copyExample(); if (!r.ok) return toast(r.error); view.coll = r.id; saveView(); S.coll = null; S.item = null; toast('Copied; this copy is yours to edit.'); return refresh(); }
        case 'example-env': { const r = await api.exampleEnvironment(); if (!r.ok) return toast(r.error); toast('Added. Fill in the values marked secret before sending.'); return refresh(true); }
        case 'send': return send();
        case 'new-coll': { const r = await api.saveCollection({ info: { name: 'New collection' }, item: [] }); if (!r.ok) return toast(r.error); view.coll = r.id; saveView(); S.coll = null; return refresh(); }
        case 'new-req': case 'new-folder': { const it = a === 'new-req' ? { id: uid(), name: 'New request', request: { method: 'GET', url: { raw: '' }, header: [] } } : { id: uid(), name: 'New folder', item: [] }; const host = S.item ? parentsOf(S.coll, S.item.id).slice(-1)[0] : S.coll; host.item.push(it); if (a === 'new-req') S.item = it; markDirty(); return drawEditor(); }
        case 'del-coll': { const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Delete collection "' + S.coll.info.name + '"', affected: 'Its requests, folders, scripts and saved examples are removed from this app. Files you exported stay.', anchor: b }) : false; if (!ok) return; const r = await api.deleteCollection(S.coll.id); if (!r.ok) return toast(r.error); S.coll = null; S.item = null; return refresh(); }
        case 'trust': { const r = await api.trustScripts(S.coll.id); if (!r.ok) return toast(r.error); return refresh(true); }
        case 'export': { if (S.dirty.has(S.coll.id)) await save(); const r = await api.export({ collectionId: S.coll.id, format: b.dataset.f }); if (!r.ok) return toast(r.error); const w = await api.saveFile({ name: r.name, text: r.text }); if (w.ok && !w.cancelled) toast('Saved to ' + w.path); return; }
        case 'snip': return openSnippets({ itemId: S.item ? S.item.id : null });
        case 'snip-coll': return openSnippets({});
        case 'snip-close': X('snippets').hidden = true; S.snip = null; return;
        case 'snip-copy': try { await navigator.clipboard.writeText(S.snip.text); toast('Copied'); } catch { toast('The clipboard is not available here; use Save as a file.'); } return;
        case 'snip-save': { const w = await api.saveFile({ name: (S.item && S.snip.itemId ? S.item.name : S.coll.info.name) + '.' + EXT[S.snip.lang], text: S.snip.text }); if (w.ok && !w.cancelled) toast('Saved to ' + w.path); else if (!w.ok) toast(w.error); return; }
        case 'import': return openImporter();
        case 'imp-close': X('importer').hidden = true; return;
        case 'imp-file': { const f = await api.openFile({}); if (!f.ok) return toast(f.error); if (!f.cancelled) { X('importer').querySelector('textarea').value = f.text; S.impName = f.name; } return; }
        case 'imp-go': {
          const text = X('importer').querySelector('textarea').value; const into = X('importer').querySelector('[data-f="impinto"]');
          const r = await api.import({ text, intoCollectionId: into && into.checked && S.coll ? S.coll.id : undefined });
          X('impres').innerHTML = r.ok ? `<p class="small">Imported ${esc(r.name || 'the request')} (${esc(r.kind)})${r.requests != null ? ', ' + r.requests + ' requests' : ''}.${r.notRead && r.notRead.length ? ' Not read: ' + esc(r.notRead.join(', ')) + '.' : ''}${r.hasScripts ? ' It has scripts; they run only after you trust the collection.' : ''}</p>` : `<p class="ar-unavail">${esc(r.error)}</p>`;
          if (r.ok) { if (r.collectionId) { view.coll = r.collectionId; saveView(); S.coll = null; S.item = null; } await refresh(); }
          return;
        }
        case 'edit-env': return openEnvEditor();
        case 'env-close': X('envedit').hidden = true; return;
        case 'env-new': { const r = await api.saveEnvironment({ name: 'New environment', values: [] }); if (!r.ok) return toast(r.error); S.envEdit = r.id; await refresh(true); return openEnvEditor(); }
        case 'env-add': S.envRows.push({ key: '', value: '', type: 'default', enabled: true }); return redrawEnvRows();
        case 'env-save': { const name = X('envedit').querySelector('[data-f="envname"]').value; const r = await api.saveEnvironment({ id: S.envEdit, name, values: S.envRows.map((v) => ({ key: v.key, value: v.type === 'secret' ? v.newValue || '' : v.value, type: v.type, enabled: v.enabled !== false })) }); if (!r.ok) return toast(r.error); toast('Saved'); await refresh(true); return openEnvEditor(); }
        case 'env-export': { const r = await api.exportEnvironment(S.envEdit); if (!r.ok) return toast(r.error); const w = await api.saveFile({ name: r.name, text: r.text }); if (w.ok && !w.cancelled) toast(`Saved to ${w.path}${r.secretsLeftOut ? `; ${r.secretsLeftOut} secret value${r.secretsLeftOut > 1 ? 's were' : ' was'} left out` : ''}`); return; }
        case 'env-del': { const e = S.st.environments.find((x) => x.id === S.envEdit); const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Delete environment "' + e.name + '"', affected: 'Its variables and sealed secret values are removed from this computer.', anchor: b }) : false; if (!ok) return; await api.deleteEnvironment(S.envEdit); S.envEdit = null; await refresh(true); return openEnvEditor(); }
        case 'clear-history': { const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Clear the API history', affected: S.st.history.length + ' sent requests are removed from the history.', anchor: b }) : false; if (!ok) return; await api.clearHistory(); return refresh(true); }
        case 'clear-cookies': await api.clearCookies(); toast('Cookies cleared'); return refresh(true);
        case 'beautify': { const ta = X('tabbody').querySelector('[data-f="raw"]'); try { ta.value = JSON.stringify(JSON.parse(ta.value), null, 2); S.item.request.body.raw = ta.value; markDirty(); } catch (e) { toast('Not valid JSON: ' + e.message); } return; }
        case 'oauth2': { const r = await api.oauth2Token({ collectionId: S.coll.id, itemId: S.item.id }); X('tok').textContent = r.ok ? `Token ready (${r.token.preview}, sealed${r.token.expiresAt ? ', expires ' + new Date(r.token.expiresAt).toLocaleTimeString() : ''})` : r.error; return; }
        case 'oauth2-forget': await api.oauth2Forget({ collectionId: S.coll.id, itemId: S.item.id }); X('tok').textContent = 'Forgotten.'; return;
        case 'ws-open': case 'sse-open': {
          if (S.sid) { await api.socketClose(S.sid); S.sid = null; return drawTab(); }
          S.sockLines = []; S.sockKind = a === 'sse-open' ? 'sse' : 'ws'; const r = await api.socketOpen({ kind: S.sockKind, url: urlRaw(S.item.request.url), headers: S.item.request.header || [] });
          if (!r.ok) { S.sockLines.push(r.error); } else S.sid = r.sid; return drawTab();
        }
        case 'proto-import': { const d = X('tabbody').querySelector('[data-x="protoimp"]'); d.hidden = !d.hidden; if (!d.hidden) d.querySelector('textarea').focus(); return; }
        case 'proto-file': { const f = await api.openFile({}); if (!f.ok) return toast(f.error); if (!f.cancelled) { X('tabbody').querySelector('[data-g="prototext"]').value = f.text; S.protoName = f.name; } return; }
        case 'proto-save': { const r = await api.protoAdd({ text: X('tabbody').querySelector('[data-g="prototext"]').value, name: S.protoName }); if (!r.ok) return toast(r.error); S.grpc.protoId = r.id; S.grpc.method = ''; S.grpc.msg = ''; S.protoName = null; return drawTab(); }
        case 'proto-remove': { const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Remove this .proto file', affected: 'Only the imported file is removed from this app.', anchor: b }) : false; if (!ok) return; await api.protoRemove(S.grpc.protoId); S.grpc.protoId = null; S.grpc.method = ''; S.grpc.msg = ''; return drawTab(); }
        case 'grpc-sample': S.grpc.msg = ''; return drawTab();
        case 'grpc-call': {
          const G = S.grpc; if (G.busy) { await api.grpcCancel('ui'); return; }
          G.msg = X('tabbody').querySelector('[data-g="msg"]').value; G.busy = true; G.result = null; G.stream = []; drawTab();
          const r = await api.grpcCall({ protoId: G.protoId, method: G.method, address: urlRaw(S.item.request.url), messagesJson: G.msg, metadata: S.item.request.header || [], callKey: 'ui' });
          G.busy = false; G.result = r.ok ? r.result : { error: r.error }; return drawTab();
        }
        case 'mqtt-open': {
          if (S.sid) { await api.socketClose(S.sid); S.sid = null; S.sockKind = null; return drawTab(); }
          const v = (k) => X('tabbody').querySelector(`[data-mq="${k}"]`).value;
          S.sockLines = []; S.sockKind = 'mqtt'; const r = await api.socketOpen({ kind: 'mqtt', url: urlRaw(S.item.request.url), clientId: v('clientId'), username: v('username'), password: v('password') });
          if (!r.ok) S.sockLines.push(r.error); else S.sid = r.sid; return drawTab();
        }
        case 'mqtt-sub': case 'mqtt-pub': {
          const el = X('tabbody'); const v = (k) => el.querySelector(`[data-mq="${k}"]`); const msg = el.querySelector('[data-f="wsmsg"]');
          const r = a === 'mqtt-sub' ? await api.socketSubscribe({ sid: S.sid, topic: v('topic').value, qos: v('qos').value }) : await api.socketSend({ sid: S.sid, topic: v('topic').value, data: msg.value, qos: v('qos').value, retain: v('retain').checked });
          if (!r.ok) toast(r.error); return;
        }
        case 'ws-send': { const i = X('tabbody').querySelector('[data-f="wsmsg"]'); const r = await api.socketSend({ sid: S.sid, data: i.value }); if (!r.ok) toast(r.error); else i.value = ''; return; }
        case 'copy-body': try { await navigator.clipboard.writeText(S.response.body || ''); toast('Copied'); } catch { toast('The clipboard is not available here.'); } return;
        case 'save-body': { const w = await api.saveFile({ name: (S.item ? S.item.name : 'response') + (/json/.test(S.response.contentType || '') ? '.json' : '.txt'), text: S.response.body || '' }); if (!w.ok) toast(w.error); return; }
        case 'save-example': { const r = S.response; (S.item.response = S.item.response || []).push({ name: `${r.code} ${r.status || ''}`.trim(), code: r.code, status: r.status, header: (r.headers || []).filter((h) => /^content-type$/i.test(h.key)), body: r.body || '', originalRequest: JSON.parse(JSON.stringify(S.item.request)) }); markDirty(); toast('Saved as an example; save the collection to keep it.'); return; }
        case 'run': return runHere();
        case 'report': { const k = b.dataset.k; const w = await api.saveFile({ name: S.coll.info.name + '-run.' + (k === 'junit' ? 'xml' : k), text: k === 'json' ? (typeof S.reports.json === 'string' ? S.reports.json : JSON.stringify(S.runSummary, null, 2)) : S.reports[k] }); if (!w.ok) toast(w.error); return; }
        case 'data-file': { const f = await api.openFile({ data: true }); if (!f.ok) return toast(f.error); if (f.cancelled) return; S.data = { name: f.name, text: f.text, rows: f.text.split(/\r?\n/).filter(Boolean).length - (/\.json$/i.test(f.name) ? 0 : 1) }; return drawRunner(); }
        case 'data-clear': S.data = null; return drawRunner();
        case 'remote-run': return remoteRun();
        case 'remote-build': { const t = targetObj(); S.remoteBusy = true; S.remoteLines = []; drawRemote(); const r = await api.remoteBuild({ target: t }); S.remoteBusy = false; if (r.ok) S.logId = r.runId; else S.remoteLines.push('Stopped: ' + r.error); return drawRemote(); }
        case 'remote-dispose': { const t = targetObj(); const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Dispose of every API runner container and image', affected: (t.kind === 'ssh' ? 'On ' + t.host + ': ' : 'On this computer: ') + 'every container and image labelled material-vm-labs.api-runner is removed. Nothing else is touched.', anchor: b }) : false; if (!ok) return; S.remoteLines = []; const r = await api.remoteDisposeAll({ target: t }); if (r.ok) { S.logId = r.runId; toast(r.removed.length ? 'Removed ' + r.removed.length : 'Nothing to remove'); } else S.remoteLines.push(r.error); return drawRemote(); }
        case 'identity': { const r = await api.pickIdentity(); if (r.ok && !r.cancelled) { S.identity = r.path; drawRemote(); } return; }
        case 'add-host': { const host = X('remote').querySelector('[data-h="host"]').value.trim(); const port = X('remote').querySelector('[data-h="port"]').value; const list = (S.st.settings.sshHosts || []).concat({ host, port: port ? Number(port) : null, identity: S.identity || null }); const r = await api.hostsSave(list); if (!r.ok) return toast(r.error); S.identity = null; S.target = 'ssh:' + (list.length - 1); view.target = S.target; saveView(); return refresh(true); }
        case 'del-host': { const i = Number(S.target.slice(4)); const h = S.st.settings.sshHosts[i]; const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Remove SSH host ' + h.host, affected: 'Only the saved address is removed. Nothing on the host is touched.', anchor: b }) : false; if (!ok) return; const list = S.st.settings.sshHosts.filter((_, j) => j !== i); await api.hostsSave(list); S.target = 'here'; view.target = 'here'; saveView(); return refresh(true); }
        case 'log-folder': { const r = await api.remoteOpenLog(S.logId); if (!r.ok) toast(r.error); return; }
        case 'log-save': { const r = await api.remoteLog(S.logId); if (!r.ok) return toast(r.error); const w = await api.saveFile({ name: r.name, text: r.text }); if (!w.ok) toast(w.error); return; }
        case 'mock': { if (S.mock) { await api.mockStop(S.coll.id); S.mock = null; return drawMock(); } if (S.dirty.has(S.coll.id)) await save(); const r = await api.mockStart({ collectionId: S.coll.id }); if (!r.ok) return toast(r.error); S.mock = { url: r.url }; S.mockHits = []; return drawMock(); }
        case 'mock-copy': try { await navigator.clipboard.writeText(S.mock.url); toast('Copied'); } catch { toast('The clipboard is not available here.'); } return;
        default:
      }
    });
    root.addEventListener('toggle', async (ev) => { if (ev.target.dataset && ev.target.dataset.x === 'pastlogs' && ev.target.open) { const r = await api.remoteLogs(); const el = X('loglist'); el.innerHTML = r.ok && r.logs.length ? r.logs.map((l) => `<button type="button" class="ar-node" data-pastlog="${esc(l.id)}"><span class="ar-name">${esc(new Date(l.at).toLocaleString())}</span><span class="small">${esc(fmtSize(l.size))}</span></button>`).join('') : '<p class="small">No logs yet.</p>'; } }, true);
    root.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-pastlog]'); if (!b) return; const r = await api.remoteLog(b.dataset.pastlog); if (!r.ok) return toast(r.error); S.logId = b.dataset.pastlog; S.remoteLines = r.text.split('\n').filter(Boolean); S.remoteResult = null; drawRemote(); });

    function kvList(kind, create) {
      const r = S.item.request;
      if (kind === 'header') return (r.header = r.header || []);
      if (kind === 'query') { S.qcache = queryOf(urlRaw(r.url)); return S.qcache; }
      if (kind === 'pathvar') { if (typeof r.url !== 'object') r.url = { raw: urlRaw(r.url) }; return (r.url.variable = r.url.variable || []); }
      if (kind === 'urlencoded') return (r.body.urlencoded = r.body.urlencoded || []);
      if (kind === 'formdata') return (r.body.formdata = r.body.formdata || []);
      return [];
    }
    function syncQuery(kind) { if (kind !== 'query' || !S.qcache) return; const r = S.item.request; const raw = urlRaw(r.url); const base = raw.split('?')[0]; const q = S.qcache.filter((x) => !x.disabled && x.key).map((x) => x.key + (x.value !== '' ? '=' + x.value : '')).join('&'); setUrl(base + (q ? '?' + q : '')); }
    function setUrl(raw) { const r = S.item.request; if (typeof r.url === 'object' && r.url) { r.url = { raw, variable: r.url.variable }; } else r.url = { raw }; const i = X('editor').querySelector('[data-f="url"]'); if (i && i.value !== raw) i.value = raw; }
    function redrawEnvRows() { const name = X('envedit').querySelector('[data-f="envname"]'); const keep = name ? name.value : ''; const rows = S.envRows; openEnvEditor(); S.envRows = rows; const el = X('envedit'); el.querySelector('.ar-kv').outerHTML = `<div class="ar-kv" style="grid-template-columns:32px minmax(0,1fr) minmax(0,1.4fr) 92px 40px">${rows.map((v, i) => `<input type="checkbox" aria-label="Use ${esc(v.key)}" data-ev="${i}" data-p="enabled"${v.enabled !== false ? ' checked' : ''}><input type="text" aria-label="Variable" data-ev="${i}" data-p="key" value="${esc(v.key)}"><input type="${v.type === 'secret' ? 'password' : 'text'}" aria-label="Value" data-ev="${i}" data-p="value" autocomplete="off" value="${v.type === 'secret' ? esc(v.newValue || '') : esc(v.value)}" placeholder="${v.type === 'secret' ? (v.set ? 'Sealed · type to replace' : 'Not set') : ''}"><label class="small"><input type="checkbox" data-ev="${i}" data-p="secret"${v.type === 'secret' ? ' checked' : ''}> Secret</label><button type="button" class="iconbtn" data-evdel="${i}" aria-label="Remove ${esc(v.key)}">✕</button>`).join('')}</div>`; if (name) el.querySelector('[data-f="envname"]').value = keep; }

    root.addEventListener('input', (ev) => {
      const t = ev.target;
      if (t.dataset.f === 'url') { setUrl(t.value); markDirty(); return; }
      if (t.dataset.f === 'name') { S.item.name = t.value; markDirty(); return; }
      if (t.dataset.f === 'coll-name') { S.coll.info.name = t.value; markDirty(); return; }
      if (t.dataset.f === 'raw') { S.item.request.body.raw = t.value; markDirty(); return; }
      if (t.dataset.f === 'gql' || t.dataset.f === 'gqlvars') { const b = S.item.request.body; b.graphql = b.graphql || {}; b.graphql[t.dataset.f === 'gql' ? 'query' : 'variables'] = t.value; markDirty(); return; }
      if (t.dataset.kv && t.type === 'text') { const list = kvList(t.dataset.kv); const row = list[Number(t.dataset.i)]; if (row) { row[t.dataset.p] = t.value; syncQuery(t.dataset.kv); markDirty(); } return; }
      if (t.dataset.auth) { const a = S.item.request.auth; const list = a[a.type] = Array.isArray(a[a.type]) ? a[a.type] : []; const row = list.find((x) => x.key === t.dataset.auth); if (row) row.value = t.value; else list.push({ key: t.dataset.auth, value: t.value }); markDirty(); return; }
      if (t.dataset.script) { const ev2 = S.item.event = S.item.event || []; let e = ev2.find((x) => x.listen === t.dataset.script); if (!e) { e = { listen: t.dataset.script, script: { type: 'text/javascript', exec: [] } }; ev2.push(e); } e.script.exec = t.value.split('\n'); markDirty(); return; }
      if (t.dataset.ev != null && t.type !== 'checkbox') { const v = S.envRows[Number(t.dataset.ev)]; if (t.dataset.p === 'value' && v.type === 'secret') v.newValue = t.value; else v[t.dataset.p] = t.value; return; }
      if (t.dataset.run) { view[t.dataset.run] = t.type === 'checkbox' ? t.checked : Number(t.value); saveView(); return; }
    });
    root.addEventListener('change', async (ev) => {
      const t = ev.target;
      if (t.dataset.f === 'method') { S.item.request.method = t.value; markDirty(); return; }
      if (t.dataset.f === 'rawlang') { S.item.request.body.options = { raw: { language: t.value } }; markDirty(); return; }
      if (t.dataset.f === 'authtype') { const old = S.item.request.auth; S.item.request.auth = t.value === 'inherit' ? { type: 'inherit' } : Object.assign({ type: t.value }, old && old.type === t.value ? old : {}); markDirty(); drawTab(); return; }
      if (t.dataset.auth && t.tagName === 'SELECT') { t.dispatchEvent(new Event('input', { bubbles: true })); return; }
      if (t.dataset.kv && t.type === 'checkbox') { const row = kvList(t.dataset.kv)[Number(t.dataset.i)]; if (row) { row.disabled = !t.checked; syncQuery(t.dataset.kv); markDirty(); } return; }
      if (t.dataset.a === 'env') { await api.setActiveEnvironment(t.value || null); return refresh(true); }
      if (t.dataset.g === 'proto') { S.grpc.protoId = t.value; S.grpc.method = ''; S.grpc.msg = ''; return drawTab(); }
      if (t.dataset.g === 'method') { S.grpc.method = t.value; S.grpc.msg = ''; return drawTab(); }
      if (t.dataset.f === 'reqhttp') { S.item.protocolProfileBehavior = Object.assign({}, S.item.protocolProfileBehavior); if (t.value) S.item.protocolProfileBehavior.httpVersion = t.value; else delete S.item.protocolProfileBehavior.httpVersion; markDirty(); return; }
      if (t.dataset.set) { const s = Object.assign({}, S.st.settings); s[t.dataset.set] = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? t.value : Number(t.value) * 1000; const r = await api.saveSettings(s); if (!r.ok) toast(r.error); await refresh(true); return; }
      if (t.dataset.snip) { S.snip[t.dataset.snip] = t.checked; view[t.dataset.snip === 'comments' ? 'snipComments' : 'snipKeep'] = t.checked; saveView(); return drawSnippets(); }
      if (t.dataset.a === 'keep-image') { view.keepImage = t.checked; saveView(); return; }
      if (t.dataset.run) { view[t.dataset.run] = t.type === 'checkbox' ? t.checked : Number(t.value); saveView(); return; }
      if (t.dataset.ev != null && t.type === 'checkbox') { const v = S.envRows[Number(t.dataset.ev)]; if (t.dataset.p === 'enabled') v.enabled = t.checked; else { v.type = t.checked ? 'secret' : 'default'; if (t.checked) { v.newValue = v.value; v.value = ''; } redrawEnvRows(); } }
    });
    const keys = (ev) => {
      if (!root.isConnected) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter' && S.item) { ev.preventDefault(); send(); }
      else if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 's' && root.contains(document.activeElement)) { ev.preventDefault(); save(); }
      else if ((ev.ctrlKey || ev.metaKey) && ev.shiftKey && ev.key.toLowerCase() === 'c' && root.contains(document.activeElement) && S.coll) { ev.preventDefault(); openSnippets({ itemId: S.item ? S.item.id : null }); }
    };
    document.addEventListener('keydown', keys);
    refresh();
    return () => { document.removeEventListener('keydown', keys); for (const o of offs) try { o(); } catch { /* gone */ } if (S.sid) api.socketClose(S.sid); };
  }

  let teardown = null;
  window.MVLTools.register({
    id: 'api-running-machine', title: 'API running machine', group: 'Developer tools',
    summary: 'Postman-compatible requests, scripts, tests, a collection runner, code snippets, mocks, and runs in a disposable container or on an SSH host',
    mount(el) { if (teardown) teardown(); teardown = mount(el); },
    unmount() { if (teardown) { teardown(); teardown = null; } }
  });
})();
