'use strict';
// API running machine: running a collection away from this process.
//   target 'container' - a disposable container image built on demand with the local Docker
//                        engine, started for the run and disposed of on demand or after the run
//   target 'ssh'       - a Linux or macOS host reached with ssh and scp (the person's own keys,
//                        BatchMode and strict known-hosts checking). The same image is built there
//                        when the host has Docker; otherwise the runner is copied to a temporary
//                        folder and run with the host's Node.js 22 or newer.
// Build, run and dispose are separate, cancellable phases. Each writes timestamped lines to a log
// file that streams to the page; known secret values are masked before a line is written.
// Secret environment values reach the runner on standard input, never in a file or an argument.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const BASE_IMAGE = 'node:22.23.5-alpine';
const LABEL = 'material-vm-labs.api-runner';
const ENGINE_FILES = ['api-core.js', 'api-engine.js', 'api-sandbox-child.js', 'api-pm.js', 'api-run.js'];
const HOST_RE = /^(?:[A-Za-z0-9._-]+@)?(?:[A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])$/;

// The build context: the shared engine, the command-line runner and a Dockerfile. Its hash names
// the image, so an unchanged engine reuses the image and a changed one builds a new tag.
function buildContext(sharedDir, cliFile) {
  const files = {};
  for (const f of ENGINE_FILES) files['lib/' + f] = fs.readFileSync(path.join(sharedDir, f));
  files['run.mjs'] = fs.readFileSync(cliFile);
  files['Dockerfile'] = Buffer.from([
    `FROM ${BASE_IMAGE}`,
    `LABEL ${LABEL}=1`,
    'RUN addgroup -S runner && adduser -S runner -G runner',
    'WORKDIR /opt/mvl-api',
    'COPY lib/ ./lib/',
    'COPY run.mjs ./run.mjs',
    'USER runner',
    'WORKDIR /work',
    'ENTRYPOINT ["node", "/opt/mvl-api/run.mjs", "run"]',
    ''
  ].join('\n'));
  const h = crypto.createHash('sha256');
  for (const k of Object.keys(files).sort()) { h.update(k); h.update(files[k]); }
  const hash = h.digest('hex').slice(0, 16);
  return { files, hash, tag: `mvl-api-runner:${hash}` };
}
function writeContext(ctx, dir) { for (const [rel, buf] of Object.entries(ctx.files)) { const p = path.join(dir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buf); } }

class RunLog {
  constructor(file, onLine) { this.file = file; this.onLine = onLine; this.secrets = []; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, ''); }
  mask(s) { let t = String(s); for (const v of this.secrets) if (v && v.length >= 4) t = t.split(v).join('••••'); return t; }
  line(phase, text, level = 'info') {
    for (const raw of String(text).split(/\r?\n/)) {
      if (!raw.trim()) continue;
      const entry = { at: new Date().toISOString(), phase, level, text: this.mask(raw).slice(0, 4000) };
      fs.appendFileSync(this.file, `${entry.at} [${phase}] ${level === 'info' ? '' : level.toUpperCase() + ' '}${entry.text}\n`);
      try { this.onLine && this.onLine(entry); } catch { /* the page went away */ }
    }
  }
}

// Runs one program with an argument array (never a shell string), streaming its output to the log.
function defaultExec(cmd, args, { log, phase, signal, input, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    const onAbort = () => { try { child.kill(); } catch { /* gone */ } };
    if (signal) { if (signal.aborted) onAbort(); signal.addEventListener('abort', onAbort, { once: true }); }
    child.stdout.on('data', (c) => { out += c; if (out.length > 4e6) out = out.slice(-4e6); log.line(phase, String(c)); });
    child.stderr.on('data', (c) => log.line(phase, String(c), 'warn'));
    child.on('error', (e) => reject(e.code === 'ENOENT' ? new Error(`${cmd} is not installed or not on PATH.`) : e));
    child.on('close', (code) => { if (signal) signal.removeEventListener('abort', onAbort); if (signal && signal.aborted) reject(new Error('Cancelled.')); else resolve({ code, out }); });
    if (input != null) child.stdin.end(input); else child.stdin.end();
  });
}

// A POSIX single-quoted word for the remote shell; every remote command is built from these.
const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
const sshBase = (t) => ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15'].concat(t.port ? ['-p', String(t.port)] : []).concat(t.identity ? ['-i', t.identity] : []);
const scpBase = (t) => ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=15', '-r'].concat(t.port ? ['-P', String(t.port)] : []).concat(t.identity ? ['-i', t.identity] : []);

function checkTarget(t) {
  if (!t || (t.kind !== 'container' && t.kind !== 'ssh')) throw new Error('Choose a container or an SSH host.');
  if (t.kind === 'ssh') {
    if (typeof t.host !== 'string' || !HOST_RE.test(t.host) || t.host.startsWith('-')) throw new Error('The SSH host is user@host or host, with letters, digits, dots and dashes.');
    if (t.port != null && !(Number.isInteger(Number(t.port)) && Number(t.port) >= 1 && Number(t.port) <= 65535)) throw new Error('The SSH port is 1 to 65535.');
    if (t.identity != null && (typeof t.identity !== 'string' || !path.isAbsolute(t.identity) || !fs.existsSync(t.identity))) throw new Error('The identity file must be an existing file chosen with Browse.');
  }
  if (t.network && !['bridge', 'host', 'none'].includes(t.network)) throw new Error('The container network is bridge, host or none.');
  return t;
}

// opts: { target, sharedDir, cliFile, logFile, onLine, signal, exec, collection, environment,
//         globals, data, dataName, runArgs, secrets, dispose: 'after'|'keep' }
// Returns { phases, exitCode, summary, reports, disposed, logFile }.
async function remoteRun(opts) {
  const t = checkTarget(opts.target);
  const exec = opts.exec || defaultExec;
  const log = new RunLog(opts.logFile, opts.onLine);
  log.secrets = (opts.secrets || []).filter(Boolean);
  const result = { phases: [], exitCode: null, summary: null, reports: {}, disposed: [], kept: [], logFile: opts.logFile, target: t.kind };
  const phase = async (name, fn) => { const t0 = Date.now(); log.line(name, `Started.`); try { const r = await fn(); result.phases.push({ name, ok: true, ms: Date.now() - t0 }); log.line(name, `Finished in ${((Date.now() - t0) / 1000).toFixed(1)} s.`); return r; } catch (e) { result.phases.push({ name, ok: false, ms: Date.now() - t0, error: e.message }); log.line(name, e.message, 'error'); throw e; } };
  const run = (cmd, args, o = {}) => exec(cmd, args, Object.assign({ log, signal: opts.signal }, o));
  const ctx = buildContext(opts.sharedDir, opts.cliFile);
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-run-'));
  const workId = 'mvl-api-' + crypto.randomBytes(5).toString('hex');
  const envJson = JSON.stringify(opts.environment || { name: '', values: [] });
  const runArgs = ['c.json', '-e', '-', '-r', 'json,junit,html', '--reporter-json-export', 'out/run.json', '--reporter-junit-export', 'out/run.xml', '--reporter-html-export', 'out/run.html'].concat(opts.data ? ['-d', opts.dataName && /\.json$/i.test(opts.dataName) ? 'data.json' : 'data.csv'] : []).concat(opts.runArgs || []);
  fs.writeFileSync(path.join(local, 'c.json'), JSON.stringify(opts.collection));
  if (opts.globals && opts.globals.length) { fs.writeFileSync(path.join(local, 'g.json'), JSON.stringify({ values: opts.globals })); runArgs.push('-g', 'g.json'); }
  if (opts.data) fs.writeFileSync(path.join(local, opts.dataName && /\.json$/i.test(opts.dataName) ? 'data.json' : 'data.csv'), opts.data);
  fs.mkdirSync(path.join(local, 'out'));
  // The container runs as an unprivileged user, so the bind-mounted folder must be writable by it.
  try { fs.chmodSync(local, 0o777); fs.chmodSync(path.join(local, 'out'), 0o777); } catch { /* Windows: Docker Desktop maps permissions */ }
  log.line('plan', `Target: ${t.kind === 'ssh' ? 'SSH host ' + t.host : 'container on this computer'}. Image ${ctx.tag} from ${BASE_IMAGE}. Run folder ${workId}.`);
  let remoteDir = null, mode = 'docker';
  const created = { image: false, container: null, remoteDir: null };
  try {
    if (t.kind === 'container') {
      await phase('check', async () => { const r = await run('docker', ['version', '--format', '{{.Server.Version}}'], { phase: 'check' }); if (r.code !== 0) throw new Error('The Docker engine is not running or not installed, so a container cannot be built. Start Docker Desktop (or the Docker service) and try again.'); });
      await phase('build', async () => {
        const have = await run('docker', ['image', 'inspect', '--format', '{{.Id}}', ctx.tag], { phase: 'build' });
        if (have.code === 0) { log.line('build', `The image ${ctx.tag} is already built for this engine version; reusing it.`); return; }
        const dir = path.join(local, 'context'); writeContext(ctx, dir);
        const b = await run('docker', ['build', '--pull', '--label', `${LABEL}=1`, '-t', ctx.tag, dir], { phase: 'build' });
        if (b.code !== 0) throw new Error(`docker build failed with exit code ${b.code}.`);
        created.image = true;
        const d = await run('docker', ['image', 'inspect', '--format', '{{json .RepoDigests}} {{.Id}}', BASE_IMAGE], { phase: 'build' });
        log.line('build', `Base image digest: ${d.out.trim() || 'not reported by the engine'}.`);
      });
      const r = await phase('run', async () => {
        const args = ['run', '--rm', '-i', '--name', workId, '--label', `${LABEL}=1`, '--network', t.network || 'bridge', '--memory', '1g', '--pids-limit', '256', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '-v', `${local}:/work`, ctx.tag].concat(runArgs);
        created.container = workId;
        return run('docker', args, { phase: 'run', input: envJson });
      });
      result.exitCode = r.code;
    } else {
      const target = t.host;
      await phase('check', async () => {
        const r = await run('ssh', sshBase(t).concat([target, 'uname -s; command -v docker >/dev/null 2>&1 && docker version --format "docker {{.Server.Version}}" 2>/dev/null; command -v node >/dev/null 2>&1 && node --version; true']), { phase: 'check' });
        if (r.code === 255) throw new Error('The SSH host could not be reached or refused the key. Check the host name, that its key is in known_hosts, and that your key is loaded.');
        const os_ = (r.out.split('\n')[0] || '').trim();
        if (!/^(Linux|Darwin)$/.test(os_)) throw new Error(`The SSH host reports "${os_ || 'nothing'}"; only Linux and macOS hosts with a POSIX shell are supported.`);
        if (/^docker \d/m.test(r.out)) mode = 'docker';
        else { const m = r.out.match(/^v(\d+)\./m); if (m && Number(m[1]) >= 22) mode = 'node'; else throw new Error('The SSH host has neither a running Docker engine nor Node.js 22 or newer, so the runner cannot run there.'); }
        log.line('check', mode === 'docker' ? 'The host has Docker; the image will be built there.' : 'The host has no Docker engine; the runner will be copied to a temporary folder and run with the host\'s Node.js.');
        const mk = await run('ssh', sshBase(t).concat([target, 'mktemp -d "${TMPDIR:-/tmp}/mvl-api-XXXXXXXX"']), { phase: 'check' });
        remoteDir = mk.out.trim().split('\n').pop();
        if (mk.code !== 0 || !/^\/[A-Za-z0-9._/-]+$/.test(remoteDir || '')) throw new Error('The SSH host did not create a temporary folder.');
        created.remoteDir = remoteDir;
      });
      await phase('copy', async () => {
        const dir = path.join(local, 'context'); writeContext(ctx, dir);
        const c1 = await run('scp', scpBase(t).concat([dir, `${target}:${remoteDir}/`]), { phase: 'copy' });
        const c2 = await run('scp', scpBase(t).concat([path.join(local, 'c.json')].concat(fs.readdirSync(local).filter((f) => /^(g\.json|data\.(csv|json))$/.test(f)).map((f) => path.join(local, f))).concat([`${target}:${remoteDir}/`])), { phase: 'copy' });
        if (c1.code !== 0 || c2.code !== 0) throw new Error('Copying to the SSH host failed.');
      });
      if (mode === 'docker') {
        await phase('build', async () => {
          const b = await run('ssh', sshBase(t).concat([target, `docker image inspect ${q(ctx.tag)} >/dev/null 2>&1 && echo reuse || docker build --pull --label ${LABEL}=1 -t ${q(ctx.tag)} ${q(remoteDir + '/context')}`]), { phase: 'build' });
          if (b.code !== 0) throw new Error(`docker build on the host failed with exit code ${b.code}.`);
          if (!/^reuse$/m.test(b.out)) created.image = true;
        });
      }
      const r = await phase('run', async () => {
        const cmd = mode === 'docker'
          ? `cd ${q(remoteDir)} && mkdir -p out && docker run --rm -i --name ${q(workId)} --label ${LABEL}=1 --network ${q(t.network || 'bridge')} --memory 1g --pids-limit 256 --cap-drop ALL --security-opt no-new-privileges -v ${q(remoteDir)}:/work ${q(ctx.tag)} ${runArgs.map(q).join(' ')}`
          : `cd ${q(remoteDir)} && mkdir -p out && node ${q(remoteDir + '/context/run.mjs')} run ${runArgs.map(q).join(' ')}`;
        if (mode === 'docker') created.container = workId;
        return run('ssh', sshBase(t).concat([target, cmd]), { phase: 'run', input: envJson });
      });
      result.exitCode = r.code;
      await phase('fetch', async () => { const f = await run('scp', scpBase(t).concat([`${target}:${remoteDir}/out/.`, path.join(local, 'out')]), { phase: 'fetch' }); if (f.code !== 0) log.line('fetch', 'The reports could not be copied back.', 'warn'); });
    }
    for (const [k, f] of [['json', 'run.json'], ['junit', 'run.xml'], ['html', 'run.html']]) { const p = path.join(local, 'out', f); if (fs.existsSync(p)) result.reports[k] = fs.readFileSync(p, 'utf8'); }
    if (result.reports.json) { try { result.summary = JSON.parse(result.reports.json); } catch { log.line('run', 'The JSON report could not be read.', 'warn'); } }
    if (!result.summary) log.line('run', `The runner exited with ${result.exitCode} and wrote no report.`, 'warn');
    return result;
  } finally {
    // Disposal always removes the run folder and container. The image is removed when the run
    // built it and disposal is 'after'; a reused image stays until Dispose is pressed.
    result.dispose = { image: ctx.tag, mode, remoteDir, host: t.kind === 'ssh' ? t.host : null };
    const disp = await dispose({ target: t, exec, log, removeImage: opts.dispose === 'after' && created.image, image: ctx.tag, remoteDir: created.remoteDir, container: created.container, localDir: local }).catch((e) => { log.line('dispose', e.message, 'error'); return { removed: [], kept: [] }; });
    result.disposed = disp.removed; result.kept = disp.kept;
  }
}

// Removes what a run created, and says exactly what was removed or why something stayed.
async function dispose({ target, exec, log, removeImage, image, remoteDir, container, localDir, signal }) {
  const t = checkTarget(target); exec = exec || defaultExec;
  const removed = [], kept = [];
  const run = (cmd, args) => exec(cmd, args, { log, phase: 'dispose', signal });
  log.line('dispose', 'Started.');
  if (container) {
    const r = t.kind === 'ssh' ? await run('ssh', sshBase(t).concat([t.host, `docker rm -f ${q(container)} >/dev/null 2>&1; true`])) : await run('docker', ['rm', '-f', container]);
    removed.push(`container ${container}${r.code === 0 ? '' : ' (it had already stopped and was removed by --rm)'}`);
  }
  if (removeImage && image) {
    const r = t.kind === 'ssh' ? await run('ssh', sshBase(t).concat([t.host, `docker rmi ${q(image)}`])) : await run('docker', ['rmi', image]);
    if (r.code === 0) removed.push(`image ${image}`); else kept.push(`image ${image}: the engine refused to remove it (exit ${r.code}); another container may still use it`);
  } else if (image) kept.push(`image ${image}: kept for the next run; press Dispose image to remove it`);
  if (remoteDir && t.kind === 'ssh') {
    if (!/^\/[A-Za-z0-9._/-]*mvl-api-[A-Za-z0-9]+$/.test(remoteDir)) kept.push(`folder ${remoteDir}: its name is not one this app creates, so it was left alone`);
    else { const r = await run('ssh', sshBase(t).concat([t.host, `rm -rf -- ${q(remoteDir)}`])); if (r.code === 0) removed.push(`folder ${t.host}:${remoteDir}`); else kept.push(`folder ${t.host}:${remoteDir}: rm failed (exit ${r.code})`); }
  }
  if (localDir) { try { fs.rmSync(localDir, { recursive: true, force: true }); removed.push('the local run folder'); } catch (e) { kept.push('the local run folder: ' + e.message); } }
  log.line('dispose', removed.length ? 'Removed: ' + removed.join('; ') + '.' : 'Nothing to remove.');
  for (const k of kept) log.line('dispose', 'Kept: ' + k + '.');
  return { removed, kept };
}

// Build on demand (without running), and dispose of every image this app built, on demand.
async function buildOnly(opts) {
  const t = checkTarget(opts.target); const exec = opts.exec || defaultExec;
  const log = new RunLog(opts.logFile, opts.onLine);
  const ctx = buildContext(opts.sharedDir, opts.cliFile);
  const local = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-build-'));
  try {
    writeContext(ctx, path.join(local, 'context'));
    if (t.kind === 'container') {
      const b = await exec('docker', ['build', '--pull', '--label', `${LABEL}=1`, '-t', ctx.tag, path.join(local, 'context')], { log, phase: 'build', signal: opts.signal });
      if (b.code !== 0) throw new Error(b.code === null ? 'Cancelled.' : `docker build failed with exit code ${b.code}.`);
    } else {
      const mk = await exec('ssh', sshBase(t).concat([t.host, 'mktemp -d "${TMPDIR:-/tmp}/mvl-api-XXXXXXXX"']), { log, phase: 'build', signal: opts.signal });
      const dir = mk.out.trim().split('\n').pop();
      if (mk.code !== 0 || !/^\/[A-Za-z0-9._/-]+$/.test(dir || '')) throw new Error('The SSH host did not create a temporary folder.');
      try {
        const c = await exec('scp', scpBase(t).concat([path.join(local, 'context'), `${t.host}:${dir}/`]), { log, phase: 'build', signal: opts.signal });
        if (c.code !== 0) throw new Error('Copying to the SSH host failed.');
        const b = await exec('ssh', sshBase(t).concat([t.host, `docker build --pull --label ${LABEL}=1 -t ${q(ctx.tag)} ${q(dir + '/context')}`]), { log, phase: 'build', signal: opts.signal });
        if (b.code !== 0) throw new Error(`docker build on the host failed with exit code ${b.code}.`);
      } finally { await exec('ssh', sshBase(t).concat([t.host, `rm -rf -- ${q(dir)}`]), { log, phase: 'build' }); }
    }
    log.line('build', `Built ${ctx.tag}.`);
    return { image: ctx.tag, logFile: opts.logFile };
  } finally { fs.rmSync(local, { recursive: true, force: true }); }
}
async function disposeAll(opts) {
  const t = checkTarget(opts.target); const exec = opts.exec || defaultExec;
  const log = new RunLog(opts.logFile, opts.onLine);
  const ssh = (cmd) => exec('ssh', sshBase(t).concat([t.host, cmd]), { log, phase: 'dispose' });
  const list = t.kind === 'ssh' ? await ssh(`docker ps -aq --filter label=${LABEL}=1; echo ---; docker images -q --filter label=${LABEL}=1 | sort -u`) : null;
  let containers = [], images = [];
  if (list) { const [a, b] = list.out.split('---'); containers = (a || '').split(/\s+/).filter(Boolean); images = (b || '').split(/\s+/).filter(Boolean); }
  else { containers = (await exec('docker', ['ps', '-aq', '--filter', `label=${LABEL}=1`], { log, phase: 'dispose' })).out.split(/\s+/).filter(Boolean); images = [...new Set((await exec('docker', ['images', '-q', '--filter', `label=${LABEL}=1`], { log, phase: 'dispose' })).out.split(/\s+/).filter(Boolean))]; }
  const removed = [], kept = [];
  for (const c of containers) { if (!/^[0-9a-f]{6,64}$/.test(c)) continue; const r = t.kind === 'ssh' ? await ssh(`docker rm -f ${q(c)}`) : await exec('docker', ['rm', '-f', c], { log, phase: 'dispose' }); (r.code === 0 ? removed : kept).push('container ' + c); }
  for (const i of images) { if (!/^[0-9a-f]{6,64}$/.test(i)) continue; const r = t.kind === 'ssh' ? await ssh(`docker rmi -f ${q(i)}`) : await exec('docker', ['rmi', '-f', i], { log, phase: 'dispose' }); (r.code === 0 ? removed : kept).push('image ' + i); }
  log.line('dispose', removed.length ? `Removed ${removed.length}: ${removed.join(', ')}.` : 'No containers or images from this app were found.');
  if (kept.length) log.line('dispose', 'Could not remove: ' + kept.join(', ') + '.', 'warn');
  return { removed, kept, logFile: opts.logFile };
}

module.exports = { BASE_IMAGE, LABEL, buildContext, remoteRun, dispose, buildOnly, disposeAll, checkTarget, RunLog, _q: q };
