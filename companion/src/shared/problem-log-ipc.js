'use strict';
// Private problem log repository: the main-process side (feature private-problem-log). The rules live
// in problem-log-core.js; this module keeps the state file, finds gh, runs it without a shell, offers
// the assisted GitHub CLI sign-in (device approval in the official browser page) and sends at most
// once an hour. Channel: problemlog:call (action, payload). Only one sender runs at a time, and the
// state is kept in <user data>/problem-log/state.json so the queue survives restarts.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const core = require('./problem-log-core');
const { findGh } = require('./remote-pack-ipc');

const ACTIONS = ['status', 'record', 'ghStatus', 'signInStatus', 'signInStart', 'signInCancel', 'signInOpen', 'createRepo', 'verifyRepo', 'setEnabled', 'setAutoSend', 'preview', 'sendNow', 'resume', 'clear'];
const SIGN_IN = path.join(__dirname, '..', 'vendor', 'remote-pack', 'src', 'main', 'split-storage', 'github-sign-in.js');
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const MAX_OUTPUT = 4 * 1024 * 1024;

function register(ipcMain, app, opts = {}) {
  const electron = opts.electron || (() => { try { return require('electron'); } catch { return {}; } })();
  const dir = path.join(opts.dataDirectory || app.getPath('userData'), 'problem-log');
  const file = path.join(dir, 'state.json');
  const now = opts.now || Date.now;
  const version = String((app && app.getVersion && app.getVersion()) || '');
  let state = load();
  let sending = null, signIn = null, timer = null;

  function load() { try { return core.normalise(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch { return core.emptyState(); } }
  function save() {
    try { fs.mkdirSync(dir, { recursive: true }); const tmp = file + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(state, null, 2)); fs.renameSync(tmp, file); } catch { /* the queue lasts in memory until the next save works */ }
  }
  const ghPath = () => (opts.findGh || findGh)();
  function gh(args, { input = null, timeoutMs = 120000 } = {}) {
    const exe = ghPath(); if (!exe) return Promise.resolve({ code: 127, stdout: '', stderr: 'gh missing' });
    return new Promise((resolve) => {
      let out = '', err = '', done = false, child;
      const end = (code) => { if (done) return; done = true; clearTimeout(t); resolve({ code, stdout: out, stderr: err }); };
      const t = setTimeout(() => { try { child && child.kill(); } catch { /* gone */ } end(null); }, timeoutMs);
      try { child = (opts.spawn || spawn)(exe, args, { shell: false, windowsHide: true, env: Object.assign({}, process.env, { GH_PROMPT_DISABLED: '1', NO_COLOR: '1' }), stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch { end(null); return; }
      child.stdout.on('data', (c) => { if (out.length < MAX_OUTPUT) out += c; }); child.stderr.on('data', (c) => { if (err.length < MAX_OUTPUT) err += c; });
      child.once('error', () => end(null)); child.once('close', (code) => end(code));
      if (input !== null) child.stdin.end(input);
    });
  }
  async function signInService() {
    if (signIn) return signIn;
    const si = await import(pathToFileURL(SIGN_IN).href);
    signIn = si.createGithubSignIn({
      resolveTool: async (n) => { if (n !== 'gh') throw new Error('Unknown tool'); const f = ghPath(); if (!f) throw new Error('gh missing'); return f; },
      openPage: (url) => (opts.openExternal || (electron.shell && electron.shell.openExternal))(url), scopes: ['repo'], requiredScopes: ['repo'], spawnProcess: opts.spawn || spawn
    });
    return signIn;
  }
  const json = (r) => { try { return JSON.parse(r.stdout); } catch { return null; } };

  async function useRepo(owner, repo) {
    const u = json(await gh(['api', 'user'])); if (!u || !u.id) throw new Error('Sign in to GitHub first.');
    const rr = await gh(['api', `repos/${owner}/${repo}`]);
    const r = json(rr); if (rr.code !== 0 || !r || !r.id) throw new Error(`${owner}/${repo} cannot be read with this account.`);
    if (r.private !== true) throw new Error(`${owner}/${repo} is public. The problem log only ever goes to a private repository, and the app never changes visibility.`);
    if (!r.permissions || !r.permissions.push) throw new Error(`This account cannot write to ${owner}/${repo}.`);
    if (Number(r.owner.id) !== Number(u.id) && r.owner.type !== 'Organization') throw new Error(`${owner}/${repo} belongs to someone else.`);
    state.destination = { owner: r.owner.login, repo: r.name, ownerId: Number(r.owner.id), repoId: Number(r.id), account: u.login, accountId: Number(u.id) };
    state.paused = ''; save();
    return core.summary(state);
  }

  async function sendNow(manual) {
    if (sending) return sending;
    sending = (async () => {
      try { const r = await core.send(state, gh, { now: now(), makeId: () => crypto.randomUUID(), manual }); save(); return Object.assign({ summary: core.summary(state) }, { sent: r.sent, reason: r.reason || '', path: r.path || '' }); }
      catch (e) { save(); return { sent: false, reason: 'The send stopped: ' + String(e && e.message || e).slice(0, 200), summary: core.summary(state) }; }
      finally { sending = null; }
    })();
    return sending;
  }
  function schedule() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => { if (!core.blocked(state, now())) sendNow(false); }, opts.tickMs || 5 * 60 * 1000);
    if (timer.unref) timer.unref();
  }

  const handlers = {
    async status() { return core.summary(state); },
    async record(p) { core.record(state, { category: p.category, code: p.code, message: p.message, version }, now()); if (state.enabled) save(); return { queued: state.enabled }; },
    async ghStatus() { return ghPath() ? { present: true } : { present: false, reason: 'The GitHub CLI (gh) is not installed. Install it with winget install --id GitHub.cli, or from https://cli.github.com, then check again.' }; },
    async signInStatus() { return (await signInService()).status(); },
    async signInStart() { return (await signInService()).start(); },
    async signInCancel() { return (await signInService()).cancel(); },
    async signInOpen() { return (await signInService()).open(); },
    async createRepo(p) {
      const name = String(p.name || ''); if (!REPO.test(name)) throw new Error('Use letters, digits, dots, dashes or underscores for the repository name.');
      const u = json(await gh(['api', 'user'])); if (!u || !u.login) throw new Error('Sign in to GitHub first.');
      const r = await gh(['repo', 'create', `${u.login}/${name}`, '--private', '--description', 'Grouped problem reports from Material VM Labs', '--disable-wiki']);
      if (r.code !== 0) throw new Error('GitHub did not create the repository: ' + core.clean(r.stderr).slice(0, 160));
      return useRepo(u.login, name);
    },
    async verifyRepo(p) {
      const [owner, repo] = String(p.fullName || '').split('/');
      if (!NAME.test(owner || '') || !REPO.test(repo || '')) throw new Error('Type the repository as owner/name.');
      return useRepo(owner, repo);
    },
    async setEnabled(p) { state.enabled = !!p.on; if (!state.enabled) state.autoSend = false; save(); return core.summary(state); },
    async setAutoSend(p) { if (p.on && !state.destination) throw new Error('Choose a private repository first.'); state.autoSend = !!p.on && state.enabled; save(); return core.summary(state); },
    async preview() { const b = core.preview(state, now(), () => 'next'); return b ? { path: state.destination ? `${state.destination.owner}/${state.destination.repo}/${core.batchPath(b)}` : core.batchPath(b), text: JSON.stringify(b, null, 2) } : { path: '', text: '' }; },
    async sendNow() { return sendNow(true); },
    async resume() { state.paused = ''; state.nextAttempt = null; save(); return core.summary(state); },
    async clear(p) { if (p.confirm !== 'clear') throw new Error('Confirm to clear the queue.'); state.pending = {}; state.inFlight = null; save(); return core.summary(state); }
  };
  if (ipcMain) ipcMain.handle('problemlog:call', async (_e, action, payload) => {
    if (!ACTIONS.includes(action)) return { ok: false, error: 'Unsupported problem log request.' };
    try { return { ok: true, value: await handlers[action](payload && typeof payload === 'object' ? payload : {}) }; }
    catch (err) { return { ok: false, error: String(err && err.message || err) }; }
  });
  schedule();
  return { handlers, state: () => state, stop: () => clearInterval(timer) };
}

module.exports = { register, ACTIONS };
