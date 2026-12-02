// Installing puts the mvl command on the user's PATH; these checks run the real registry code against a
// scratch key, never the real PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const require = createRequire(import.meta.url);
const C = require('../companion/src/shared/cli-path.js');
const win = process.platform === 'win32';
const reg = (...a) => spawnSync('reg.exe', a, { encoding: 'utf8' });

function scratch(type, value) {
  const id = randomBytes(6).toString('hex');
  const sub = `Software\\MvlPathTest-${id}`;
  const local = mkdtempSync(path.join(tmpdir(), 'mvl café '));
  reg('add', `HKCU\\${sub}`, '/f');
  if (type) reg('add', `HKCU\\${sub}`, '/v', 'Path', '/t', type, '/d', value, '/f');
  const saved = { key: process.env.MVL_PATH_KEY, local: process.env.LOCALAPPDATA, path: process.env.PATH };
  process.env.MVL_PATH_KEY = sub;
  process.env.LOCALAPPDATA = local;
  process.env.PATH = path.join(process.env.SystemRoot, 'System32');
  return {
    local,
    read() { const m = /Path\s+(REG_\w+)\s*(.*)/.exec(reg('query', `HKCU\\${sub}`, '/v', 'Path').stdout || ''); return m ? { type: m[1], value: m[2].trim() } : null; },
    source(bat, key = 'abcdef0123456789') {
      const dir = path.join(local, 'MaterialVmLabs', 'source', key);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'mvl.bat'), bat);
      return dir;
    },
    end() {
      reg('delete', `HKCU\\${sub}`, '/f');
      rmSync(local, { recursive: true, force: true });
      process.env.PATH = saved.path;
      process.env.LOCALAPPDATA = saved.local;
      if (saved.key === undefined) delete process.env.MVL_PATH_KEY;
      else process.env.MVL_PATH_KEY = saved.key;
    },
  };
}

test('install adds one entry, keeps the rest and its type, and uninstall restores it exactly', { skip: !win }, () => {
  const before = '%USERPROFILE%\\bin;C:\\Tools;C:\\A B\\c;';
  const s = scratch('REG_EXPAND_SZ', before);
  try {
    const d = s.source('@echo off\r\n');
    assert.equal(C.install(d).pathChanged, true);
    assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: `${before};${C.binDir()}` });
    const updated = s.source('@echo off\r\n', 'fedcba9876543210');
    assert.equal(C.install(updated).pathChanged, false, 'an update never adds it twice');
    assert.match(readFileSync(path.join(C.binDir(), 'mvl.cmd'), 'utf8'), /fedcba9876543210/);
    assert.equal(C.install(updated).pathChanged, false, 'startup repair is idempotent');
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
  try { C.install(s.source('')); assert.deepEqual(s.read(), { type: 'REG_EXPAND_SZ', value: C.binDir() }); } finally { s.end(); }
});

test('an unexpected registry type is left alone and reported', { skip: !win }, () => {
  const s = scratch('REG_DWORD', '7');
  try { assert.throws(() => C.install(s.source('')), /left alone/); assert.equal(s.read().type, 'REG_DWORD'); } finally { s.end(); }
});

test('the launcher passes arguments and the exit code through a path with spaces', { skip: !win }, () => {
  const s = scratch('REG_SZ', 'C:\\x');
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

test('a foreign command on PATH keeps priority and the new entry is not written', { skip: !win }, () => {
  const before = 'C:\\tools';
  const s = scratch('REG_SZ', before);
  try {
    const foreign = path.join(s.local, 'foreign');
    mkdirSync(foreign);
    writeFileSync(path.join(foreign, 'mvl.cmd'), '@echo foreign');
    process.env.PATH = `${process.env.PATH};${foreign}`;
    assert.throws(() => C.install(s.source('')), /retains priority/);
    assert.deepEqual(s.read(), { type: 'REG_SZ', value: before });
    assert.equal(existsSync(path.join(C.binDir(), 'mvl.cmd')), false);
  } finally { s.end(); }
});
