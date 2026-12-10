'use strict';
// Local harness profiles: launching another program against a local Ollama model. This is the
// app's own allowlisted orchestration, not something Ollama does. A profile is an executable (from
// a built-in list found on PATH, or picked as a file), an argument list whose only placeholders
// are {model} and {host}, a working folder picked as a folder, and environment variables with
// fixed-format names. There is never a shell, a command string or script text: batch files and
// scripts are refused as executables because they run through a shell.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const HOST = 'http://127.0.0.1:11434';
const PLACEHOLDER = /\{(model|host)\}/g;
const ENV_NAME = /^[A-Z_][A-Z0-9_]{0,63}$/;
const REFUSED_EXT = /\.(bat|cmd|ps1|psm1|sh|bash|zsh|vbs|vbe|js|jse|wsf|wsh|msc|lnk|py|rb|pl|command)$/i;
const RESERVED_ENV = new Set(['PATH', 'PATHEXT', 'COMSPEC', 'SYSTEMROOT', 'WINDIR', 'NODE_OPTIONS', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'DYLD_INSERT_LIBRARIES', 'ELECTRON_RUN_AS_NODE']);

// Built-in profiles. Each names a program people use with Ollama and exactly how it is started.
const BUILTIN = [
  { id: 'ollama-run', name: 'Chat in a terminal (ollama run)', exe: 'ollama', args: ['run', '{model}'], env: [], needsFolder: false, console: true, readyAfterMs: 3000, about: 'Opens Ollama\'s own interactive chat for the model in a new terminal window.' },
  { id: 'aider', name: 'aider (AI pair programming in a folder)', exe: 'aider', args: ['--model', 'ollama_chat/{model}'], env: [{ key: 'OLLAMA_API_BASE', value: '{host}' }], needsFolder: true, console: true, readyAfterMs: 5000, about: 'Starts aider in the chosen project folder, talking to the model through Ollama.' },
  { id: 'opencode', name: 'OpenCode (coding agent in a folder)', exe: 'opencode', args: [], env: [{ key: 'OLLAMA_HOST', value: '{host}' }], needsFolder: true, console: true, readyAfterMs: 5000, about: 'Starts OpenCode in the chosen folder; choose the Ollama model inside OpenCode.' }
];

function validateProfile(p) {
  if (!p || typeof p !== 'object') throw new Error('That is not a profile.');
  const name = String(p.name || '').trim(); if (!name || name.length > 80) throw new Error('Give the profile a name of 1 to 80 characters.');
  if (typeof p.exe !== 'string' || !p.exe) throw new Error('Choose the program with Browse.');
  if (REFUSED_EXT.test(p.exe)) throw new Error('Scripts and batch files run through a shell, so they cannot be a profile\'s program. Choose the program itself.');
  if (p.custom && !path.isAbsolute(p.exe)) throw new Error('A registered program must be a full path chosen with Browse.');
  if (!p.custom && /[\\/]/.test(p.exe)) throw new Error('A built-in profile names its program, not a path.');
  if (!Array.isArray(p.args) || p.args.length > 32) throw new Error('A profile has at most 32 arguments.');
  for (const a of p.args) {
    if (typeof a !== 'string' || a.length > 400) throw new Error('Each argument is text of 400 characters at most.');
    if (/[\u0000-\u001f]/.test(a)) throw new Error('An argument contains a control character.');
    const leftovers = a.replace(PLACEHOLDER, '').match(/\{[^}]*\}/); if (leftovers) throw new Error(`Only {model} and {host} can be filled in; "${leftovers[0]}" is not one of them.`);
    if (/\$\(|`|\$\{|%[A-Za-z_]+%/.test(a)) throw new Error('Arguments are passed as they are, never expanded; remove shell-style expansions such as $(...) or %NAME%.');
  }
  if (!Array.isArray(p.env) || p.env.length > 32) throw new Error('A profile has at most 32 environment variables.');
  for (const e of p.env) {
    if (!ENV_NAME.test(e.key || '')) throw new Error(`"${e.key}" is not an environment variable name (capital letters, digits and _).`);
    if (RESERVED_ENV.has(e.key)) throw new Error(`${e.key} cannot be set by a profile.`);
    if (!e.secret && (typeof e.value !== 'string' || e.value.length > 2000 || /\$\(|`|%[A-Za-z_]+%/.test(e.value))) throw new Error(`The value of ${e.key} must be plain text.`);
  }
  if (p.cwd != null && p.cwd !== '' && (typeof p.cwd !== 'string' || !path.isAbsolute(p.cwd))) throw new Error('Choose the working folder with Browse.');
  return { id: p.id || 'p' + crypto.randomBytes(5).toString('hex'), name, exe: p.exe, args: p.args.slice(), env: p.env.map((e) => ({ key: e.key, value: e.secret ? '' : e.value, secret: !!e.secret })), cwd: p.cwd || '', custom: !!p.custom, builtin: p.builtin || null, needsFolder: !!p.needsFolder, console: p.console !== false, readyAfterMs: Math.max(1000, Math.min(60000, Number(p.readyAfterMs) || 3000)) };
}
const fill = (s, model) => String(s).replace(PLACEHOLDER, (_, k) => (k === 'model' ? model : HOST));
// Finds a program on PATH without a shell.
function which(name, env = process.env) {
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.EXE').split(';').filter((x) => /^\.(exe|com)$/i.test(x)) : [''];
  for (const dir of String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean)) for (const ext of exts) { const f = path.join(dir, name + ext); try { if (fs.statSync(f).isFile()) return f; } catch { /* not here */ } }
  return null;
}

// Preflight: everything the launch needs, and the exact blockers. Nothing is started here.
function preflight(profile, { model, installed, fit, secrets = {}, exists = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } }, dirExists = (d) => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }, resolve = which } = {}) {
  const blockers = [], notes = [];
  const exe = profile.custom ? profile.exe : resolve(profile.exe);
  if (!exe) blockers.push(`${profile.exe} was not found on PATH. Install it, or register the program with Browse.`);
  else if (!exists(exe)) blockers.push(`The program ${exe} no longer exists.`);
  if (!model) blockers.push('Choose a model.');
  else if (installed && !installed.includes(model) && !installed.includes(model + ':latest')) blockers.push(`${model} is not installed. Pull it first.`);
  if (profile.needsFolder && !profile.cwd) blockers.push('Choose the working folder.');
  if (profile.cwd && !dirExists(profile.cwd)) blockers.push(`The folder ${profile.cwd} does not exist.`);
  for (const e of profile.env) if (e.secret && !secrets[e.key]) blockers.push(`Store a value for ${e.key} first; it is kept in the operating-system credential store.`);
  if (fit && fit.verdict === 'Unlikely') notes.push('The fit check says this model is unlikely to run here; it may fail to load.');
  if (fit && fit.verdict === 'Unknown') notes.push('The fit of this model is unknown.');
  const preview = { model, exe: exe || profile.exe, args: profile.args.map((a) => fill(a, model || '')), cwd: profile.cwd || '(the app\'s own folder)', env: profile.env.map((e) => ({ key: e.key, value: e.secret ? '•••• (from the credential store)' : fill(e.value, model || '') })), host: HOST, fit: fit ? fit.verdict : 'Unknown' };
  return { ok: blockers.length === 0, blockers, notes, preview, exe };
}

// Launch: an argument array, no shell, a constructed environment. Ready means still running after
// the profile's wait; an early exit is a failure with its exit code.
function launch(profile, { model, exe, secrets = {}, spawnImpl = spawn, onEvent = () => {} }) {
  return new Promise((resolve) => {
    const env = {};
    for (const k of ['PATH', 'Path', 'PATHEXT', 'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'TEMP', 'TMP', 'LANG', 'TERM']) if (process.env[k]) env[k] = process.env[k];
    for (const e of profile.env) env[e.key] = e.secret ? secrets[e.key] || '' : fill(e.value, model);
    const args = profile.args.map((a) => fill(a, model));
    let child; const t0 = Date.now();
    try { child = spawnImpl(exe, args, { cwd: profile.cwd || undefined, env, shell: false, detached: true, stdio: 'ignore', windowsHide: !profile.console }); }
    catch (e) { return resolve({ ok: false, stage: 'start', error: e.message }); }
    let settled = false;
    const done = (r) => { if (!settled) { settled = true; resolve(r); } };
    child.once('error', (e) => done({ ok: false, stage: 'start', error: e.code === 'ENOENT' ? `${exe} could not be started (not found).` : e.message }));
    child.once('spawn', () => onEvent({ type: 'started', pid: child.pid }));
    child.once('exit', (code, sig) => done({ ok: false, stage: 'ready', error: `The program stopped after ${((Date.now() - t0) / 1000).toFixed(1)} s with ${sig ? 'signal ' + sig : 'exit code ' + code}, before it was ready.` }));
    setTimeout(() => { if (!settled) { try { child.unref(); } catch { /* fine */ } done({ ok: true, pid: child.pid, readyAfterMs: profile.readyAfterMs }); } }, profile.readyAfterMs);
  });
}

// Snapshots: the whole profile list plus the Ollama settings this process sees, before every change.
function snapshot(profiles, reason) {
  const ollamaEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^OLLAMA_(HOST|MODELS|KEEP_ALIVE|NUM_PARALLEL|MAX_LOADED_MODELS|CONTEXT_LENGTH|FLASH_ATTENTION|ORIGINS)$/.test(k)));
  return { id: 's' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), at: new Date().toISOString(), reason, profiles: JSON.parse(JSON.stringify(profiles)), ollamaEnv };
}

module.exports = { HOST, BUILTIN, validateProfile, preflight, launch, snapshot, which, _internal: { fill, REFUSED_EXT } };
