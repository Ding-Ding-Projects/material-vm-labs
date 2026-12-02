'use strict';
// Minecraft server manager and world generator, main-process side. Every request passes the strict
// allowlist in minecraft-core.validateRequest before anything runs. Downloads come only from Mojang's
// and PaperMC's official hosts and are checked against the published SHA-1 or SHA-256 before use.
// Java runs through spawn with an argument array; console commands go to the server's stdin, never a shell.
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const net = require('net');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const core = require('./minecraft-core');

const bedrock = require('./minecraft-bedrock');
const BEDROCK_HOSTS = new Set(['net-secondary.web.minecraft-services.net','www.minecraft.net']);
const ALLOWED_HOSTS = new Set([...core.META_HOSTS, ...core.SERVER_HOSTS, ...core.PAPER_HOSTS]);

function get(url, { asStream, signal, maxBytes = 16 * 1024 * 1024, redirects = 0, hosts = ALLOWED_HOSTS } = {}) {
  return new Promise((resolve, reject) => {
    if (!core.hostIn(url, hosts)) return reject(new Error('That address is not one of the official download hosts.'));
    const req = https.get(url, { headers: { 'User-Agent': 'material-vm-labs', Accept: '*/*' }, timeout: 30000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) { res.resume(); return resolve(get(new URL(res.headers.location, url).href, { asStream, signal, maxBytes, hosts, redirects: redirects + 1 })); }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`${new URL(url).hostname} answered ${res.statusCode}.`)); }
      if (asStream) return resolve(res);
      const chunks = []; let size = 0;
      res.on('data', (c) => { size += c.length; if (size > maxBytes) { req.destroy(new Error('The answer was larger than expected.')); return; } chunks.push(c); });
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    if (signal) signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled.'), { cancelled: true })), { once: true });
    req.on('timeout', () => req.destroy(new Error('The download host did not answer in time.')));
    req.on('error', reject);
  });
}

async function walk(dir, base = dir) {
  const out = [];
  for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) out.push(...await walk(p, base)); else if (d.isFile()) out.push(path.relative(base, p));
  }
  return out;
}
function freeName(dir, name, ext) {
  for (let i = 0; i < 1000; i++) { const n = i ? `${name} (${i})${ext}` : `${name}${ext}`; if (!fs.existsSync(path.join(dir, n))) return n; }
  throw new Error('Could not find a free name in that folder.');
}
function freePort() { return new Promise((res, rej) => { const s = net.createServer(); s.unref(); s.on('error', rej); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    let out = '', err = '', done = false;
    const c = spawn(cmd, args, { windowsHide: true, cwd: opts.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    const t = setTimeout(() => { if (!done) c.kill(); }, opts.timeout || 15000);
    c.stdout.on('data', (d) => { if (out.length < 1e6) out += d; });
    c.stderr.on('data', (d) => { if (err.length < 1e6) err += d; });
    c.on('error', (e) => { done = true; clearTimeout(t); resolve({ code: -1, out, err: e.message, missing: e.code === 'ENOENT' }); });
    c.on('close', (code) => { done = true; clearTimeout(t); resolve({ code, out, err }); });
  });
}

function banner(r) { const lines = String(r.err + '\n' + r.out).split(/\r?\n/); return (lines.find((l) => /version "/.test(l)) || lines[0] || '').slice(0, 200); }
function javaCandidates() {
  const c = new Set();
  const exe = process.platform === 'win32' ? 'java.exe' : 'java';
  if (process.env.JAVA_HOME) c.add(path.join(process.env.JAVA_HOME, 'bin', exe));
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) if (dir) { const p = path.join(dir, exe); if (fs.existsSync(p)) c.add(p); }
  const roots = process.platform === 'win32'
    ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).flatMap((p) => ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'Amazon Corretto', 'BellSoft'].map((v) => path.join(p, v)))
    : ['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];
  for (const r of roots) {
    let list = []; try { list = fs.readdirSync(r); } catch { continue; }
    for (const d of list) for (const p of [path.join(r, d, 'bin', exe), path.join(r, d, 'Contents', 'Home', 'bin', exe)]) if (fs.existsSync(p)) c.add(p);
  }
  return [...c];
}

function register(ipcMain, app) {
  let shell = null, dialog = null, BrowserWindow = null;
  try { ({ shell, dialog, BrowserWindow } = require('electron')); } catch { /* tests run without Electron */ }
  const root = path.join(app.getPath('userData'), 'minecraft');
  const serversDir = path.join(root, 'servers');
  const cacheDir = path.join(root, 'cache');
  const running = new Map();
  const jobs = new Map();
  let javaCache = null;
  const send = (wc, d) => { try { if (!wc.isDestroyed()) wc.send('minecraft:event', d); } catch { /* window gone */ } };
  const sdir = (id) => path.join(serversDir, id);
  const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
  const meta = (id) => { const m = readJson(path.join(sdir(id), 'mvl-server.json')); if (!m) throw new Error('That server does not exist.'); return m; };
  const saveMeta = (m) => fs.writeFileSync(path.join(sdir(m.id), 'mvl-server.json'), JSON.stringify(m, null, 2));

  async function manifest(force) {
    const f = path.join(cacheDir, 'version-manifest.json');
    const cached = readJson(f);
    if (cached && !force && Date.now() - cached.fetchedAt < 60 * 60 * 1000) return { ...cached, stale: false, offline: false };
    try {
      const body = await get(core.MANIFEST_URL);
      const parsed = core.parseVersionManifest(body.toString('utf8'));
      const rec = { source: core.MANIFEST_URL, fetchedAt: Date.now(), sha256: core.digestHex(body, 'sha256'), ...parsed };
      await fsp.mkdir(cacheDir, { recursive: true }); await fsp.writeFile(f, JSON.stringify(rec));
      return { ...rec, stale: false, offline: false };
    } catch (err) {
      if (cached) return { ...cached, stale: true, offline: true, error: err.message };
      throw new Error(`The official version catalogue could not be read and nothing is cached yet: ${err.message}`);
    }
  }
  async function versionInfo(id) {
    const m = await manifest(false);
    const v = m.versions.find((x) => x.id === id);
    if (!v) throw new Error('That version is not in the official catalogue.');
    const f = path.join(cacheDir, 'meta', v.sha1 + '.json');
    let body = null; try { body = await fsp.readFile(f); } catch { /* fetch */ }
    if (!body) {
      body = await get(v.url);
      const check = core.verifyDigest(body, 'sha1', v.sha1);
      if (!check.ok) throw new Error(`The metadata for ${id} did not match its published SHA-1 (expected ${check.expected}, got ${check.actual}).`);
      await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, body);
    }
    return { ...core.parseVersionMeta(body.toString('utf8'), id), type: v.type, releaseTime: v.releaseTime };
  }
  async function javaList(force) {
    if (javaCache && !force) return javaCache;
    const out = [];
    for (const p of javaCandidates()) { const r = await run(p, ['-version'], { timeout: 8000 }); const major = core.parseJavaVersion(r.err + r.out); if (major) out.push({ path: p, major, banner: banner(r) }); }
    if (!out.length) { const r = await run(process.platform === 'win32' ? 'java.exe' : 'java', ['-version'], { timeout: 8000 }); const major = core.parseJavaVersion(r.err + r.out); if (major) out.push({ path: 'java', major, banner: banner(r) }); }
    javaCache = out; return out;
  }
  async function pickJava(m) {
    const list = await javaList(false);
    if (m.javaPath) { const j = list.find((x) => x.path === m.javaPath); if (j) return j; }
    const okList = list.filter((j) => !m.javaMajor || j.major >= m.javaMajor).sort((a, b) => a.major - b.major);
    return okList[0] || null;
  }

  async function download(e, url, dest, algo, expected, size, jobId, ac) {
    const tmp = dest + '.partial';
    const res = await get(url, { asStream: true, signal: ac.signal });
    const h = crypto.createHash(algo); let got = 0, last = 0;
    const out = fs.createWriteStream(tmp);
    try {
      for await (const c of res) {
        got += c.length; if (size && got > size) throw new Error('The download was larger than its published size.');
        h.update(c); if (!out.write(c)) await new Promise((r) => out.once('drain', r));
        if (Date.now() - last > 200) { last = Date.now(); send(e.sender, { jobId, kind: 'download', type: 'progress', received: got, total: size || 0 }); }
      }
      await new Promise((r, j) => out.end((err) => (err ? j(err) : r())));
      const actual = h.digest('hex');
      if (actual !== expected) throw new Error(`The server file did not match its published ${algo.toUpperCase()} (expected ${expected}, got ${actual}). It was not kept.`);
      await fsp.rename(tmp, dest);
      return { received: got, digest: actual };
    } catch (err) { out.destroy(); await fsp.rm(tmp, { force: true }); throw err; }
  }

  const h = {};
  h.openBedrockTerms = async () => { if (!shell) throw new Error('No external browser is available.'); await shell.openExternal(bedrock.page); return { ok: true }; };
  h.bedrockVersions = async () => {
    if (process.platform === 'linux') {
      const release = await fsp.readFile('/etc/os-release', 'utf8');
      const distro = /^ID=["']?([^"'\s]+)["']?$/m.exec(release)?.[1];
      const version = /^VERSION_ID=["']?(\d+)\.(\d+)/m.exec(release);
      if (distro !== 'ubuntu' || !version || Number(version[1]) * 100 + Number(version[2]) < 2204) {
        throw new Error('The official Linux Bedrock distribution requires Ubuntu 22.04 or newer.');
      }
    }
    const body = await get(bedrock.links, { hosts: BEDROCK_HOSTS });
    return { ok: true, versions: bedrock.parseCatalogue(body.toString('utf8')), source: bedrock.links };
  };
  h.bedrockCreate = async a => {
    const offered = (await h.bedrockVersions()).versions.find(row => row.version === a.version && row.channel === a.channel);
    if (!offered) throw new Error('The selected version is no longer offered for this platform. Refresh the catalogue.');
    const id = 'bedrock-' + crypto.randomBytes(8).toString('hex');
    const directory = sdir(id);
    await fsp.mkdir(serversDir, { recursive: true });
    await fsp.mkdir(directory);
    try {
      const bytes = await get(offered.source, { hosts: BEDROCK_HOSTS, maxBytes: bedrock.archiveLimit });
      const distribution = await bedrock.unpack(bytes, directory);
      const m = { id, name: a.name, flavour: 'bedrock', version: offered.version, channel: offered.channel,
        target: 'local', createdAt: new Date().toISOString(), termsAcceptedAt: new Date().toISOString(),
        distribution: { ...distribution, source: offered.source, platform: offered.platform } };
      saveMeta(m);
      return { ok: true, server: m };
    } catch (error) { await fsp.rm(directory, { recursive: true, force: true }); throw error; }
  };
  const players = require('./minecraft-players');
  h.operatorAction = async a => {
    const server = meta(a.id), active = running.get(a.id);
    if (!active || !active.child.stdin.writable) throw new Error('Start this managed server first.');
    const command = players.operatorCommand(server.flavour, a.action, a.player);
    await new Promise((resolve, reject) => active.child.stdin.write(command + '\n', error => error ? reject(error) : resolve()));
    return { ok: true, state: 'sent' };
  };
  h.readPlayers = async a => { meta(a.id); return { ok: true, ...(await players.read(sdir(a.id), a.group)) }; };
  h.changePlayer = async a => {
    meta(a.id);
    if (running.has(a.id) || starting.has(a.id)) throw new Error('Stop this server before changing its player files.');
    return { ok: true, ...(await players.change(sdir(a.id), a)) };
  };
  const ssh = require('./minecraft-ssh');
  h.sshHosts = async () => ({ ok: true, ids: (await ssh.profiles(app.getPath('userData'))).map(profile => profile.id) });
  h.sshService = async request => {
    if (meta(request.id).id !== request.id) throw new Error('Unknown server.');
    if (request.action === 'start' && !(await h.eula(request.id)).accepted) throw new Error('Accept the Minecraft EULA for this server first.');
    const profile = (await ssh.profiles(app.getPath('userData'))).find(row => row.id === request.profile);
    if (!profile) throw new Error('Select a registered SSH host.');
    return ssh.request(profile, request);
  };
  const plugins = require('./minecraft-plugins');
  const paperDirectory = id => {
    const record = meta(id);
    if (record.id !== id || record.flavour !== 'paper') throw new Error('Select a managed Paper server.');
    return sdir(id);
  };
  h.listPlugins = async id => ({ ok: true, names: await plugins.listPlugins(paperDirectory(id)) });
  h.importPlugin = async (id, event) => {
    const directory = paperDirectory(id);
    const choice = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Choose a trusted Paper plugin', filters: [{ name: 'Plugin archive', extensions: ['jar'] }], properties: ['openFile']
    });
    if (choice.canceled || !choice.filePaths.length) return { ok: false, cancelled: true, error: 'Import cancelled.' };
    if (running.has(id)) throw new Error('Stop the server before installing a plugin.');
    return { ok: true, plugin: await plugins.installPlugin(directory, choice.filePaths[0]) };
  };
  const applianceJobs = new Set();
  async function appliance(action, request, event) {
    const server = meta(request.id);
    if (server.flavour === 'bedrock') throw new Error('This appliance requires a Java or Paper server.');
    if (server.id !== request.id) throw new Error('The server record does not match the selected instance.');
    const options = {
      id: server.id, arch: request.arch || (process.arch === 'arm64' ? 'arm64' : 'amd64'), version: server.version,
      serverDirectory: sdir(server.id), userData: app.getPath('userData')
    };
    const modulePath = path.join(__dirname, 'minecraft-appliance.js');
    if (!fs.existsSync(modulePath)) throw new Error('The appliance component is unavailable in this build.');
    const service = require(modulePath);
    async function interfaces() {
      if (typeof service.listApplianceBindings !== 'function') return [];
      const inventory = await service.listApplianceBindings();
      if (!inventory.ok || !Array.isArray(inventory.bindings)) return [];
      return inventory.bindings
        .filter(item => item?.scope === 'lan' && typeof item.name === 'string' && item.name.length <= 200 && core.privateLanAddress(item.address))
        .map(({ name, address }) => ({ name, address }));
    }
    if (action === 'inspect') {
      const [inspected, available] = await Promise.all([service.inspectAppliance(options), interfaces()]);
      return { ...inspected, interfaces: available };
    }
    if (applianceJobs.has(server.id)) throw new Error('An appliance operation is already in progress for this server.');
    applianceJobs.add(server.id);
    try {
      if (!(await h.eula(server.id)).accepted) throw new Error('Accept the Minecraft EULA on the Overview tab first.');
      if (running.has(server.id) || starting.has(server.id)) throw new Error('Stop the local server before building its appliance.');
      if (action === 'export') {
        const choice = await dialog.showSaveDialog(BrowserWindow.fromWebContents(event.sender), {
          title: 'Export bootable server image', defaultPath: server.id + '-' + request.arch + '.img'
        });
        if (choice.canceled || !choice.filePath) return { ok: false, cancelled: true, error: 'Export cancelled.' };
        options.outputPath = choice.filePath;
        return await service.exportAppliance(options);
      }
      options.bindAddress = request.bindAddress || '127.0.0.1';
      if (options.bindAddress !== '127.0.0.1') {
        const available = await interfaces();
        if (!available.some(item => item.address === options.bindAddress)) {
          throw new Error('The selected LAN interface is no longer available. Check status and select it again.');
        }
      }
      return await service.hostAppliance(options);
    } finally {
      applianceJobs.delete(server.id);
    }
  }
  h.applianceInspect = (a, e) => appliance('inspect', a, e);
  h.applianceExport = (a, e) => appliance('export', a, e);
  h.applianceHost = (a, e) => appliance('host', a, e);
  h.versions = async (a) => { const m = await manifest(!!(a && a.refresh)); return { ok: true, latest: m.latest, versions: m.versions, fetchedAt: m.fetchedAt, stale: m.stale, offline: m.offline, error: m.error || '', source: m.source, count: m.versions.length }; };
  h.versionInfo = async (id) => ({ ok: true, ...(await versionInfo(id)) });
  h.paperVersions = async () => ({ ok: true, versions: core.parsePaperVersions((await get(core.PAPER_PROJECT_URL)).toString('utf8')), source: core.PAPER_PROJECT_URL });
  h.paperBuilds = async (v) => ({ ok: true, builds: core.parsePaperBuilds((await get(`${core.PAPER_PROJECT_URL}/versions/${encodeURIComponent(v)}/builds`)).toString('utf8')) });
  h.java = async () => ({ ok: true, runtimes: await javaList(true) });
  h.targets = async () => {
    const d = await run('docker', ['version', '--format', '{{.Server.Version}}'], { timeout: 6000 });
    const java = await javaList(false);
    let hosts = []; let hostError = '';
    try { hosts = await ssh.profiles(app.getPath('userData')); } catch (error) { hostError = error.message; }
    const sshDetail = hostError || (hosts.length ? hosts.length + ' registered hosts. Choose Remote services to check a registered instance.' : 'No pinned server-management hosts registered.');
    return { ok: true, targets: [
      { id: 'local', label: 'Local process', available: true, detail: java.length ? `Java found: ${java.map((j) => j.major).join(', ')}` : 'No Java runtime was found; servers cannot start until one is installed.' },
      { id: 'local-docker', label: 'Local Docker', available: d.code === 0, detail: d.code === 0 ? `Engine ${d.out.trim()}. Start an owned server from Overview using its matching local Eclipse Temurin runtime image.` : d.missing ? 'Docker is not installed or not on PATH.' : 'Docker is installed but its engine did not answer.' },
      { id: 'ssh', label: 'SSH process', available: hosts.length > 0, detail: sshDetail },
      { id: 'ssh-docker', label: 'SSH Docker', available: hosts.length > 0, detail: sshDetail },
    ] };
  };
  h.list = async () => {
    let ids = []; try { ids = await fsp.readdir(serversDir); } catch { /* none yet */ }
    const servers = [];
    for (const id of ids) { const m = readJson(path.join(sdir(id), 'mvl-server.json')); if (m) servers.push({ ...m, running: running.has(id), eula: m.flavour === 'bedrock' ? !!m.termsAcceptedAt : /^\s*eula\s*=\s*true\s*$/m.test(fs.existsSync(path.join(sdir(id), 'eula.txt')) ? fs.readFileSync(path.join(sdir(id), 'eula.txt'), 'utf8') : '') }); }
    return { ok: true, servers, root: serversDir };
  };
  h.create = async (a, e) => {
    let url, algo, expected, size, javaMajor = null, build = null;
    if (a.flavour === 'vanilla') {
      const info = await versionInfo(a.version);
      if (!info.server) throw new Error(info.reason);
      ({ url, sha1: expected, size } = info.server); algo = 'sha1'; javaMajor = info.javaMajor;
    } else {
      const builds = core.parsePaperBuilds((await get(`${core.PAPER_PROJECT_URL}/versions/${encodeURIComponent(a.version)}/builds`)).toString('utf8'));
      const b = builds.find((x) => x.id === a.build); if (!b) throw new Error('That Paper build is not in the official list.');
      ({ url, sha256: expected, size } = b); algo = 'sha256'; build = b.id;
      try { javaMajor = (await versionInfo(a.version)).javaMajor; } catch { /* Paper versions match vanilla ids; unknown stays unknown */ }
    }
    const id = (a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) || 'server') + '-' + crypto.randomBytes(3).toString('hex');
    await fsp.mkdir(sdir(id), { recursive: true });
    const jobId = 'dl-' + crypto.randomBytes(4).toString('hex'); const ac = new AbortController(); jobs.set(jobId, ac);
    send(e.sender, { jobId, kind: 'download', type: 'started', id, total: size || 0 });
    try {
      const r = await download(e, url, path.join(sdir(id), 'server.jar'), algo, expected, size, jobId, ac);
      const m = { id, name: a.name, flavour: a.flavour, version: a.version, build, javaMajor, jar: { source: url, algo, digest: r.digest, size: r.received }, memMb: 2048, javaPath: null, target: 'local', createdAt: new Date().toISOString() };
      saveMeta(m); send(e.sender, { jobId, kind: 'download', type: 'done', id });
      return { ok: true, server: m };
    } catch (err) { await fsp.rm(sdir(id), { recursive: true, force: true }); send(e.sender, { jobId, kind: 'download', type: err.cancelled ? 'cancelled' : 'error', error: err.message }); throw err; }
    finally { jobs.delete(jobId); }
  };
  h.remove = async (id) => { if (running.has(id)) throw new Error('Stop the server before removing it.'); meta(id); await fsp.rm(sdir(id), { recursive: true, force: true }); return { ok: true }; };
  h.readProperties = async (id) => {
    const m = meta(id); const f = path.join(sdir(id), 'server.properties');
    const exists = fs.existsSync(f);
    const doc = core.parseProperties(exists ? await fsp.readFile(f, 'latin1') : '');
    const values = core.propsToObject(doc); if ('rcon.password' in values) values['rcon.password'] = values['rcon.password'] ? '(set)' : '';
    const ex = readJson(path.join(sdir(id), 'extracted.json'));
    return { ok: true, exists, values, descriptors: m.flavour === 'bedrock' ? bedrock.settings : core.PROPERTY_DESCRIPTORS, presets: ex ? ex.presets : null, version: m.version, running: running.has(id) };
  };
  h.writeProperties = async (a) => {
    meta(a.id); const f = path.join(sdir(a.id), 'server.properties');
    const before = fs.existsSync(f) ? await fsp.readFile(f, 'latin1') : '';
    const doc = core.parseProperties(before);
    for (const [k, v] of Object.entries(a.changes)) { if (k === 'rcon.password' && v === '(set)') continue; core.setProperty(doc, k, v); }
    if (before) await fsp.writeFile(f + '.previous', before, 'latin1');
    await fsp.writeFile(f + '.tmp', core.serializeProperties(doc), 'latin1'); await fsp.rename(f + '.tmp', f);
    return { ok: true, changed: Object.keys(a.changes).length, appliesAfterRestart: running.has(a.id), backup: before ? 'server.properties.previous' : null };
  };
  h.eula = async (id) => { const m = meta(id); if (m.flavour === 'bedrock') return { ok: true, accepted: !!m.termsAcceptedAt, url: bedrock.page }; const f = path.join(sdir(id), 'eula.txt'); const t = fs.existsSync(f) ? await fsp.readFile(f, 'utf8') : ''; return { ok: true, accepted: /^\s*eula\s*=\s*true\s*$/m.test(t), url: core.EULA_URL }; };
  h.acceptEula = async (a) => { const m = meta(a.id); if (m.flavour === 'bedrock') throw new Error('Bedrock terms are reviewed when creating the instance.'); await fsp.writeFile(path.join(sdir(a.id), 'eula.txt'), `#Accepted by the person using this computer in Material VM Labs on ${new Date().toISOString()}\n#${core.EULA_URL}\neula=true\n`); return { ok: true, accepted: true }; };
  h.setRuntime = async (a) => {
    const m = meta(a.id);
    if (a.javaPath) { const list = await javaList(false); if (!list.some((j) => j.path === a.javaPath)) throw new Error('Pick one of the detected Java runtimes.'); }
    Object.assign(m, { javaPath: a.javaPath || null, memMb: a.memMb }); saveMeta(m); return { ok: true, server: m };
  };
  const starting = new Set(), restarts = new Map();
  function cancelRestart(id) {
    const record = restarts.get(id);
    if (record) clearTimeout(record.timer);
    restarts.delete(id);
  }
  h.processStatus = async id => {
    meta(id);
    const st = running.get(id);
    if (!st) return { ok: true, state: 'stopped' };
    const result = { ok: true, state: 'process active', pid: st.child.pid, startedAt: st.startedAt,
      scheduledAt: restarts.get(id)?.at, target: st.container ? 'local-docker' : 'local', measuredAt: Date.now() };
    if (st.container) result.note = 'The attached Docker client is separate from the server process. Container resource readings are unavailable.';
    else {
      try { Object.assign(result, await require('./minecraft-process-sample').sampleProcess(st.child.pid, run)); }
      catch (error) { result.note = error.message; }
    }
    if (running.get(id) !== st) throw new Error('The server changed while reading its process.');
    return result;
  };
  h.restartServer = async (id, event) => {
    const st = running.get(id);
    if (!st || st.restarting) throw new Error('The server is stopped or a restart is already underway.');
    st.restarting = true;
    try {
      const stopped = await h.stop(id);
      if (!stopped.ok || st.child.exitCode !== 0) throw new Error('The server did not stop normally. It has not been relaunched.');
      return await launchServer(id, event, st.container);
    } finally { st.restarting = false; }
  };
  h.setRestart = async (request, event) => {
    const st = running.get(request.id);
    cancelRestart(request.id);
    if (!request.minutes) return { ok: true, state: 'cancelled' };
    if (!st) throw new Error('Start the managed server before scheduling a restart.');
    const at = Date.now() + request.minutes * 60000;
    const timer = setTimeout(async () => {
      restarts.delete(request.id);
      if (running.get(request.id) !== st) return;
      try { await h.restartServer(request.id, event); }
      catch (error) { send(event.sender, { kind: 'state', id: request.id, state: 'failed', error: error.message }); }
    }, request.minutes * 60000);
    timer.unref(); restarts.set(request.id, { timer, at });
    return { ok: true, at };
  };
  h.start = (id, event) => launchServer(id, event, false);
  h.startContainer = (id, event) => launchServer(id, event, true);
  async function launchServer(id, event, container) {
    if (running.has(id) || starting.has(id) || applianceJobs.has(id)) throw new Error('This server is already active.');
    starting.add(id);
    try { return await launch(id, event, container); }
    finally { starting.delete(id); }
  }
  async function launch(id, e, container) {
    const m = meta(id);
    if (!(await h.eula(id)).accepted) throw new Error('Accept the Minecraft EULA on the Overview tab first.');
    let j, executable, args, address;
    if (m.flavour === 'bedrock') {
      if (container) throw new Error('The installed native Bedrock distribution cannot be started inside this Java runtime container.');
      if (m.distribution.platform !== process.platform) throw new Error('The distribution is for a different operating system.');
      executable = path.join(sdir(id), process.platform === 'win32' ? 'bedrock_server.exe' : 'bedrock_server');
      args = [];
    } else if (container) {
      const props = await h.readProperties(id);
      const { containerLaunch } = require('./minecraft-container');
      const spec = await containerLaunch({ server: m, directory: sdir(id), port: Number(props.values['server-port'] || 25565), run });
      ({ java: j, executable, args, address } = spec);
    } else {
      j = await pickJava(m);
      if (!j || (m.javaMajor && j.major < m.javaMajor)) throw new Error('Choose a compatible detected Java runtime for this server.');
      executable = j.path;
      args = [`-Xms${Math.min(1024, m.memMb)}M`, `-Xmx${m.memMb}M`, '-jar', 'server.jar', 'nogui'];
    }
    const child = spawn(executable, args, { cwd: sdir(id), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: m.flavour === 'bedrock' && process.platform === 'linux' ? { ...process.env, LD_LIBRARY_PATH: sdir(id) } : process.env });
    const st = { child, startedAt: Date.now(), java: j, container, buf: '' };
    running.set(id, st);
    const line = (stream) => (d) => { st.buf += d.toString('utf8'); const parts = st.buf.split(/\r?\n/); st.buf = parts.pop(); for (const l of parts) send(e.sender, { kind: 'console', id, stream, line: l.slice(0, 4000) }); };
    child.stdout.on('data', line('out')); child.stderr.on('data', line('err'));
    child.on('error', err => { running.delete(id); send(e.sender, { kind: 'state', id, state: 'failed', error: err.message }); });
    child.on('exit', (code, sig) => { cancelRestart(id); running.delete(id); send(e.sender, { kind: 'state', id, state: 'stopped', code, signal: sig }); });
    send(e.sender, { kind: 'state', id, state: 'starting', pid: child.pid, java: j });
    return { ok: true, pid: child.pid, java: j, address, native: m.flavour === 'bedrock' };
  }
  const waitExit = (st, ms) => new Promise((r) => { if (st.child.exitCode != null) return r(true); const t = setTimeout(() => r(false), ms); st.child.once('exit', () => { clearTimeout(t); r(true); }); });
  h.stop = async (id) => { cancelRestart(id); const st = running.get(id); if (!st) return { ok: true, wasRunning: false }; st.child.stdin.write('stop\n'); const done = await waitExit(st, 60000); return { ok: done, stopped: done, error: done ? '' : 'The server did not stop within 60 seconds. You can force it to stop.' }; };
  h.kill = async (id) => { const st = running.get(id); if (!st) return { ok: true, wasRunning: false }; if (st.container) throw new Error('Use Stop to shut down the container through its server console.'); st.child.kill(); const done = await waitExit(st, 10000); return { ok: done, stopped: done }; };
  h.command = async (a) => { const st = running.get(a.id); if (!st) throw new Error('The server is not running.'); st.child.stdin.write(a.command.replace(/^\//, '') + '\n'); return { ok: true }; };
  h.backup = async (id) => {
    if (running.has(id)) throw new Error('Stop the server before making a backup, so the world files are complete.');
    const record = meta(id);
    const props = core.propsToObject(core.parseProperties(fs.existsSync(path.join(sdir(id), 'server.properties')) ? fs.readFileSync(path.join(sdir(id), 'server.properties'), 'latin1') : ''));
    const level = props['level-name'] || (record.flavour === 'bedrock' ? 'Bedrock level' : 'world');
    if (!core.validName(level)) throw new Error('The configured world folder is not a single safe directory name.');
    const wdir = record.flavour === 'bedrock' ? path.join(sdir(id), 'worlds', level) : path.join(sdir(id), level);
    if (!fs.existsSync(wdir)) throw new Error(`There is no world folder "${level}" yet. Start the server once to create it.`);
    const files = []; for (const rel of await walk(wdir)) files.push({ name: `${level}/${rel.split(path.sep).join('/')}`, data: await fsp.readFile(path.join(wdir, rel)) });
    const zip = core.createZip(files); const bdir = path.join(sdir(id), 'backups'); await fsp.mkdir(bdir, { recursive: true });
    const name = freeName(bdir, `${level}-${new Date().toISOString().replace(/[:.]/g, '-')}`, '.zip');
    await fsp.writeFile(path.join(bdir, name + '.partial'), zip);
    const back = await fsp.readFile(path.join(bdir, name + '.partial')); for (const en of core.listZip(back)) core.readZipEntry(back, en);
    await fsp.rename(path.join(bdir, name + '.partial'), path.join(bdir, name));
    return { ok: true, file: path.join(bdir, name), files: files.length, bytes: zip.length };
  };
  h.openFolder = async (id) => { meta(id); if (shell) await shell.openPath(sdir(id)); return { ok: !!shell }; };
  h.openEula = async () => { if (shell) await shell.openExternal(core.EULA_URL); return { ok: !!shell, url: core.EULA_URL }; };
  h.browse = async (_a, e) => {
    if (!dialog) return { ok: false, error: 'No folder picker is available here.' };
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openDirectory', 'createDirectory'], title: 'Choose where to save the world' });
    return { ok: !r.canceled, path: r.canceled ? null : r.filePaths[0] };
  };

  function innerJar(outer) {
    const entries = core.listZip(outer);
    const list = entries.find((x) => x.name === 'META-INF/versions.list');
    if (!list) return { jar: outer, entries };
    const line = core.readZipEntry(outer, list).toString('utf8').trim().split(/\r?\n/)[0].split('\t');
    const inner = entries.find((x) => x.name === 'META-INF/versions/' + line[2]);
    if (!inner) throw new Error('The server jar lists an inner jar that is missing.');
    const jar = core.readZipEntry(outer, inner);
    return { jar, entries: core.listZip(jar), outerEntries: entries };
  }
  const stems = (entries, dir) => entries.filter((x) => x.name.startsWith(dir) && x.name.endsWith('.json') && !x.name.slice(dir.length).includes('/')).map((x) => 'minecraft:' + x.name.slice(dir.length, -5)).sort();
  function jarJson(jar, entries, name) { const en = entries.find((x) => x.name === name); return en ? JSON.parse(core.readZipEntry(jar, en).toString('utf8')) : null; }

  h.extract = async (id) => {
    const m = meta(id);
    if (m.flavour !== 'vanilla') throw new Error('Extraction reads the vanilla server jar. Create a vanilla server of the same version to use the world generator.');
    const j = await pickJava(m); if (!j) throw new Error('Extraction runs the data generator inside the server jar, which needs Java. No suitable Java was found.');
    const outDir = path.join(sdir(id), 'extract');
    await fsp.rm(outDir, { recursive: true, force: true }); await fsp.mkdir(outDir, { recursive: true });
    const r = await run(j.path, ['-DbundlerMainClass=net.minecraft.data.Main', '-jar', path.join(sdir(id), 'server.jar'), '--reports', '--output', path.join(outDir, 'generated')], { cwd: outDir, timeout: 5 * 60 * 1000 });
    const rep = path.join(outDir, 'generated', 'reports');
    const commands = readJson(path.join(rep, 'commands.json')); const registries = readJson(path.join(rep, 'registries.json'));
    const { jar, entries, outerEntries } = innerJar(await fsp.readFile(path.join(sdir(id), 'server.jar')));
    const vj = jarJson(jar, entries, 'version.json') || (outerEntries && jarJson(await fsp.readFile(path.join(sdir(id), 'server.jar')), outerEntries, 'version.json'));
    const w = 'data/minecraft/worldgen/';
    const ex = {
      version: m.version, extractedAt: new Date().toISOString(), jarDigest: m.jar.digest,
      reportsOk: !!(commands && registries), reportsError: commands && registries ? '' : `The data generator did not write its reports (exit ${r.code}). ${String(r.err).slice(0, 400)}`,
      packFormat: vj ? core.packFormatFromVersionJson(vj) : null,
      presets: stems(entries, w + 'world_preset/'), flatPresets: stems(entries, w + 'flat_level_generator_preset/'),
      biomes: stems(entries, w + 'biome/'), structureSets: stems(entries, w + 'structure_set/'),
      noiseSettings: stems(entries, w + 'noise_settings/'), dimensionTypes: stems(entries, 'data/minecraft/dimension_type/'),
      blocks: registries ? core.registryEntries(registries, 'minecraft:block') : [], gamerules: commands ? core.gameRulesFromCommands(commands) : [],
    };
    ex.dataDriven = ex.presets.length > 0;
    if (!ex.dataDriven) ex.dataDrivenReason = 'This version predates data-driven world presets, so only seed, level type and structures apply.';
    await fsp.writeFile(path.join(sdir(id), 'extracted.json'), JSON.stringify(ex));
    return { ok: true, extracted: ex };
  };

  h.generate = async (a, e) => {
    const m = meta(a.id);
    const ex = readJson(path.join(sdir(a.id), 'extracted.json'));
    if (!ex) throw new Error('Extract this version\'s settings first.');
    if (!ex.presets.includes(a.preset) && ex.dataDriven) throw new Error('Pick a preset read from this version.');
    if (a.flat) { for (const l of a.flat.layers) if (!ex.blocks.includes(l.block)) throw new Error(`${l.block} is not a block in ${m.version}.`); if (!ex.biomes.includes(a.flat.biome)) throw new Error('Pick a biome from this version.'); for (const s of a.flat.structures) if (!ex.structureSets.includes(s)) throw new Error(`${s} is not a structure set in ${m.version}.`); }
    if (a.singleBiome && !ex.biomes.includes(a.singleBiome)) throw new Error('Pick a biome from this version.');
    const rules = new Map(ex.gamerules.map((g) => [g.name, g]));
    for (const [k, v] of Object.entries(a.gamerules)) { const g = rules.get(k); if (!g || g.type === 'unknown' || (g.type === 'bool') !== (typeof v === 'boolean')) throw new Error(`Game rule ${k} does not match this version.`); }
    if (!fs.existsSync(a.dest) || !fs.statSync(a.dest).isDirectory()) throw new Error('The destination folder does not exist.');
    const j = await pickJava(m); if (!j) throw new Error('Generating a world runs the server, which needs Java. No suitable Java was found.');

    const jobId = 'gen-' + crypto.randomBytes(4).toString('hex'); const ac = new AbortController(); jobs.set(jobId, ac);
    const say = (o) => send(e.sender, { jobId, kind: 'generate', ...o });
    const stage = path.join(root, 'staging', jobId);
    let child = null;
    (async () => {
      try {
        say({ type: 'step', step: 'Preparing a private staging server' });
        await fsp.mkdir(path.join(stage, 'world', 'datapacks'), { recursive: true });
        await fsp.copyFile(path.join(sdir(a.id), 'server.jar'), path.join(stage, 'server.jar'));
        await fsp.writeFile(path.join(stage, 'eula.txt'), `#Accepted by the person using this computer in Material VM Labs on ${new Date().toISOString()} for world generation\n#${core.EULA_URL}\neula=true\n`);
        const { jar, entries } = innerJar(await fsp.readFile(path.join(stage, 'server.jar')));
        const presetFile = `data/minecraft/worldgen/world_preset/${a.preset.split(':')[1]}.json`;
        const pack = core.buildWorldPack({ preset: a.preset, flat: a.flat, singleBiome: a.singleBiome, noise: a.noise, packFormat: ex.packFormat, vanillaPreset: jarJson(jar, entries, presetFile), vanillaNoise: jarJson(jar, entries, 'data/minecraft/worldgen/noise_settings/overworld.json') });
        for (const [rel, text] of Object.entries(pack.files)) { const f = path.join(stage, 'world', 'datapacks', 'materialvmlabs', ...rel.split('/')); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, text); }
        const port = await freePort();
        const doc = core.parseProperties('');
        for (const [k, v] of Object.entries({ 'level-name': 'world', 'level-seed': a.seed, 'level-type': pack.levelType, 'generate-structures': a.structures, difficulty: a.difficulty, gamemode: a.gamemode, hardcore: a.hardcore, 'server-ip': '127.0.0.1', 'server-port': port, 'online-mode': true, 'enable-rcon': false, 'enable-query': false, 'max-players': 1, 'spawn-protection': 0, 'white-list': true })) core.setProperty(doc, k, String(v));
        await fsp.writeFile(path.join(stage, 'server.properties'), core.serializeProperties(doc), 'latin1');

        say({ type: 'step', step: 'Starting the staging server' });
        child = spawn(j.path, ['-Xms1024M', `-Xmx${m.memMb}M`, '-jar', 'server.jar', 'nogui'], { cwd: stage, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
        const waiters = []; let buf = '', exited = false;
        child.on('error', error => { exited = true; for (const w of waiters.splice(0)) w.reject(error); });
        child.on('exit', () => { exited = true; for (const w of waiters.splice(0)) w.reject(new Error('The staging server stopped unexpectedly.')); });
        child.stdout.on('data', (d) => { buf += d; const parts = buf.split(/\r?\n/); buf = parts.pop(); for (const l of parts) { say({ type: 'console', line: l.slice(0, 2000) }); for (const w of waiters.slice()) if (w.rx.test(l)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(l); } } });
        const waitFor = (rx, ms) => new Promise((resolve, reject) => {
          const abort = () => waiter.reject(Object.assign(new Error('Cancelled.'), { cancelled: true }));
          const settle = (callback, result) => {
            clearTimeout(timer);
            ac.signal.removeEventListener('abort', abort);
            const index = waiters.indexOf(waiter);
            if (index >= 0) waiters.splice(index, 1);
            callback(result);
          };
          const waiter = { rx, resolve: result => settle(resolve, result), reject: error => settle(reject, error) };
          const timer = setTimeout(() => waiter.reject(new Error('The staging server did not answer in time.')), ms);
          waiters.push(waiter);
          ac.signal.addEventListener('abort', abort, { once: true });
          if (ac.signal.aborted) abort();
          else if (exited) waiter.reject(new Error('The staging server has already stopped.'));
        });
        const cmd = (c) => { if (!exited) child.stdin.write(c + '\n'); };
        await waitFor(/Done \(/, 10 * 60 * 1000);
        for (const [k, v] of Object.entries(a.gamerules)) cmd(`gamerule ${k} ${v}`);
        const cxb = (a.area.cx + a.area.w / 2) * 16, czb = (a.area.cz + a.area.d / 2) * 16;
        if (a.borderFollows) { cmd(`worldborder center ${cxb} ${czb}`); cmd(`worldborder set ${Math.max(a.area.w, a.area.d) * 16}`); }
        if (a.spawn) cmd(`setworldspawn ${a.spawn.x} ~ ${a.spawn.z}`);
        const batches = core.planForceload(a.area);
        const settle = Math.max(1000, Math.min(60000, Number(a.settleMs) || 4000));
        for (let i = 0; i < batches.length; i++) {
          if (ac.signal.aborted) throw Object.assign(new Error('Cancelled.'), { cancelled: true });
          cmd(batches[i].command);
          await waitFor(/Marked|force ?loaded|forceload/i, 60000);
          await new Promise((r) => setTimeout(r, settle));
          cmd('forceload remove all');
          say({ type: 'progress', batch: i + 1, batches: batches.length, chunks: batches[i].chunks });
        }
        say({ type: 'step', step: 'Saving and stopping the staging server' });
        const saved = waitFor(/Saved the game|Saved the world/i, 5 * 60 * 1000);
        cmd('save-all flush');
        await saved;
        if (exited) throw new Error('The staging server exited before the stop request.');
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            child.kill();
            reject(new Error('Staging server shutdown timed out. Its workspace has been kept.'));
          }, 120000);
          child.once('exit', (code, signal) => {
            clearTimeout(timer);
            if (code === 0 && !signal) resolve();
            else reject(new Error('Staging server shutdown was unsuccessful. Its workspace has been kept.'));
          });
          cmd('stop');
        });
        if (ac.signal.aborted) throw Object.assign(new Error('Cancelled.'), { cancelled: true });
        say({ type: 'step', step: 'Writing and verifying the world' });
        const { exportWorld } = require('./minecraft-world-export');
        const receipt = await exportWorld({ worldRoot: path.join(stage, 'world'), destination: a.dest,
          worldName: a.worldName, format: a.output, area: a.area });
        await fsp.rm(stage, { recursive: true, force: true });
        say({ type: 'done', ...receipt, levelType: pack.levelType });
      } catch (err) {
        if (child && child.exitCode == null) { try { child.stdin.write('stop\n'); } catch { /* closed */ } setTimeout(() => { if (child.exitCode == null) child.kill(); }, 30000); }
        say({ type: err.cancelled ? 'cancelled' : 'error', error: err.message, staging: stage });
      } finally { jobs.delete(jobId); }
    })();
    return { ok: true, jobId, batches: core.planForceload(a.area).length };
  };
  h.cancel = async (jobId) => { const j = jobs.get(jobId); if (j) j.abort(); return { ok: true, found: !!j }; };

  for (const action of Object.keys(core.ALLOWED)) {
    const ch = 'minecraft:' + action;
    ipcMain.removeHandler(ch);
    ipcMain.handle(ch, async (e, arg) => {
      try { core.validateRequest(action, arg); return await h[action](arg, e); }
      catch (err) { return { ok: false, error: err.message, cancelled: !!err.cancelled }; }
    });
  }
  app.on('before-quit', () => { for (const st of running.values()) { try { st.child.stdin.write('stop\n'); } catch { /* closed */ } } });
}

module.exports = { register };
