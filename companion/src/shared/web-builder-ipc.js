'use strict';
// Web app builder deployment: builds the generated project into a container image and runs it on
// this computer's Docker, versioned, health-checked and with one-click rollback. Only containers and
// images this module created (label mvl.webapp=<slug>) are ever stopped or removed. Commands run as
// argument arrays, never through a shell. Channels:
//   webapp:docker                         whether Docker answers here, with its version or the reason
//   webapp:deploy {project, port}         generate, build image <slug>:<n>, replace the running container, wait for health
//   webapp:deployments {slug}             every recorded version of one app, newest first
//   webapp:rollback {slug, version}       run an earlier version's image again, health-checked
//   webapp:stop {slug}                    stop and remove the running container this module made
//   webapp:cancel                         stop the running deployment step
//   webapp:git-save {project, message, tag?}  write the generated project into its own Git repository and commit
//   webapp:git-log {slug}                 the repository's commits with tags
//   webapp:git-show {slug, commit}        the project file at one commit, checked
//   webapp:event                          (to the window) {slug, phase, line, at}
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const CORE = path.join(__dirname, '..', '..', 'renderer', 'shared', 'tools', 'web-builder-core.js');
const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

function register(ipcMain, app, opts = {}) {
  const core = opts.core || require(CORE);
  const run = opts.spawn || spawn;
  const docker = opts.docker || 'docker';
  const base = opts.dir || path.join(app.getPath('userData'), 'web-apps');
  const healthTimeout = opts.healthTimeout || 30000;
  let current = null;

  const send = (e, msg) => { try { if (!e.sender.isDestroyed()) e.sender.send('webapp:event', Object.assign({ at: new Date().toISOString() }, msg)); } catch { /* window gone */ } };
  function exec(e, slug, phase, args, cwd) {
    return new Promise((resolve) => {
      send(e, { slug, phase, line: '$ docker ' + args.join(' ') });
      let p;
      try { p = run(docker, args, { cwd, windowsHide: true, shell: false }); } catch (err) { resolve({ code: -1, out: '', err: err.message }); return; }
      current = p; let out = '', err = '';
      const pipe = (stream, kind) => { let buf = ''; stream.on('data', (d) => { const s = d.toString(); if (kind === 'out') out += s; else err += s; buf += s; const lines = buf.split(/\r?\n/); buf = lines.pop(); for (const l of lines) if (l.trim()) send(e, { slug, phase, line: l.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '') }); }); stream.on('end', () => { if (buf.trim()) send(e, { slug, phase, line: buf }); }); };
      if (p.stdout) pipe(p.stdout, 'out'); if (p.stderr) pipe(p.stderr, 'err');
      p.on('error', (x) => { current = null; resolve({ code: -1, out, err: x.code === 'ENOENT' ? 'Docker is not installed or not on PATH' : x.message }); });
      p.on('close', (code) => { current = null; resolve({ code, out, err }); });
    });
  }
  const recordFile = (slug) => path.join(base, slug, 'deployments.json');
  const readRecord = (slug) => { try { return JSON.parse(fs.readFileSync(recordFile(slug), 'utf8')); } catch { return { slug, versions: [] }; } };
  const writeRecord = (slug, r) => { fs.mkdirSync(path.dirname(recordFile(slug)), { recursive: true }); fs.writeFileSync(recordFile(slug), JSON.stringify(r, null, 2)); };
  const health = (port) => new Promise((resolve) => {
    const until = Date.now() + healthTimeout;
    (function once() {
      const t0 = Date.now();
      const q = http.get({ host: '127.0.0.1', port, path: '/healthz', timeout: 3000 }, (res) => { res.resume(); if (res.statusCode === 200) resolve({ ok: true, ms: Date.now() - t0 }); else retry(); });
      q.on('error', retry); q.on('timeout', () => { q.destroy(); });
      function retry() { if (Date.now() > until) resolve({ ok: false }); else setTimeout(once, 1000); }
    })();
  });
  const checkPort = (p) => Number.isInteger(p) && p >= 1024 && p <= 65535;
  async function startContainer(e, slug, image, port) {
    const name = 'mvl-web-' + slug;
    // Remove only the container this module made for this app.
    const ls = await exec(e, slug, 'replace', ['ps', '-a', '--filter', `label=mvl.webapp=${slug}`, '--format', '{{.Names}}']);
    for (const n of ls.out.split(/\s+/).filter((x) => x === name)) await exec(e, slug, 'replace', ['rm', '-f', n]);
    const r = await exec(e, slug, 'start', ['run', '-d', '--name', name, '--label', `mvl.webapp=${slug}`, '-p', `127.0.0.1:${port}:8080`, '-v', `${name}-data:/data`, '--restart', 'unless-stopped', image]);
    if (r.code !== 0) return { ok: false, error: 'The container did not start: ' + (r.err.trim().split('\n').pop() || 'exit ' + r.code) };
    send(e, { slug, phase: 'health', line: `Waiting for http://127.0.0.1:${port}/healthz` });
    const h = await health(port);
    if (!h.ok) return { ok: false, error: `The container started but /healthz did not answer within ${Math.round(healthTimeout / 1000)} s`, unhealthy: true };
    send(e, { slug, phase: 'health', line: `Healthy: answered in ${h.ms} ms` });
    return { ok: true, url: `http://127.0.0.1:${port}/`, ms: h.ms };
  }

  ipcMain.handle('webapp:docker', async (e) => {
    const r = await exec(e, '', 'check', ['version', '--format', '{{.Server.Version}}']);
    return r.code === 0 ? { ok: true, version: r.out.trim() } : { ok: false, reason: /not installed|ENOENT/.test(r.err) ? 'Docker is not installed or not on PATH. Install Docker Desktop, then try again.' : 'Docker did not answer: ' + (r.err.trim().split('\n').pop() || 'is it running?') };
  });

  ipcMain.handle('webapp:deploy', async (e, a) => {
    if (current) return { ok: false, error: 'Another deployment is running' };
    const port = Number(a && a.port);
    if (!checkPort(port)) return { ok: false, error: 'Pick a port from 1024 to 65535' };
    const errs = core.validateProject(a && a.project); if (errs.length) return { ok: false, error: errs[0] };
    const slug = core.slug(a.project.name); if (!SLUG.test(slug)) return { ok: false, error: 'The project name gives no usable name' };
    const rec = readRecord(slug); const version = (rec.versions[0] ? rec.versions[0].version : 0) + 1;
    const dir = path.join(base, slug, 'v' + version);
    const t0 = Date.now(); const stages = [];
    try {
      send(e, { slug, phase: 'generate', line: `Writing the project for version ${version}` });
      const files = core.generate(a.project);
      for (const [f, body] of Object.entries(files)) { const p = path.join(dir, f); if (!p.startsWith(dir + path.sep)) throw new Error('A generated path left the folder'); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
      stages.push(['generate', Date.now() - t0]);
      const image = `mvl-web-${slug}:${version}`;
      const b = await exec(e, slug, 'build', ['build', '--label', `mvl.webapp=${slug}`, '-t', image, '.'], dir);
      stages.push(['build', Date.now() - t0]);
      const entry = { version, image, port, at: new Date().toISOString(), dir };
      if (b.code !== 0) { entry.state = 'build failed'; rec.versions.unshift(entry); writeRecord(slug, rec); return { ok: false, error: 'The image did not build: ' + (b.err.trim().split('\n').pop() || 'exit ' + b.code), version, stages }; }
      const s = await startContainer(e, slug, image, port);
      stages.push(['start and health', Date.now() - t0]);
      entry.state = s.ok ? 'healthy' : (s.unhealthy ? 'unhealthy' : 'failed to start'); entry.url = s.url;
      rec.versions.unshift(entry); writeRecord(slug, rec);
      if (!s.ok) {
        const prev = rec.versions.find((v) => v.version !== version && v.state === 'healthy');
        if (prev) { send(e, { slug, phase: 'rollback', line: `Rolling back to version ${prev.version}` }); const r = await startContainer(e, slug, prev.image, prev.port); return { ok: false, error: s.error, version, stages, rolledBackTo: r.ok ? prev.version : null, url: r.url }; }
        return { ok: false, error: s.error, version, stages };
      }
      return { ok: true, version, url: s.url, stages };
    } catch (err) { return { ok: false, error: err.message, stages }; }
  });

  ipcMain.handle('webapp:deployments', (_e, a) => { const slug = String((a && a.slug) || ''); if (!SLUG.test(slug)) return { ok: false, error: 'Bad name' }; return { ok: true, versions: readRecord(slug).versions.map(({ version, image, port, at, state, url }) => ({ version, image, port, at, state, url })) }; });

  ipcMain.handle('webapp:rollback', async (e, a) => {
    const slug = String((a && a.slug) || ''); if (!SLUG.test(slug)) return { ok: false, error: 'Bad name' };
    if (current) return { ok: false, error: 'Another deployment is running' };
    const rec = readRecord(slug); const v = rec.versions.find((x) => x.version === Number(a.version));
    if (!v || v.state === 'build failed') return { ok: false, error: 'That version has no image to run' };
    const s = await startContainer(e, slug, v.image, v.port);
    if (s.ok) { rec.versions.unshift(Object.assign({}, v, { at: new Date().toISOString(), state: 'healthy', rollbackOf: v.version, version: rec.versions[0].version + 1 })); writeRecord(slug, rec); }
    return s;
  });

  ipcMain.handle('webapp:stop', async (e, a) => {
    const slug = String((a && a.slug) || ''); if (!SLUG.test(slug)) return { ok: false, error: 'Bad name' };
    const name = 'mvl-web-' + slug;
    const ls = await exec(e, slug, 'stop', ['ps', '-a', '--filter', `label=mvl.webapp=${slug}`, '--format', '{{.Names}}']);
    if (!ls.out.split(/\s+/).includes(name)) return { ok: true, removed: [] };
    const r = await exec(e, slug, 'stop', ['rm', '-f', name]);
    return r.code === 0 ? { ok: true, removed: [name] } : { ok: false, error: r.err.trim() };
  });

  // ---------- every project is a Git repository ----------
  const git = opts.git || 'git';
  const repoBase = opts.repoDir || path.join(app.getPath('userData'), 'web-projects');
  const gitRun = (args, cwd) => new Promise((resolve) => {
    let p; try { p = run(git, args, { cwd, windowsHide: true, shell: false }); } catch (err) { resolve({ code: -1, out: '', err: err.message }); return; }
    let out = '', err = ''; if (p.stdout) p.stdout.on('data', (d) => { out += d; }); if (p.stderr) p.stderr.on('data', (d) => { err += d; });
    p.on('error', (x) => resolve({ code: -1, out, err: x.code === 'ENOENT' ? 'Git is not installed or not on PATH' : x.message }));
    p.on('close', (code) => resolve({ code, out, err }));
  });
  const ID = ['-c', 'user.name=Material VM Labs web app builder', '-c', 'user.email=web-app-builder@localhost', '-c', 'commit.gpgsign=false'];
  ipcMain.handle('webapp:git-save', async (_e, a) => {
    const errs = core.validateProject(a && a.project); if (errs.length) return { ok: false, error: errs[0] };
    if (a.tag != null && a.tag !== '' && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,40}$/.test(String(a.tag))) return { ok: false, error: 'A version name is letters, numbers, dot, - and _' };
    const message = String((a && a.message) || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || 'Save point';
    const slug = core.slug(a.project.name); if (!SLUG.test(slug)) return { ok: false, error: 'The project name gives no usable name' };
    const dir = path.join(repoBase, slug);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(path.join(dir, '.git'))) { const i = await gitRun(['init', '-q', '-b', 'main'], dir); if (i.code !== 0) return { ok: false, error: i.err.trim() || 'git init failed' }; }
    const files = core.generate(a.project);
    // The working tree is exactly the generated project: files no longer generated are removed.
    const keep = new Set(Object.keys(files).map((f) => path.join(dir, f)));
    (function prune(d) { for (const ent of fs.readdirSync(d, { withFileTypes: true })) { if (ent.name === '.git' || ent.name === 'data') continue; const f = path.join(d, ent.name); if (ent.isDirectory()) { prune(f); if (!fs.readdirSync(f).length) fs.rmdirSync(f); } else if (!keep.has(f)) fs.unlinkSync(f); } })(dir);
    for (const [f, body] of Object.entries(files)) { const fp = path.join(dir, f); if (!fp.startsWith(dir + path.sep)) return { ok: false, error: 'A generated path left the folder' }; fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, body); }
    if (!fs.existsSync(path.join(dir, '.gitignore'))) fs.writeFileSync(path.join(dir, '.gitignore'), 'data/\n');
    await gitRun(['add', '-A'], dir);
    const st = await gitRun(['status', '--porcelain'], dir);
    if (!st.out.trim()) { const h = await gitRun(['rev-parse', '--short', 'HEAD'], dir); return { ok: true, unchanged: true, commit: h.out.trim(), dir }; }
    const c = await gitRun([...ID, 'commit', '-q', '-m', message], dir);
    if (c.code !== 0) return { ok: false, error: c.err.trim() || 'git commit failed' };
    const h = await gitRun(['rev-parse', '--short', 'HEAD'], dir);
    if (a.tag) { const t = String(a.tag); const tg = await gitRun([...ID, 'tag', t], dir); if (tg.code !== 0) return { ok: false, error: tg.err.trim(), commit: h.out.trim() }; }
    return { ok: true, commit: h.out.trim(), dir };
  });
  ipcMain.handle('webapp:git-log', async (_e, a) => {
    const slug = String((a && a.slug) || ''); if (!SLUG.test(slug)) return { ok: false, error: 'Bad name' };
    const dir = path.join(repoBase, slug); if (!fs.existsSync(path.join(dir, '.git'))) return { ok: true, commits: [] };
    const r = await gitRun(['log', '--format=%h%x09%aI%x09%D%x09%s', '-n', '200'], dir);
    if (r.code !== 0) return { ok: false, error: r.err.trim() };
    return { ok: true, dir, commits: r.out.split('\n').filter(Boolean).map((l) => { const [commit, at, refs, message] = l.split('\t'); return { commit, at, message, tags: (refs || '').split(', ').filter((x) => x.startsWith('tag: ')).map((x) => x.slice(5)) }; }) };
  });
  ipcMain.handle('webapp:git-show', async (_e, a) => {
    const slug = String((a && a.slug) || ''); const commit = String((a && a.commit) || '');
    if (!SLUG.test(slug) || !/^[0-9a-f]{7,40}$/.test(commit)) return { ok: false, error: 'Bad name or version' };
    const dir = path.join(repoBase, slug);
    const r = await gitRun(['show', `${commit}:${slug}.mvlweb.json`], dir);
    if (r.code !== 0) return { ok: false, error: r.err.trim() || 'That version has no project file' };
    try { const p = JSON.parse(r.out); const errs = core.validateProject(p); return errs.length ? { ok: false, error: errs[0] } : { ok: true, project: p }; } catch { return { ok: false, error: 'That version\'s project file is not JSON' }; }
  });

  ipcMain.handle('webapp:cancel', () => { if (current) { try { current.kill(); } catch { /* gone */ } return { ok: true }; } return { ok: false }; });
}

module.exports = { register, SLUG };
