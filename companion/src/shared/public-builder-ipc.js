'use strict';
// Public builder (feature public-builder): runs a private repository's GitHub Actions builds on a public
// repository's free runners. This module is the main-process side of the Tools entry. It runs the GitHub
// CLI with argument arrays and no shell, signs in through the device flow shared with Quick pack, and
// never returns a token to the renderer: a token typed in the tool goes straight to gh's standard input.
// Channel: publicbuilder:call (action, payload). Events: publicbuilder:event.
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { convert } = require('./public-builder-convert');

const SIGN_IN = path.join(__dirname, '..', 'vendor', 'remote-pack', 'src', 'main', 'split-storage', 'github-sign-in.js');
const ACTIONS = ['status', 'signInStart', 'signInCancel', 'signInOpen', 'repos', 'plan', 'setup', 'secrets', 'setSecret', 'run', 'runs', 'outputs', 'download', 'builders', 'forget', 'openPage'];
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/;
const SECRET = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/;
const REF = /^[A-Za-z0-9._\/-]{1,200}$/;
const WORKFLOW = /^build-\d{1,3}\.yml$/;
const MAX_OUTPUT = 32 * 1024 * 1024;
const SYLLABLES = ['ba', 'ko', 'mi', 'ru', 'ze', 'ta', 'lo', 'ni', 'vu', 'pe', 'sa', 'do', 'ki', 'fu', 'ra', 'mo'];

function findGh(env = process.env, platform = process.platform) {
  const names = platform === 'win32' ? ['gh.exe'] : ['gh'];
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  if (platform === 'win32') dirs.push(path.join(env.ProgramFiles || 'C:\\Program Files', 'GitHub CLI'), path.join(env.LOCALAPPDATA || '', 'Programs', 'GitHub CLI'));
  for (const d of dirs) for (const n of names) { const f = path.join(d, n); try { if (fs.statSync(f).isFile()) return f; } catch { /* next */ } }
  return null;
}

// A neutral name for a new builder: three random syllable pairs, nothing from the source.
function neutralName(random = Math.random) {
  const word = () => Array.from({ length: 2 }, () => SYLLABLES[Math.floor(random() * SYLLABLES.length)]).join('');
  return `${word()}-${word()}-${word()}`;
}

const check = (re, value, what) => { if (typeof value !== 'string' || !re.test(value)) throw new Error(`That ${what} is not valid.`); return value; };

function register(ipcMain, app, opts = {}) {
  const electron = opts.electron || require('electron');
  const { dialog, shell } = electron;
  const store = path.join(opts.dataDirectory || app.getPath('userData'), 'public-builder.json');
  let signIn = null; let envFn = (e) => ({ ...e, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' }); let sender = null;
  const plans = new Map();
  const emit = (data) => { try { if (sender && !sender.isDestroyed()) sender.send('publicbuilder:event', data); } catch { /* window gone */ } };

  const ghPath = () => (opts.findGh || findGh)();
  function gh(args, { input = null, timeoutMs = 120000 } = {}) {
    const exe = ghPath();
    if (!exe) return Promise.resolve({ code: 127, stdout: '', stderr: 'The GitHub CLI (gh) is not installed.' });
    return new Promise((resolve) => {
      let out = '', err = '', settled = false, child;
      const done = (code) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, stdout: out, stderr: err }); };
      const timer = setTimeout(() => { try { child && child.kill(); } catch { /* gone */ } done(null); }, timeoutMs);
      try { child = (opts.spawn || spawn)(exe, args, { env: envFn(process.env), shell: false, windowsHide: true, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); } catch { done(null); return; }
      child.stdout.on('data', (c) => { if (out.length < MAX_OUTPUT) out += c; });
      child.stderr.on('data', (c) => { if (err.length < MAX_OUTPUT) err += c; });
      child.once('error', () => done(null)); child.once('close', (code) => done(code));
      if (input !== null) child.stdin.end(input);
    });
  }
  async function api(route, { method = 'GET', body = null, jq = null } = {}) {
    const args = ['api', '-X', method, route, '-H', 'Accept: application/vnd.github+json'];
    if (jq) args.push('--jq', jq);
    if (body !== null) args.push('--input', '-');
    const r = await gh(args, { input: body === null ? null : JSON.stringify(body) });
    if (r.code !== 0) { const m = /"message":"([^"]+)"/.exec(r.stdout) || /gh: (.+)/.exec(r.stderr); throw new Error(m ? m[1] : (r.stderr || 'GitHub did not answer.').trim().split('\n')[0]); }
    if (jq) return r.stdout;
    return r.stdout.trim() ? JSON.parse(r.stdout) : null;
  }

  async function loadSignIn() {
    if (signIn) return signIn;
    const mod = await import(pathToFileURL(SIGN_IN).href);
    envFn = mod.githubToolEnvironment;
    signIn = mod.createGithubSignIn({
      resolveTool: async (n) => { if (n !== 'gh') throw new Error('Unknown tool'); const f = ghPath(); if (!f) throw new Error('gh missing'); return f; },
      openPage: (url) => (opts.openExternal || shell.openExternal)(url), spawnProcess: opts.spawn || spawn,
      scopes: ['repo', 'workflow', 'read:org'], requiredScopes: ['repo', 'workflow'],
    });
    return signIn;
  }

  const readStore = () => { try { return JSON.parse(fs.readFileSync(store, 'utf8')); } catch { return { builders: {} }; } };
  const writeStore = (s) => { fs.mkdirSync(path.dirname(store), { recursive: true }); fs.writeFileSync(store, JSON.stringify(s, null, 2)); };

  // One commit with many files through the Git data API, so no clone and no git install are needed.
  async function commitFiles(repo, branch, files, message) {
    const ref = await api(`repos/${repo}/git/ref/heads/${branch}`);
    const base = await api(`repos/${repo}/git/commits/${ref.object.sha}`);
    const tree = [];
    for (const [p, text] of Object.entries(files)) {
      const blob = await api(`repos/${repo}/git/blobs`, { method: 'POST', body: { content: Buffer.from(text, 'utf8').toString('base64'), encoding: 'base64' } });
      tree.push({ path: p, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await api(`repos/${repo}/git/trees`, { method: 'POST', body: { base_tree: base.tree.sha, tree } });
    if (newTree.sha === base.tree.sha) return { changed: false, sha: base.sha };
    const commit = await api(`repos/${repo}/git/commits`, { method: 'POST', body: { message, tree: newTree.sha, parents: [base.sha] } });
    await api(`repos/${repo}/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit.sha } });
    return { changed: true, sha: commit.sha };
  }

  async function readWorkflows(repo, branch) {
    let list;
    try { list = await api(`repos/${repo}/contents/.github/workflows?ref=${encodeURIComponent(branch)}`); } catch { return []; }
    const out = [];
    for (const f of (Array.isArray(list) ? list : [])) {
      if (f.type !== 'file' || !/\.ya?ml$/.test(f.name)) continue;
      const file = await api(`repos/${repo}/contents/${f.path}?ref=${encodeURIComponent(branch)}`);
      out.push({ name: f.name, text: Buffer.from(file.content || '', 'base64').toString('utf8') });
    }
    return out;
  }

  const handlers = {
    async status() {
      const s = await loadSignIn();
      return { gh: Boolean(ghPath()), signIn: await s.status() };
    },
    async signInStart() { return (await loadSignIn()).start(); },
    async signInCancel() { return (await loadSignIn()).cancel(); },
    async signInOpen() { return (await loadSignIn()).open(); },
    async repos() {
      const login = (await api('user', { jq: '.login' })).trim();
      const rows = [];
      for (let page = 1; page <= 10; page++) {
        const batch = await api(`user/repos?visibility=private&affiliation=owner,organization_member&per_page=100&page=${page}&sort=pushed`);
        rows.push(...batch.filter((r) => r.permissions && r.permissions.push).map((r) => ({ fullName: r.full_name, branch: r.default_branch, pushedAt: r.pushed_at, owner: r.owner.login })));
        if (batch.length < 100) break;
      }
      const owners = [...new Set([login, ...rows.map((r) => r.owner)])];
      return { login, owners, repos: rows };
    },
    async plan({ repo, owner, name }) {
      check(REPO, repo, 'repository');
      const info = await api(`repos/${repo}`);
      if (!info.private) throw new Error('This repository is public, so it already gets free minutes. The builder is for private repositories.');
      const builderOwner = check(OWNER, owner || info.owner.login, 'owner');
      const builderName = check(NAME, name || neutralName(), 'name');
      if (repo.split('/')[1].toLowerCase() === builderName.toLowerCase()) throw new Error('Give the builder a name that does not repeat the private repository name.');
      const workflows = await readWorkflows(repo, info.default_branch);
      if (!workflows.length) throw new Error('This repository has no workflows in .github/workflows on its default branch.');
      const result = convert({ workflows, builderRepo: `${builderOwner}/${builderName}`, ref: info.default_branch, sourceName: repo });
      plans.set(repo, { ...result, branch: info.default_branch, builder: `${builderOwner}/${builderName}` });
      return { repo, branch: info.default_branch, builder: `${builderOwner}/${builderName}`, workflows: result.workflows, skipped: result.skipped, warnings: result.warnings, secrets: result.secrets, leaks: result.leaks };
    },
    async setup({ repo }) {
      check(REPO, repo, 'repository');
      const plan = plans.get(repo); if (!plan) throw new Error('Check the workflows first.');
      if (plan.leaks.length) throw new Error('The builder files would name the private repository. Nothing was created.');
      const [owner, name] = plan.builder.split('/');
      emit({ step: 'create', state: 'running' });
      let exists = true;
      try { await api(`repos/${plan.builder}`); } catch { exists = false; }
      if (!exists) {
        const me = (await api('user', { jq: '.login' })).trim();
        const route = owner.toLowerCase() === me.toLowerCase() ? 'user/repos' : `orgs/${owner}/repos`;
        await api(route, { method: 'POST', body: { name, private: false, auto_init: true, has_issues: false, has_wiki: false, has_projects: false, description: 'Build runner' } });
        for (let i = 0; i < 10; i++) { try { await api(`repos/${plan.builder}/git/ref/heads/main`); break; } catch { await new Promise((r) => setTimeout(r, 1500)); } }
      } else {
        const info = await api(`repos/${plan.builder}`);
        if (info.private) throw new Error('A private repository already has that name. Pick another name.');
      }
      emit({ step: 'create', state: 'done' });
      emit({ step: 'builder', state: 'running' });
      const b = await commitFiles(plan.builder, 'main', plan.builderFiles, 'Add the build workflows');
      emit({ step: 'builder', state: 'done' });
      emit({ step: 'source', state: 'running' });
      const s = await commitFiles(repo, plan.branch, plan.sourceFiles, 'Add the public builder files\n\nGenerated from .github/workflows. Convert again after changing a workflow.');
      emit({ step: 'source', state: 'done' });
      const st = readStore(); st.builders[repo] = { builder: plan.builder, secrets: plan.secrets, createdAt: new Date().toISOString() }; writeStore(st);
      return { builder: plan.builder, url: `https://github.com/${plan.builder}`, builderCommit: b.sha, sourceCommit: s.sha, created: !exists };
    },
    async secrets({ builder }) {
      check(REPO, builder, 'builder');
      const names = (await api(`repos/${builder}/actions/secrets`, { jq: '.secrets[].name' })).split('\n').filter(Boolean);
      return { present: names };
    },
    async setSecret({ builder, name, value, repo }) {
      check(REPO, builder, 'builder'); check(SECRET, name, 'secret name');
      let body = value;
      if (name === 'PRIVATE_REPO') body = check(REPO, repo, 'repository');
      if (typeof body !== 'string' || !body.length || body.length > 4096) throw new Error('Type a value first.');
      const r = await gh(['secret', 'set', name, '-R', builder, '--app', 'actions'], { input: body });
      body = null;
      if (r.code !== 0) throw new Error('GitHub did not save the secret. Check you can change that repository\'s settings.');
      return { saved: name };
    },
    async run({ builder, workflow, ref }) {
      check(REPO, builder, 'builder'); check(WORKFLOW, workflow, 'workflow'); check(REF, ref || 'main', 'branch');
      const r = await gh(['workflow', 'run', workflow, '-R', builder, '-f', `ref=${ref || 'main'}`]);
      if (r.code !== 0) throw new Error((r.stderr || 'The run could not start.').trim().split('\n')[0]);
      return { started: true };
    },
    async runs({ builder }) {
      check(REPO, builder, 'builder');
      const r = await api(`repos/${builder}/actions/runs?per_page=15`);
      return { runs: (r.workflow_runs || []).map((x) => ({ id: x.id, name: x.name, status: x.status, conclusion: x.conclusion, createdAt: x.created_at, updatedAt: x.updated_at, url: x.html_url })) };
    },
    async outputs({ repo }) {
      check(REPO, repo, 'repository');
      const list = await api(`repos/${repo}/releases?per_page=100`);
      return { drafts: (list || []).filter((x) => x.draft && /^builder-run/.test(x.tag_name)).map((x) => ({ id: x.id, tag: x.tag_name, title: x.name, createdAt: x.created_at, assets: (x.assets || []).map((a) => ({ name: a.name, size: a.size })) })) };
    },
    async download({ repo, id }) {
      check(REPO, repo, 'repository');
      if (!Number.isSafeInteger(Number(id))) throw new Error('Unknown output.');
      const pick = await (opts.dialog || dialog).showOpenDialog({ title: 'Save the build output in', properties: ['openDirectory', 'createDirectory'] });
      if (pick.canceled || !pick.filePaths[0]) return { canceled: true };
      const dir = pick.filePaths[0];
      const rel = await api(`repos/${repo}/releases/${Number(id)}`);
      let n = 0;
      for (const a of rel.assets || []) {
        const safe = path.basename(a.name);
        const bin = await new Promise((resolve, reject) => {
          const exe = ghPath(); const chunks = [];
          const c = (opts.spawn || spawn)(exe, ['api', `repos/${repo}/releases/assets/${a.id}`, '-H', 'Accept: application/octet-stream'], { env: envFn(process.env), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
          c.stdout.on('data', (d) => chunks.push(d)); c.once('error', reject); c.once('close', (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`Could not download ${safe}.`)));
        });
        fs.writeFileSync(path.join(dir, safe), bin); n++;
        emit({ step: 'download', file: safe, done: n, total: (rel.assets || []).length });
      }
      if (opts.showItemInFolder !== false) (shell.showItemInFolder || (() => {}))(dir);
      return { saved: n, folder: dir };
    },
    builders() { return readStore().builders; },
    forget({ repo }) { check(REPO, repo, 'repository'); const st = readStore(); delete st.builders[repo]; writeStore(st); return { forgotten: true }; },
    openPage({ url }) {
      if (typeof url !== 'string' || !/^https:\/\/github\.com\/[A-Za-z0-9._\/-]+$/.test(url)) throw new Error('Only GitHub pages open from here.');
      return (opts.openExternal || shell.openExternal)(url).then(() => ({ opened: true }));
    },
  };

  ipcMain.handle('publicbuilder:call', async (e, action, payload) => {
    if (!ACTIONS.includes(action)) throw new Error('Unknown action.');
    sender = e.sender;
    return handlers[action](payload && typeof payload === 'object' ? payload : {});
  });
  return { channels: ['publicbuilder:call'], handlers };
}

module.exports = { register, findGh, neutralName, ACTIONS };
