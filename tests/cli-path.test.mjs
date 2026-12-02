// Installing puts the mvl command on the user's PATH; these checks run the real registry code against a
// scratch key, never the real PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
const C = require('../companion/src/shared/cli-path.js');
const win = process.platform === 'win32';
const reg = (...a) => spawnSync('reg.exe', a, { encoding: 'utf8' });

function scratch(type, value, prefix = 'mvl path ') {
  const id = randomBytes(6).toString('hex');
  const sub = `Software\\MvlPathTest-${id}`;
  const local = mkdtempSync(path.join(tmpdir(), prefix));   // a space, on purpose
  reg('add', `HKCU\\${sub}`, '/f');
  if (type) reg('add', `HKCU\\${sub}`, '/v', 'Path', '/t', type, '/d', value, '/f');
  const saved = { k: process.env.MVL_PATH_KEY, l: process.env.LOCALAPPDATA };
  process.env.MVL_PATH_KEY = sub; process.env.LOCALAPPDATA = local;
  return {
    local,
    read() { const m = /Path\s+(REG_\w+)\s*(.*)/.exec(reg('query', `HKCU\\${sub}`, '/v', 'Path').stdout || ''); return m ? { type: m[1], value: m[2].trim() } : null; },
    write(type, value) { reg('add', `HKCU\\${sub}`, '/v', 'Path', '/t', type, '/d', value, '/f'); },
    source(bat, sha = 'abcdef0123456789') { const d = path.join(local, 'MaterialVmLabs', 'source', sha); mkdirSync(d, { recursive: true }); writeFileSync(path.join(d, 'mvl.bat'), bat); return d; },
    end() { reg('delete', `HKCU\\${sub}`, '/f'); rmSync(local, { recursive: true, force: true }); process.env.LOCALAPPDATA = saved.l; if (saved.k === undefined) delete process.env.MVL_PATH_KEY; else process.env.MVL_PATH_KEY = saved.k; },
  };
}

test('install adds one entry, keeps the rest and its type, and uninstall restores it exactly', { skip: !win }, () => {
  const before = '%USERPROFILE%\\bin;C:\\Tools;C:\\A B\\c';
  const s = scratch('REG_EXPAND_SZ', before);
  try {
    const d = s.source('@echo off\r\n');
    assert.equal(C.install(d).pathChanged, true);
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: `${before};${C.binDir()}` });
    const update = s.source('', '0123456789abcdef');
    assert.equal(C.install(update).pathChanged, false, 'an update never adds it twice');
    assert.match(readFileSync(path.join(C.binDir(), 'mvl.cmd'), 'utf8'), /0123456789abcdef/);
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: `${before};${C.binDir()}` });
    assert.equal(C.uninstall().pathChanged, true);
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: before });
    assert.ok(!existsSync(path.join(C.binDir(), 'mvl.cmd')));
  } finally { s.end(); }
});

test('a PATH longer than 1024 characters survives whole', { skip: !win }, () => {
  const before = Array.from({ length: 80 }, (_, i) => `C:\\Programs\\Tool number ${i}\\bin`).join(';');
  assert.ok(before.length > 2000);
  const s = scratch('REG_SZ', before);
  try { C.install(s.source('')); assert.deepEqual(s.read(), { type: 'REG_SZ', value: `${before};${C.binDir()}` }); } finally { s.end(); }
});

test('a person with no user PATH gets one', { skip: !win }, () => {
  const s = scratch();
  try {
    C.install(s.source(''));
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: C.binDir() });
    C.uninstall();
    assert.equal(s.read(), null);
  } finally { s.end(); }
});

test('an unexpected registry type is left alone and reported', { skip: !win }, () => {
  const s = scratch('REG_DWORD', '7');
  try { assert.throws(() => C.install(s.source('')), /left alone/); assert.equal(s.read().type, 'REG_DWORD'); } finally { s.end(); }
});

test('the launcher passes arguments and the exit code through a path with spaces and non-English letters', { skip: !win }, () => {
  const s = scratch('REG_SZ', 'C:\\x', 'mvl path 測試 ');
  try {
    C.install(s.source('@echo off\r\necho got [%~1] [%~2]\r\nexit /b 7\r\n'));
    const r = spawnSync('cmd.exe', ['/d', '/s', '/c', `""${path.join(C.binDir(), 'mvl.cmd')}" ls "two words""`], { encoding: 'utf8', windowsVerbatimArguments: true });
    assert.match(r.stdout, /got \[ls\] \[two words\]/);
    assert.equal(r.status, 7);
  } finally { s.end(); }
});

test('a launcher someone else wrote is not deleted', { skip: !win }, () => {
  const s = scratch('REG_SZ', 'C:\\x');
  try {
    C.install(s.source(''));
    writeFileSync(path.join(C.binDir(), 'mvl.cmd'), '@echo mine');
    C.uninstall();
    assert.ok(existsSync(path.join(C.binDir(), 'mvl.cmd')));
  } finally { s.end(); }
});

test('only a commit-named source folder can be written into the launcher', () => {
  assert.throws(() => C.launcherText('..\\evil & calc'), /unexpected source folder/);
});


test('foreign commands in the managed folder and elsewhere on PATH survive installation', { skip: !win }, () => {
  const s = scratch('REG_SZ', 'C:\\x');
  try {
    const source = s.source('');
    const own = path.join(C.binDir(), 'mvl.cmd');
    mkdirSync(C.binDir(), { recursive: true });
    writeFileSync(own, '@echo mine');
    assert.throws(() => C.install(source), /Another program owns/);
    assert.equal(readFileSync(own, 'utf8'), '@echo mine');
    assert.equal(s.read().value, 'C:\\x');
    rmSync(own);
    const foreign = path.join(s.local, 'Other program');
    mkdirSync(foreign);
    writeFileSync(path.join(foreign, 'mvl.bat'), '@echo other');
    s.write('REG_SZ', foreign);
    assert.throws(() => C.install(source), /Another command already uses the name mvl/);
    assert.equal(s.read().value, foreign);
    assert.equal(readFileSync(path.join(foreign, 'mvl.bat'), 'utf8'), '@echo other');
    assert.ok(!existsSync(own));
  } finally { s.end(); }
});

test('uninstall preserves reused entries and exact separator layout', { skip: !win }, () => {
  const s = scratch();
  try {
    const source = s.source('');
    const before = 'C:\\Tools;;';
    s.write('REG_SZ', before);
    C.install(source);
    assert.equal(s.read().value, `${before};${C.binDir()}`);
    C.uninstall();
    assert.equal(s.read().value, before);
    const reused = `C:\\Tools;"${C.binDir()}";;`;
    s.write('REG_SZ', reused);
    assert.equal(C.install(source).pathChanged, false);
    assert.equal(C.uninstall().pathChanged, false);
    assert.equal(s.read().value, reused);
  } finally { s.end(); }
});

test('uninstall removes only the inserted entry after an unrelated PATH edit', { skip: !win }, () => {
  const s = scratch('REG_SZ', 'C:\\Tools;;');
  try {
    C.install(s.source(''));
    s.write('REG_EXPAND_SZ', `%USERPROFILE%\\bin;;${C.binDir()};C:\\Other;`);
    C.uninstall();
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: '%USERPROFILE%\\bin;;C:\\Other;' });
  } finally { s.end(); }
});

test('registration failure is logged, leaves a retry marker, and is repaired once', { skip: !win }, () => {
  const s = scratch('REG_DWORD', '7');
  try {
    const source = s.source('');
    const pending = path.join(s.local, 'MaterialVmLabs', 'cli-path.pending');
    C.manageRegistration('install', () => ({ dir: source }));
    assert.ok(existsSync(pending));
    assert.match(readFileSync(path.join(path.dirname(pending), 'install.log'), 'utf8'), /unexpected registry type/);
    s.write('REG_SZ', 'C:\\Tools');
    C.manageRegistration('retry', () => ({ dir: source }));
    assert.ok(!existsSync(pending));
    assert.equal(s.read().value, `C:\\Tools;${C.binDir()}`);
    let called = false;
    C.manageRegistration('retry', () => { called = true; });
    assert.equal(called, false);
  } finally { s.end(); }
});

test('only a packaged manager in an actual Squirrel layout qualifies for retry', { skip: !win }, () => {
  const s = scratch();
  try {
    const root = path.join(s.local, 'MaterialVmLabsApp');
    const exec = path.join(root, 'app-0.1.0', 'MaterialVmLabs.exe');
    mkdirSync(path.dirname(exec), { recursive: true });
    writeFileSync(path.join(root, 'Update.exe'), '');
    const env = { LOCALAPPDATA: s.local };
    assert.equal(C.isInstalledManager(exec, true, env), true);
    assert.equal(C.isInstalledManager(exec, false, env), false);
    assert.equal(C.isInstalledManager(exec, true, { ...env, PORTABLE_EXECUTABLE_DIR: s.local }), false);
    assert.equal(C.isInstalledManager(path.join(s.local, 'MaterialVmLabs.exe'), true, env), false);
  } finally { s.end(); }
});
