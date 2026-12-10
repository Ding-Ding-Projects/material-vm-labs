'use strict';
// Local Ollama manager, main-process side. Only this file talks to Ollama, and only to the fixed
// loopback endpoint http://127.0.0.1:11434 through the documented API paths listed in ROUTES.
// Streaming pulls and chats report back on the 'ollama:event' channel and can be cancelled.
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const core = require('./ollama-core');
const catalog = require('./ollama-catalog');
const harness = require('./ollama-harness');

const ROUTES = Object.freeze({
  version: ['GET', '/api/version'], tags: ['GET', '/api/tags'], ps: ['GET', '/api/ps'],
  show: ['POST', '/api/show'], pull: ['POST', '/api/pull'], delete: ['DELETE', '/api/delete'],
  copy: ['POST', '/api/copy'], chat: ['POST', '/api/chat'], generate: ['POST', '/api/generate'],
});

function request(route, body, opts = {}) {
  const [method, p] = ROUTES[route];
  return new Promise((resolve, reject) => {
    const data = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: core.BASE.host, port: core.BASE.port, path: p, method, timeout: opts.timeout != null ? opts.timeout : 10000,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, (res) => {
      if (opts.onChunk) {
        if (res.statusCode !== 200) { let t = ''; res.on('data', (c) => { if (t.length < 4096) t += c; }); res.on('end', () => reject(new Error(errText(res.statusCode, t)))); return; }
        res.setEncoding('utf8'); res.on('data', opts.onChunk); res.on('end', () => resolve({ status: res.statusCode })); res.on('error', reject);
        return;
      }
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > core.LIMITS.response) { req.destroy(new Error('Ollama sent more than 8 MB.')); return; } chunks.push(c); });
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode !== 200) return reject(new Error(errText(res.statusCode, text)));
        if (!text.trim()) return resolve({});
        try { resolve(JSON.parse(text)); } catch { reject(new Error('Ollama answered with something that is not JSON.')); }
      });
    });
    if (opts.signal) opts.signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled.'), { cancelled: true })), { once: true });
    req.on('timeout', () => { if (opts.timeout !== 0) req.destroy(new Error('Ollama did not answer in time.')); });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
function errText(code, text) { let m = ''; try { m = JSON.parse(text).error || ''; } catch { m = String(text || '').slice(0, 300); } return `Ollama answered ${code}${m ? ': ' + m : ''}`; }

function installedExe() {
  const cands = [];
  if (process.platform === 'win32') {
    const la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    cands.push(path.join(la, 'Programs', 'Ollama', 'ollama app.exe'), path.join(la, 'Programs', 'Ollama', 'ollama.exe'));
  } else if (process.platform === 'darwin') cands.push('/Applications/Ollama.app/Contents/Resources/ollama', '/usr/local/bin/ollama');
  else cands.push('/usr/local/bin/ollama', '/usr/bin/ollama');
  for (const c of cands) { try { if (fs.statSync(c).isFile()) return c; } catch { /* not there */ } }
  return null;
}


// ---------- guided installer helpers (HTTPS to GitHub only; see core.pickInstaller) ----------
function getJson(href, signal) {
  return new Promise((resolve, reject) => {
    const req = https.get(href, { headers: { 'User-Agent': 'MaterialVmLabs', Accept: 'application/vnd.github+json' }, timeout: 20000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`GitHub answered ${res.statusCode} for the latest Ollama release.`)); }
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > 4 * 1024 * 1024) { req.destroy(new Error('GitHub sent more than 4 MB.')); return; } chunks.push(c); });
      res.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Error('GitHub answered with something that is not JSON.')); } });
    });
    if (signal) signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled.'), { cancelled: true })), { once: true });
    req.on('timeout', () => req.destroy(new Error('GitHub did not answer in time.')));
    req.on('error', reject);
  });
}
// Streams the installer to dest, following at most 5 redirects to GitHub's own hosts, and returns its SHA-256.
function download(href, dest, max, signal, onProgress, hops = 0) {
  return new Promise((resolve, reject) => {
    if (!core.allowedDownloadHop(href)) return reject(new Error('The download was redirected away from GitHub, so it was stopped.'));
    const req = https.get(href, { headers: { 'User-Agent': 'MaterialVmLabs' }, timeout: 30000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 5) return reject(new Error('Too many redirects while downloading the installer.'));
        return resolve(download(new URL(res.headers.location, href).href, dest, max, signal, onProgress, hops + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`The download answered ${res.statusCode}.`)); }
      const total = Number(res.headers['content-length']) || 0;
      if (total > max) { res.resume(); return reject(new Error('The installer is larger than expected, so it was not downloaded.')); }
      const hash = crypto.createHash('sha256'); const out = fs.createWriteStream(dest); let got = 0, last = 0;
      res.on('data', (c) => {
        got += c.length; hash.update(c);
        if (got > max) { req.destroy(new Error('The installer is larger than expected, so the download was stopped.')); return; }
        const now = Date.now(); if (now - last > 200) { last = now; onProgress(got, total); }
      });
      res.pipe(out);
      out.on('finish', () => { onProgress(got, total); resolve({ sha256: hash.digest('hex'), bytes: got }); });
      res.on('error', reject); out.on('error', reject);
    });
    if (signal) signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled.'), { cancelled: true })), { once: true });
    req.on('timeout', () => req.destroy(new Error('The download stalled.')));
    req.on('error', reject);
  });
}
function authenticode(file) {
  return new Promise((resolve) => {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script = '$s = Get-AuthenticodeSignature -LiteralPath $env:MVL_SIG_FILE; [pscustomobject]@{ status = [string]$s.Status; subject = [string]$s.SignerCertificate.Subject } | ConvertTo-Json -Compress';
    execFile(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { env: Object.assign({}, process.env, { MVL_SIG_FILE: file }), timeout: 60000, windowsHide: true }, (err, stdout) => {
      if (err) return resolve({ status: 'Unknown', subject: '', error: err.message });
      try { resolve(JSON.parse(String(stdout).trim())); } catch { resolve({ status: 'Unknown', subject: '' }); }
    });
  });
}
function runInstaller(file, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, core.INSTALLER.args, { windowsHide: true, stdio: 'ignore' });
    const t = setTimeout(() => { try { child.kill(); } catch { /* gone */ } reject(new Error('The installer did not finish within 15 minutes.')); }, 15 * 60 * 1000);
    if (signal) signal.addEventListener('abort', () => { try { child.kill(); } catch { /* gone */ } }, { once: true });
    child.on('error', (e) => { clearTimeout(t); reject(e); });
    child.on('exit', (code) => { clearTimeout(t); if (signal && signal.aborted) reject(Object.assign(new Error('Cancelled.'), { cancelled: true })); else resolve(code); });
  });
}

function modelsDir() { return process.env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models'); }
function freeDisk(dir) {
  let d = dir;
  for (let i = 0; i < 6 && d; i++) { try { const s = fs.statfsSync(d); return s.bavail * s.bsize; } catch { d = path.dirname(d); } }
  return null;
}
let gpuInfo = null;
function sysFacts() { return { totalRam: os.totalmem(), freeRam: os.freemem(), cpus: os.cpus().length, arch: process.arch, platform: process.platform, vram: gpuInfo ? gpuInfo.vram : null, gpu: gpuInfo, freeDisk: freeDisk(modelsDir()), modelsDir: modelsDir() }; }
// Official catalogue reads: only ollama.com and the official registry; a blob may redirect to the
// registry's storage host over HTTPS. 8 MB and 20 seconds at most per answer.
const CATALOG_HOSTS = new Set(['ollama.com', 'registry.ollama.ai']);
function catalogFetch(href, { accept } = {}, hops = 0, blob = null) {
  return new Promise((resolve, reject) => {
    const u = new URL(href);
    if (blob === null) blob = /\/blobs\//.test(u.pathname);
    if (u.protocol !== 'https:' || !(CATALOG_HOSTS.has(u.hostname) || (blob && hops > 0))) return reject(new Error('The catalogue only reads from ollama.com and registry.ollama.ai (blobs may redirect to the registry\'s storage over HTTPS).'));
    const req = https.get(u, { headers: { Accept: accept || '*/*', 'User-Agent': 'MaterialVmLabs-Ollama/1.0' }, timeout: 20000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) { res.resume(); return resolve(catalogFetch(new URL(res.headers.location, href).href, { accept }, hops + 1, blob)); }
      const chunks = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 8 * 1024 * 1024) { req.destroy(new Error('The answer is larger than 8 MB.')); return; } chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('No answer within 20 seconds.')));
    req.on('error', reject);
  });
}

function register(ipcMain, app, opts = {}) {
  let shell = null;
  try { ({ shell } = require('electron')); } catch { /* tests run without Electron */ }
  const jobs = new Map();
  let nextId = 1;
  const settings = { contextOverheadBytes: 1024 ** 3 };
  const send = (wc, d) => { try { if (!wc.isDestroyed()) wc.send('ollama:event', d); } catch { /* window gone */ } };
  const handle = (ch, fn) => { ipcMain.removeHandler(ch); ipcMain.handle(ch, async (e, arg) => { try { return await fn(e, arg); } catch (err) { return { ok: false, error: err.message, cancelled: !!err.cancelled }; } }); };

  handle('ollama:status', async () => {
    const exe = installedExe();
    try { const v = await request('version', null, { timeout: 2500 }); return { ok: true, running: true, version: v.version || 'unknown', installed: !!exe, exe, platform: process.platform }; }
    catch (err) { return { ok: true, running: false, installed: !!exe, exe, platform: process.platform, reason: /ECONNREFUSED/.test(err.message) ? 'Nothing is listening on 127.0.0.1:11434.' : err.message }; }
  });
  handle('ollama:system', async () => ({ ok: true, ...sysFacts(), settings }));
  handle('ollama:setOverhead', async (_e, gb) => {
    const n = Number(gb); if (!Number.isFinite(n) || n < 0 || n > 64) throw new Error('Overhead must be 0 to 64 GB.');
    settings.contextOverheadBytes = Math.round(n * 1024 ** 3); return { ok: true, settings };
  });
  handle('ollama:list', async () => {
    const [t, p] = await Promise.all([request('tags'), request('ps').catch(() => ({ models: [] }))]);
    const sys = sysFacts();
    const running = new Map((p.models || []).map((m) => [m.name, m]));
    const models = (t.models || []).slice(0, 5000).map((m) => ({ name: String(m.name), size: Number(m.size) || 0, digest: String(m.digest || ''), modified: String(m.modified_at || ''), details: m.details || {}, running: running.has(m.name), fit: core.fitVerdict(m, sys, settings) }));
    return { ok: true, models, sys };
  });
  // ---------- Model Store ----------
  const catFile = () => path.join(app.getPath('userData'), 'ollama-catalog.json');
  const cartFile = () => path.join(app.getPath('userData'), 'ollama-cart.json');
  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); };
  const fetcher = opts.fetcher || catalogFetch;
  let refreshing = null;
  handle('ollama:gpu', async (_e, force) => { if (!gpuInfo || force) gpuInfo = await (opts.detectGpus || catalog.detectGpus)(); return { ok: true, gpu: gpuInfo, sys: sysFacts() }; });
  handle('ollama:catalog', async () => {
    const catalogData = readJson(catFile(), null);
    let installed = []; let offline = null;
    try { installed = ((await request('tags', null, { timeout: 2500 })).models || []).map((m) => String(m.name)); } catch (err) { offline = /ECONNREFUSED/.test(err.message) ? 'Ollama is not running, so installed models are not shown.' : err.message; }
    const sys = sysFacts();
    if (!catalogData) return { ok: true, catalog: null, installed, ollamaOffline: offline, sys };
    const age = Date.now() - Date.parse(catalogData.fetchedAt);
    // Every variant with read metadata gets a fit verdict from that metadata, never from its name.
    for (const m of catalogData.models) for (const [tag, v] of Object.entries(m.variants || {})) {
      const ref = m.name + ':' + tag; const isInstalled = installed.includes(ref) || (tag === 'latest' && installed.includes(m.name));
      v.installed = isInstalled;
      v.fit = v.error ? { verdict: 'Unknown', evidence: ['The tag\'s manifest could not be read: ' + v.error], assumptions: [], at: new Date().toISOString() } : core.fitVerdict({ size: v.modelBlob || v.download, download: v.download, installed: isInstalled, details: { parameter_size: v.parameterSize, quantization_level: v.quantization } }, sys, settings);
    }
    return { ok: true, catalog: catalogData, installed, ollamaOffline: offline, stale: age > 7 * 864e5, ageMs: age, sys };
  });
  handle('ollama:catalogRefresh', async (e) => {
    if (refreshing) throw new Error('A refresh is already running.');
    const ac = new AbortController(); refreshing = ac;
    try {
      const previous = readJson(catFile(), null);
      const catalogData = await catalog.refreshCatalog({ fetcher, previous, signal: ac.signal, onProgress: (p) => send(e.sender, { kind: 'catalog', type: 'progress', ...p }) });
      writeJson(catFile(), catalogData);
      return { ok: true, modelCount: catalogData.modelCount, tagCount: catalogData.tagCount, complete: catalogData.complete, failed: catalogData.failed };
    } catch (err) {
      const previous = readJson(catFile(), null);
      return { ok: false, error: (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|ENETUNREACH/.test(err.message) ? 'The catalogue could not be reached (offline?). ' : '') + err.message, kept: !!previous };
    } finally { refreshing = null; }
  });
  handle('ollama:catalogCancel', async () => { if (refreshing) refreshing.abort(); return { ok: true }; });
  handle('ollama:variants', async (_e, name) => {
    const catalogData = readJson(catFile(), null); if (!catalogData) throw new Error('Refresh the catalogue first.');
    const m = catalogData.models.find((x) => x.name === name); if (!m) throw new Error('That model is not in the catalogue.');
    m.variants = await catalog.readVariants({ fetcher, model: m }); m.variantsReadAt = new Date().toISOString();
    writeJson(catFile(), catalogData); return { ok: true, count: Object.keys(m.variants).length };
  });
  // The cart is a batch of local pulls, never a purchase. It is kept so a restart can resume it.
  handle('ollama:cartLoad', async () => ({ ok: true, cart: readJson(cartFile(), { items: [], parallel: 1 }) }));
  handle('ollama:cartSave', async (_e, cart) => {
    if (!cart || !Array.isArray(cart.items) || cart.items.length > 200) throw new Error('A cart holds at most 200 models.');
    const items = cart.items.map((x) => { if (!core.validModel(x.ref)) throw new Error('That is not a valid model name.'); return { ref: x.ref, download: Number(x.download) || null, state: ['queued', 'pulling', 'pulled', 'skipped', 'cancelled', 'failed'].includes(x.state) ? x.state : 'queued', error: x.error ? String(x.error).slice(0, 300) : null, completed: Number(x.completed) || 0, total: Number(x.total) || 0 }; });
    writeJson(cartFile(), { items, parallel: Math.max(1, Math.min(3, Number(cart.parallel) || 1)) }); return { ok: true };
  });
  // ---------- Harness profiles ----------
  let electron = {}; try { electron = require('electron'); } catch { /* tests run without Electron */ }
  const profFile = () => path.join(app.getPath('userData'), 'ollama-profiles.json');
  const sealFile = () => path.join(app.getPath('userData'), 'ollama-profile-secrets.json');
  const vaultOk = () => { try { const ss = electron.safeStorage; return !!ss && ss.isEncryptionAvailable() && !(process.platform === 'linux' && typeof ss.getSelectedStorageBackend === 'function' && ss.getSelectedStorageBackend() === 'basic_text'); } catch { return false; } };
  const profState = () => readJson(profFile(), { profiles: [], snapshots: [] });
  const secretsFor = (pid) => { const all = readJson(sealFile(), {}); const out = {}; if (!vaultOk()) return out; for (const [k, v] of Object.entries(all)) if (k.startsWith(pid + ':')) { try { out[k.slice(pid.length + 1)] = electron.safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { /* unreadable */ } } return out; };
  const setSecret = (pid, key, value) => { const all = readJson(sealFile(), {}); if (value) { if (!vaultOk()) throw new Error('The operating-system credential store is not available, so the value was not kept.'); all[pid + ':' + key] = electron.safeStorage.encryptString(value).toString('base64'); } else delete all[pid + ':' + key]; writeJson(sealFile(), all); };
  const commit = (st, reason) => { st.snapshots = [harness.snapshot(profState().profiles, reason)].concat(st.snapshots || []).slice(0, 30); writeJson(profFile(), st); };
  const publicProf = (p) => Object.assign({}, p, { env: p.env.map((e) => (e.secret ? { key: e.key, secret: true, set: !!secretsFor(p.id)[e.key] } : e)) });
  handle('ollama:profiles', async () => { const st = profState(); return { ok: true, builtin: harness.BUILTIN, profiles: st.profiles.map(publicProf), snapshots: (st.snapshots || []).map((x) => ({ id: x.id, at: x.at, reason: x.reason, count: x.profiles.length })), vault: vaultOk() }; });
  handle('ollama:profileSave', async (_e, p) => {
    const base = p && p.builtin ? harness.BUILTIN.find((b) => b.id === p.builtin) : null;
    if (p && p.builtin && !base) throw new Error('That built-in profile does not exist.');
    const clean = harness.validateProfile(base ? Object.assign({}, base, { id: p.id, name: p.name || base.name, cwd: p.cwd, builtin: base.id, custom: false, env: base.env.concat((p.env || []).filter((e) => !base.env.some((b) => b.key === e.key))) }) : Object.assign({}, p, { custom: true }));
    const st = profState(); const i = st.profiles.findIndex((x) => x.id === clean.id);
    for (const e of p.env || []) if (e.secret && typeof e.secretValue === 'string' && e.secretValue) setSecret(clean.id, e.key, e.secretValue);
    if (i >= 0) st.profiles[i] = Object.assign({}, st.profiles[i], clean); else st.profiles.push(clean);
    commit(st, (i >= 0 ? 'Changed ' : 'Added ') + clean.name); return { ok: true, id: clean.id };
  });
  handle('ollama:profileDelete', async (_e, id) => { const st = profState(); const p = st.profiles.find((x) => x.id === id); if (!p) throw new Error('That profile no longer exists.'); st.profiles = st.profiles.filter((x) => x.id !== id); commit(st, 'Deleted ' + p.name); return { ok: true }; });
  handle('ollama:profileRestore', async (_e, sid) => { const st = profState(); const snap = (st.snapshots || []).find((x) => x.id === sid); if (!snap) throw new Error('That snapshot no longer exists.'); st.profiles = JSON.parse(JSON.stringify(snap.profiles)); commit(st, 'Restored the snapshot from ' + snap.at); return { ok: true, count: st.profiles.length }; });
  handle('ollama:pick', async (e, kind) => {
    if (!electron.dialog) throw new Error('No file dialog is available here.');
    const r = await electron.dialog.showOpenDialog(electron.BrowserWindow ? electron.BrowserWindow.fromWebContents(e.sender) : undefined, kind === 'folder' ? { properties: ['openDirectory'] } : { properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Programs', extensions: ['exe', 'com'] }] : [] });
    return r.canceled ? { ok: true, cancelled: true } : { ok: true, path: r.filePaths[0] };
  });
  async function installedNames() { try { return ((await request('tags', null, { timeout: 2500 })).models || []).map((m) => String(m.name)); } catch { return null; } }
  async function fitFor(model) { try { const t = (await request('tags', null, { timeout: 2500 })).models || []; const m = t.find((x) => x.name === model || x.name === model + ':latest'); return m ? core.fitVerdict(m, sysFacts(), settings) : null; } catch { return null; } }
  handle('ollama:preflight', async (_e, a) => {
    const p = profState().profiles.find((x) => x.id === (a && a.id)); if (!p) throw new Error('Choose a saved profile.');
    if (!core.validModel(a.model)) throw new Error('Choose a model.');
    const installed = await installedNames(); if (!installed) return { ok: true, result: { ok: false, blockers: ['Ollama is not running, so the model cannot be checked. Start Ollama first.'], notes: [], preview: null } };
    return { ok: true, result: harness.preflight(p, { model: a.model, installed, fit: await fitFor(a.model), secrets: secretsFor(p.id), resolve: opts.which || harness.which }) };
  });
  handle('ollama:launch', async (e, a) => {
    const st = profState(); const p = st.profiles.find((x) => x.id === (a && a.id)); if (!p) throw new Error('Choose a saved profile.');
    if (!core.validModel(a.model)) throw new Error('Choose a model.');
    const installed = await installedNames(); if (!installed) throw new Error('Ollama is not running. Start Ollama first.');
    const pf = harness.preflight(p, { model: a.model, installed, fit: await fitFor(a.model), secrets: secretsFor(p.id), resolve: opts.which || harness.which });
    if (!pf.ok) return { ok: true, launched: false, blockers: pf.blockers };
    // Snapshot first; the launch records the model on the profile and is rolled back if it fails.
    const before = harness.snapshot(st.profiles, 'Before launching ' + p.name);
    st.snapshots = [before].concat(st.snapshots || []).slice(0, 30);
    p.lastModel = a.model; p.lastLaunch = new Date().toISOString(); writeJson(profFile(), st);
    send(e.sender, { kind: 'harness', type: 'starting', id: p.id });
    const r = await harness.launch(p, { model: a.model, exe: pf.exe, secrets: secretsFor(p.id), spawnImpl: opts.spawn, onEvent: (ev) => send(e.sender, Object.assign({ kind: 'harness', id: p.id }, ev)) });
    if (!r.ok) {
      const now = profState(); now.profiles = JSON.parse(JSON.stringify(before.profiles)); writeJson(profFile(), now);
      return { ok: true, launched: false, error: r.error, stage: r.stage, rolledBack: before.id };
    }
    return { ok: true, launched: true, pid: r.pid, readyAfterMs: r.readyAfterMs, snapshot: before.id };
  });

  handle('ollama:ps', async () => { const p = await request('ps'); return { ok: true, models: (p.models || []).map((m) => ({ name: m.name, size: m.size, sizeVram: m.size_vram, expires: m.expires_at, details: m.details || {} })) }; });
  handle('ollama:show', async (_e, model) => {
    if (!core.validModel(model)) throw new Error('That is not a valid model name.');
    const s = await request('show', { model });
    return { ok: true, model, capabilities: Array.isArray(s.capabilities) ? s.capabilities : null, details: s.details || {}, parameters: String(s.parameters || ''), template: String(s.template || '').slice(0, 20000), license: String(s.license || '').slice(0, 20000), modelInfo: s.model_info || {}, modified: s.modified_at || '' };
  });
  handle('ollama:delete', async (_e, model) => { if (!core.validModel(model)) throw new Error('That is not a valid model name.'); await request('delete', { model }); return { ok: true }; });
  handle('ollama:copy', async (_e, a) => {
    if (!a || !core.validModel(a.source) || !core.validModel(a.destination)) throw new Error('Both names must be valid model names.');
    await request('copy', { source: a.source, destination: a.destination }); return { ok: true };
  });
  handle('ollama:unload', async (_e, model) => { if (!core.validModel(model)) throw new Error('That is not a valid model name.'); await request('generate', { model, keep_alive: 0 }); return { ok: true }; });

  function stream(e, route, body, kind, onObj) {
    const id = String(nextId++);
    const ac = new AbortController();
    let failed = false;
    jobs.set(id, ac);
    const split = core.makeLineSplitter((o) => { if (o.error) throw new Error(o.error); onObj(id, o); });
    request(route, body, { timeout: 0, signal: ac.signal, onChunk: (c) => { try { split.push(c); } catch (err) { failed = true; ac.abort(); send(e.sender, { id, kind, type: 'error', error: err.message }); } } })
      .then(() => { split.end(); send(e.sender, { id, kind, type: 'done' }); })
      .catch((err) => { if (!failed) send(e.sender, { id, kind, type: ac.signal.aborted ? 'cancelled' : 'error', error: err.message }); })
      .finally(() => jobs.delete(id));
    return { ok: true, id };
  }
  handle('ollama:pull', async (e, model) => {
    if (!core.validModel(model)) throw new Error('That is not a valid model name.');
    return stream(e, 'pull', { model, stream: true }, 'pull', (id, o) => send(e.sender, { id, kind: 'pull', type: 'progress', model, status: String(o.status || ''), total: Number(o.total) || 0, completed: Number(o.completed) || 0, digest: String(o.digest || '') }));
  });
  handle('ollama:chat', async (e, req) => {
    const body = core.validateChat(req);
    return stream(e, 'chat', body, 'chat', (id, o) => send(e.sender, { id, kind: 'chat', type: o.done ? 'stats' : 'token', content: (o.message && typeof o.message.content === 'string') ? o.message.content : '', evalCount: o.eval_count, evalDuration: o.eval_duration, totalDuration: o.total_duration, doneReason: o.done_reason }));
  });
  handle('ollama:cancel', async (_e, id) => { const j = jobs.get(String(id)); if (j) j.abort(); return { ok: true, found: !!j }; });


  // Guided install: check, find, download, verify, install, start. Each phase is reported on
  // 'ollama:event' with kind 'install'; the run can be cancelled; nothing runs unless the SHA-256
  // matches GitHub's published digest and, on Windows, the Authenticode signature is valid and Ollama's.
  async function startOllama() {
    const exe = installedExe();
    if (!exe) return { ok: false, error: 'Ollama is not installed in its usual place on this computer.' };
    const args = path.basename(exe).toLowerCase() === 'ollama app.exe' ? [] : ['serve'];
    const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => { /* reported through the health check below */ });
    child.unref();
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 750));
      try { const v = await request('version', null, { timeout: 1500 }); return { ok: true, version: v.version }; } catch { /* keep waiting */ }
    }
    return { ok: false, error: 'Ollama was started but did not answer on 127.0.0.1:11434 within 15 seconds.' };
  }
  handle('ollama:install', async (e) => {
    if (process.platform !== 'win32') return { ok: false, error: 'The guided installer is for Windows. On this system, Get Ollama opens the official download page.' };
    if ([...jobs.keys()].some((k) => k.startsWith('install-'))) return { ok: false, error: 'An install is already running.' };
    const id = 'install-' + String(nextId++);
    const ac = new AbortController(); jobs.set(id, ac);
    const say = (phase, state, extra) => send(e.sender, Object.assign({ id, kind: 'install', type: 'phase', phase, state }, extra || {}));
    (async () => {
      let file = null;
      try {
        say('check', 'running');
        if (installedExe()) { say('check', 'done', { detail: 'Ollama is already installed.' }); say('start', 'running'); const r = await startOllama(); say('start', r.ok ? 'done' : 'failed', r.ok ? { detail: 'Ollama ' + r.version + ' answers.' } : { error: r.error }); send(e.sender, { id, kind: 'install', type: r.ok ? 'done' : 'error', error: r.error }); return; }
        const free = freeDisk(os.tmpdir());
        if (free != null && free < core.INSTALLER.minFreeBytes) throw new Error('Less than 4 GB is free, which is too little for Ollama and a first model.');
        say('check', 'done', { detail: free != null ? (free / 1024 ** 3).toFixed(0) + ' GB free.' : 'Free space could not be read.' });
        say('find', 'running');
        const pick = core.pickInstaller(await getJson(core.RELEASE_API, ac.signal));
        if (!pick.ok) throw new Error(pick.error);
        say('find', 'done', { detail: 'Ollama ' + pick.version + ', ' + (pick.size / 1024 ** 2).toFixed(0) + ' MB.' });
        say('download', 'running', { total: pick.size, completed: 0 });
        file = path.join(os.tmpdir(), 'mvl-OllamaSetup-' + crypto.randomBytes(6).toString('hex') + '.exe');
        const got = await download(pick.url, file, core.INSTALLER.maxBytes, ac.signal, (done, total) => send(e.sender, { id, kind: 'install', type: 'progress', phase: 'download', completed: done, total: total || pick.size }));
        say('download', 'done', { detail: (got.bytes / 1024 ** 2).toFixed(0) + ' MB downloaded.' });
        say('verify', 'running');
        if (got.sha256 !== pick.sha256) throw new Error('The SHA-256 of the download does not match the digest GitHub publishes, so it was deleted and nothing was installed.');
        const sig = await authenticode(file);
        if (!core.signatureOk(sig.status, sig.subject)) throw new Error(`The installer's signature is not a valid Ollama signature (status ${sig.status || 'unknown'}), so it was deleted and nothing was installed.`);
        say('verify', 'done', { detail: 'SHA-256 matches GitHub; signed by ' + (String(sig.subject).match(/CN=([^,]+)/) || ['', 'Ollama'])[1] + '.' });
        say('install', 'running');
        const code = await runInstaller(file, ac.signal);
        if (!installedExe()) throw new Error(`The installer finished (exit ${code}) but Ollama is not in its usual place.`);
        say('install', 'done', { detail: 'Installed for you, exit ' + code + '.' });
        say('start', 'running');
        const r = await startOllama();
        if (!r.ok) throw new Error(r.error);
        say('start', 'done', { detail: 'Ollama ' + r.version + ' answers on 127.0.0.1:11434.' });
        send(e.sender, { id, kind: 'install', type: 'done', version: r.version });
      } catch (err) {
        send(e.sender, { id, kind: 'install', type: ac.signal.aborted || err.cancelled ? 'cancelled' : 'error', error: err.message });
      } finally {
        jobs.delete(id);
        if (file) fs.promises.unlink(file).catch(() => { /* already gone */ });
      }
    })();
    return { ok: true, id };
  });
  handle('ollama:start', async () => startOllama());
  handle('ollama:openDownload', async () => { if (shell) await shell.openExternal(core.DOWNLOAD_PAGE); return { ok: !!shell, url: core.DOWNLOAD_PAGE }; });
}

module.exports = { register, ROUTES };
