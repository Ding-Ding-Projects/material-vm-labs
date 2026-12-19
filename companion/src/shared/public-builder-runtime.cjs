#!/usr/bin/env node
// Step runner for a public builder. Copied into the source repository as .builder/run.cjs by convert.mjs.
//
// The public builder's log is readable by anyone, so every command's output, every step summary and every
// collected file stays on the runner and goes back only to the source repository:
//
//   node run.cjs env     <actionDir>              load the job environment from steps.json into GITHUB_ENV
//   node run.cjs run     <actionDir> <stepKey>    run one converted step; output goes to a private log file
//   node run.cjs collect <actionDir> <stepKey>    copy files an upload-artifact step named into the output folder
//   node run.cjs deliver <jobKey>                 send the output and the logs to a hidden draft release
//                                                 of the source repository, then prune old drafts
//
// Nothing here prints file names, paths, command lines or command output.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

const PLACEHOLDER = /@@EPB_E(\d+)@@/g;
const TAG_PREFIX = 'builder-run';

function fail(message) {
  console.log(message);
  process.exit(1);
}

function need(name) {
  const value = process.env[name];
  if (!value) fail(`Missing environment value ${name}.`);
  return value;
}

function render(text) {
  return String(text).replace(PLACEHOLDER, (_, n) => process.env[`EPB_E${n}`] ?? '');
}

function readSteps(actionDir) {
  const file = path.join(actionDir, 'steps.json');
  if (!fs.existsSync(file)) fail('The converted step list is missing. Run the converter again.');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function logsDir() {
  const dir = need('EPB_LOGS');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// ---------------------------------------------------------------- env
function loadEnv(actionDir) {
  const spec = readSteps(actionDir);
  const target = need('GITHUB_ENV');
  let count = 0;
  for (const [key, raw] of Object.entries(spec.env || {})) {
    const value = render(raw);
    const delimiter = `EPB_${crypto.randomBytes(12).toString('hex')}`;
    fs.appendFileSync(target, `${key}<<${delimiter}\n${value}\n${delimiter}\n`);
    count++;
  }
  console.log(`Loaded ${count} environment values.`);
}

// ---------------------------------------------------------------- run
function findBash() {
  if (process.platform !== 'win32') return 'bash';
  for (const candidate of [
    'C:\\Program Files\\Git\\bin\\bash.exe',
    'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return 'bash';
}

// Mirrors how GitHub Actions runs each built-in shell.
function shellPlan(shell, body, dir, key) {
  const kind = !shell || shell === 'default' ? (process.platform === 'win32' ? 'pwsh' : 'bash') : shell;
  const lf = body.replace(/\r\n/g, '\n');
  const write = (ext, text) => {
    const file = path.join(dir, `${key}${ext}`);
    fs.writeFileSync(file, text);
    return file;
  };
  const plan = choose();
  plan.file = fs.readdirSync(dir).map((n) => path.join(dir, n)).find((f) => path.basename(f).startsWith(`${key}.`));
  return plan;
  function choose() {
  switch (kind) {
    case 'bash':
      return { cmd: findBash(), args: ['--noprofile', '--norc', '-eo', 'pipefail', write('.sh', lf)] };
    case 'sh':
      return { cmd: 'sh', args: ['-e', write('.sh', lf)] };
    case 'pwsh':
    case 'powershell': {
      const file = write(
        '.ps1',
        `$ErrorActionPreference = 'stop'\n${lf}\nif ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }\n`,
      );
      return { cmd: kind, args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', `. '${file}'`] };
    }
    case 'cmd': {
      const file = write('.cmd', lf.replace(/\n/g, '\r\n'));
      return { cmd: 'cmd.exe', args: ['/D', '/E:ON', '/V:OFF', '/S', '/C', `"CALL "${file}""`], verbatim: true };
    }
    case 'python':
      return { cmd: process.platform === 'win32' ? 'python' : 'python3', args: [write('.py', lf)] };
    default: {
      // A custom shell such as "bash -l {0}".
      if (!kind.includes('{0}')) fail('Unsupported shell in a converted step.');
      const parts = kind.split(/\s+/).filter(Boolean);
      const file = write('.script', lf);
      return { cmd: parts[0], args: parts.slice(1).map((p) => p.replace('{0}', file)) };
    }
  }
  }
}

function runStep(actionDir, key) {
  const spec = readSteps(actionDir);
  const step = spec.steps && spec.steps[key];
  if (!step || step.kind !== 'run') fail('Unknown converted step.');
  const logs = logsDir();
  const scratch = path.join(need('RUNNER_TEMP'), 'epb-scripts');
  fs.mkdirSync(scratch, { recursive: true });
  const name = `${spec.job}-${key}`;
  const plan = shellPlan(step.shell, render(step.body), scratch, name);
  const logFile = path.join(logs, `${name}.txt`);
  const fd = fs.openSync(logFile, 'a');
  const started = Date.now();
  const result = spawnSync(plan.cmd, plan.args, {
    stdio: ['ignore', fd, fd],
    env: { ...process.env, GITHUB_STEP_SUMMARY: path.join(logs, 'step-summary.md') },
    windowsVerbatimArguments: Boolean(plan.verbatim),
    timeout: step.timeoutMinutes ? step.timeoutMinutes * 60000 : undefined,
  });
  fs.closeSync(fd);
  if (plan.file) fs.rmSync(plan.file, { force: true });
  const seconds = Math.round((Date.now() - started) / 1000);
  let code = result.status;
  if (result.error && result.error.code === 'ETIMEDOUT') code = 124;
  else if (result.error) code = 127;
  if (code === null) code = 1;
  console.log(`Step ${key}: ${code === 0 ? 'passed' : `failed with exit code ${code}`} in ${seconds} s. Its output is kept privately.`);
  process.exit(code);
}

// ---------------------------------------------------------------- collect
function globToRegex(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`, process.platform === 'win32' ? 'i' : '');
}

function walk(dir, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.isFile()) out.push(full);
  }
}

function matchFiles(patternsText, root) {
  const include = [];
  const exclude = [];
  for (const line of String(patternsText).split(/\r?\n/)) {
    const p = line.trim();
    if (!p || p.startsWith('#')) continue;
    if (p.startsWith('!')) exclude.push(p.slice(1).trim());
    else include.push(p);
  }
  const toPosix = (p) => p.split(path.sep).join('/');
  const found = new Set();
  for (const raw of include) {
    const abs = path.isAbsolute(raw) ? raw : path.join(root, raw);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      found.add(path.resolve(abs));
      continue;
    }
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
      const files = [];
      walk(abs, files);
      files.forEach((f) => found.add(path.resolve(f)));
      continue;
    }
    const posix = toPosix(abs);
    const firstWild = posix.search(/[*?]/);
    if (firstWild < 0) continue;
    const base = posix.slice(0, posix.lastIndexOf('/', firstWild) + 1) || '/';
    const re = globToRegex(posix);
    const files = [];
    walk(base, files);
    for (const f of files) if (re.test(toPosix(path.resolve(f)))) found.add(path.resolve(f));
  }
  const ex = exclude.map((p) => globToRegex(toPosix(path.isAbsolute(p) ? p : path.join(root, p))));
  return [...found].filter((f) => !ex.some((r) => r.test(toPosix(f)))).sort();
}

function safeName(name) {
  return String(name).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'output';
}

function collect(actionDir, key) {
  const spec = readSteps(actionDir);
  const step = spec.steps && spec.steps[key];
  if (!step || step.kind !== 'collect') fail('Unknown converted step.');
  const name = safeName(process.env.EPB_ARTIFACT_NAME || 'output');
  const files = matchFiles(process.env.EPB_ARTIFACT_PATHS || '', process.cwd());
  const policy = (process.env.EPB_ARTIFACT_IF_NONE || 'warn').toLowerCase();
  if (files.length === 0) {
    if (policy === 'error') fail(`Output step ${key}: no files matched.`);
    console.log(`Output step ${key}: no files matched.`);
    return;
  }
  const dest = path.join(need('EPB_OUT'), name);
  fs.mkdirSync(dest, { recursive: true });
  const used = new Set(fs.readdirSync(dest));
  for (const f of files) {
    let base = path.basename(f);
    if (used.has(base)) base = safeName(path.relative(process.cwd(), f));
    used.add(base);
    fs.copyFileSync(f, path.join(dest, base));
  }
  console.log(`Output step ${key}: kept ${files.length} files for the source repository.`);
}

// ---------------------------------------------------------------- deliver
function gh(args, quiet = true) {
  const r = spawnSync('gh', args, {
    encoding: 'utf8',
    env: { ...process.env, GH_TOKEN: need('EPB_SRC_TOKEN'), GH_PROMPT_DISABLED: '1' },
    maxBuffer: 64 * 1024 * 1024,
  });
  return { ok: r.status === 0, out: r.stdout || '', err: quiet ? '' : r.stderr || '' };
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function deliver(jobKey) {
  const repo = need('EPB_SRC_REPO');
  const sha = process.env.EPB_SRC_SHA || '';
  const runId = need('GITHUB_RUN_ID');
  const attempt = process.env.GITHUB_RUN_ATTEMPT || '1';
  const leg = process.env.EPB_LEG || '0';
  const status = process.env.EPB_JOB_STATUS || 'unknown';
  const keep = Math.max(1, Number(process.env.EPB_KEEP || '10'));
  const out = process.env.EPB_OUT || '';
  const logs = process.env.EPB_LOGS || '';
  const temp = need('RUNNER_TEMP');

  const files = [];
  if (out && fs.existsSync(out)) walk(out, files);
  const assets = [];
  const names = new Set();
  for (const f of files.sort()) {
    let n = path.basename(f);
    if (names.has(n)) n = `${safeName(path.basename(path.dirname(f)))}-${n}`;
    names.add(n);
    if (n !== path.basename(f)) {
      const renamed = path.join(temp, 'epb-renamed', n);
      fs.mkdirSync(path.dirname(renamed), { recursive: true });
      fs.copyFileSync(f, renamed);
      assets.push(renamed);
    } else assets.push(f);
  }
  if (assets.length) {
    const sums = assets.map((a) => `${sha256(a)}  ${path.basename(a)}`).join('\n') + '\n';
    const sumsFile = path.join(temp, 'SHA256SUMS.txt');
    fs.writeFileSync(sumsFile, sums);
    assets.push(sumsFile);
  }
  if (logs && fs.existsSync(logs) && fs.readdirSync(logs).length) {
    const archive = path.join(temp, `logs-${jobKey}-${leg}.tar.gz`);
    const t = spawnSync('tar', ['-czf', archive, '-C', logs, '.'], { stdio: 'ignore' });
    if (t.status === 0) assets.push(archive);
  }
  if (!assets.length) {
    console.log('Nothing to send back.');
    return;
  }

  const tag = `${TAG_PREFIX}${runId}-${attempt}-${jobKey}-${leg}`;
  const title = `Builder run ${runId} ${jobKey}.${leg} (${status})`;
  const notes = [
    'Hidden build output from the public builder. Drafts are visible only to people with write access.',
    '',
    `Source commit: ${sha || 'unknown'}`,
    `Job: ${jobKey}, leg ${leg}, attempt ${attempt}, result: ${status}`,
    `Files: ${assets.length}`,
  ].join('\n');
  const args = ['release', 'create', tag, '-R', repo, '--draft', '--title', title, '--notes', notes];
  if (/^[0-9a-f]{40}$/.test(sha)) args.push('--target', sha);
  const created = gh([...args, ...assets]);
  if (!created.ok) fail('The output could not be sent back to the source repository. Check the token can write releases there.');
  console.log(`Sent ${assets.length} files back to the source repository as a hidden draft release.`);

  // Keep only the newest drafts this builder made.
  const list = gh(['api', `repos/${repo}/releases?per_page=100`, '--jq',
    `[.[] | select(.draft and (.tag_name | startswith("${TAG_PREFIX}")))] | sort_by(.created_at) | reverse | .[${keep}:] | .[].id`]);
  let pruned = 0;
  if (list.ok) {
    for (const id of list.out.split(/\s+/).filter((x) => /^\d+$/.test(x))) {
      if (gh(['api', '-X', 'DELETE', `repos/${repo}/releases/${id}`]).ok) pruned++;
    }
  }
  if (pruned) console.log(`Removed ${pruned} older builder drafts.`);
}

// ---------------------------------------------------------------- main
const [mode, a, b] = process.argv.slice(2);
if (require.main === module) {
  if (mode === 'env') loadEnv(a);
  else if (mode === 'run') runStep(a, b);
  else if (mode === 'collect') collect(a, b);
  else if (mode === 'deliver') deliver(a);
  else fail('Usage: run.cjs env|run|collect|deliver ...');
}

module.exports = { render, globToRegex, matchFiles, shellPlan, safeName };
