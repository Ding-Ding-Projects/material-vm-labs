'use strict';
// Quick pack on a GitHub-hosted runner (feature remote-quick-pack). The engine is Material File
// Encryptor's, vendored at a pinned commit under src/vendor/remote-pack (scripts/sync-remote-pack.mjs):
// HUISRC1 encryption, 1.5 GB parts with a manifest, the temporary public repository, the pack
// workflow, the device-flow sign-in and the job store with resume, cancel and clean-up. This module
// only connects it to Material VM Labs: it finds gh, runs it without a shell, keeps the password
// seed in safeStorage, and exposes one allow-listed channel. Channel: remotepack:call (action, payload);
// events: remotepack:event.
const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const VENDOR = path.join(__dirname, '..', 'vendor', 'remote-pack', 'src');
const ACTIONS = ['signInStatus', 'signInStart', 'signInCancel', 'signInOpen', 'signOut', 'plan', 'start', 'cancel', 'retry', 'cleanUp', 'jobs', 'about', 'ghStatus'];
const MAX_OUTPUT = 4 * 1024 * 1024;

// gh on PATH, or in its usual install folders on Windows. Nothing is downloaded silently.
function findGh(env = process.env, platform = process.platform) {
  const names = platform === 'win32' ? ['gh.exe'] : ['gh'];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  if (platform === 'win32') dirs.push(path.join(env.ProgramFiles || 'C:\\Program Files', 'GitHub CLI'), path.join(env.LOCALAPPDATA || '', 'Programs', 'GitHub CLI'));
  for (const d of dirs) for (const n of names) { const f = path.join(d, n); try { if (fs.statSync(f).isFile()) return f; } catch { /* next */ } }
  return null;
}

function register(ipcMain, app, opts = {}) {
  const electron = opts.electron || require('electron');
  const { safeStorage, shell } = electron;
  const dataDirectory = opts.dataDirectory || app.getPath('userData');
  let ready = null; let sender = null;
  const emit = (data) => { try { if (sender && !sender.isDestroyed()) sender.send('remotepack:event', data); } catch { /* window gone */ } };
  const resolveTool = async (name) => { if (name !== 'gh') throw new Error('Unknown tool'); const f = (opts.findGh || findGh)(); if (!f) throw new Error('gh missing'); return f; };
  const runGh = async (args, { input = null, timeoutMs = 10 * 60 * 1000 } = {}) => {
    const exe = await resolveTool('gh').catch(() => null); if (!exe) return { code: 127, stdout: '', stderr: 'gh missing' };
    const { githubToolEnvironment } = await ready.signInModule;
    return new Promise((resolve) => {
      let out = '', err = '', settled = false, child;
      const done = (code) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, stdout: out, stderr: err }); };
      const timer = setTimeout(() => { try { child && child.kill(); } catch { /* gone */ } done(null); }, timeoutMs);
      try { child = (opts.spawn || spawn)(exe, args, { env: githubToolEnvironment(process.env), shell: false, windowsHide: true, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch { done(null); return; }
      child.stdout.on('data', (c) => { if (out.length < MAX_OUTPUT) out += c; }); child.stderr.on('data', (c) => { if (err.length < MAX_OUTPUT) err += c; });
      child.once('error', () => done(null)); child.once('close', (code) => done(code));
      if (input !== null) child.stdin.end(input);
    });
  };
  async function load() {
    if (ready) return ready;
    const imp = (p) => import(pathToFileURL(path.join(VENDOR, p)).href);
    ready = { signInModule: imp('main/split-storage/github-sign-in.js') };
    const [svc, gh, pw, si] = await Promise.all([imp('features/virtual-disks/remote-pack/service.js'), imp('features/virtual-disks/remote-pack/github.js'), imp('features/virtual-disks/remote-pack/password.js'), ready.signInModule]);
    const scopes = svc.REQUIRED_SCOPES.map((s) => s.scope);
    const signIn = si.createGithubSignIn({ resolveTool, openPage: (url) => (opts.openExternal || shell.openExternal)(url), scopes, requiredScopes: scopes, spawnProcess: opts.spawn || spawn });
    const service = svc.createRemotePackService({ dataDirectory, github: gh.createGithubClient({ run: runGh }), signIn, passwordSource: pw.createPasswordSource({ directory: path.join(dataDirectory, 'remote-pack'), safeStorage: opts.safeStorage || safeStorage }),
      emit: (data) => emit(data), freeBytes: async (folder) => { try { const s = await fs.promises.statfs(folder); return Number(s.bavail) * Number(s.bsize); } catch { return Infinity; } } });
    service.recover && service.recover().catch(() => {});
    Object.assign(ready, { svc, signIn, service, si });
    return ready;
  }
  const handlers = {
    async ghStatus() { const f = (opts.findGh || findGh)(); return f ? { present: true } : { present: false, reason: 'The GitHub CLI (gh) is not installed. Install it with winget install --id GitHub.cli, or from https://cli.github.com, then check again.' }; },
    async signInStatus() { return (await load()).signIn.status(); }, async signInStart() { return (await load()).signIn.start(); },
    async signInCancel() { return (await load()).signIn.cancel(); }, async signInOpen() { return (await load()).signIn.open(); },
    async signOut() { const r = await runGh(['auth', 'logout', '--hostname', 'github.com'], { input: 'y\n', timeoutMs: 30000 }); if (r.code !== 0) throw new Error('GitHub sign-out did not finish.'); return (await load()).signIn.status(); },
    async plan(p) { return (await load()).service.plan(p); }, async start(p) { return (await load()).service.start(p); },
    async cancel(p) { return (await load()).service.cancel(p.id); }, async retry(p) { return (await load()).service.retry(p.id); }, async cleanUp(p) { return (await load()).service.cleanUp(p.id); },
    async jobs() { return { jobs: await (await load()).service.jobs() }; },
    async about() { const r = await load(); return { scopes: r.svc.REQUIRED_SCOPES, stages: r.svc.STAGES.map((id) => ({ id, en: r.svc.STAGE_TEXT[id][0], yue: r.svc.STAGE_TEXT[id][1] })), devicePage: r.si.GITHUB_DEVICE_PAGE, partBytes: r.svc.PART_BYTES }; },
  };
  ipcMain.handle('remotepack:call', async (e, action, payload) => {
    if (!ACTIONS.includes(action)) return { ok: false, error: 'Unsupported remote pack request.' };
    sender = e.sender;
    try { return { ok: true, value: await handlers[action](payload && typeof payload === 'object' ? payload : {}) }; } catch (err) { return { ok: false, error: err.message }; }
  });
  return { handlers, load };
}

module.exports = { register, findGh, ACTIONS };
