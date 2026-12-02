import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const checker = fileURLToPath(new URL('../scripts/check-vocabulary.mjs', import.meta.url));

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'mvl-owner-lock-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = join(root, 'dictionary.txt');
  const lock = source + '.lock';
  writeFileSync(source, 'synthetic entry\r\n');
  return { root, source, lock };
}

function run({ source, lock, relock = false } = {}) {
  const env = { ...process.env };
  delete env.VOCABULARY_SOURCE;
  delete env.VOCABULARY_LOCK;
  if (source !== undefined) env.VOCABULARY_SOURCE = source;
  if (lock !== undefined) env.VOCABULARY_LOCK = lock;
  const args = relock ? [checker, '--relock'] : [checker];
  const result = spawnSync(process.execPath, args, { env, encoding: 'utf8' });
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

test('only an unconfigured public checkout skips the check', (t) => {
  const { root, lock } = fixture(t);
  assert.match(run().output, /skipped/);
  assert.equal(run().status, 0);
  assert.equal(run({ source: join(root, 'missing') }).status, 1);
  assert.equal(run({ lock }).status, 1);
  assert.equal(run({ relock: true }).status, 1);
  assert.equal(run({ source: checker }).status, 1);
  assert.equal(run({ source: '' }).status, 1);
});

test('a changed entry requires deliberate renewal while line endings are portable', (t) => {
  const { source } = fixture(t);
  assert.match(run({ source }).output, /has no lock/);
  assert.equal(run({ source, relock: true }).status, 0);
  writeFileSync(source, 'synthetic entry\n');
  assert.match(run({ source }).output, /matches/);
  writeFileSync(source, 'different synthetic entry\n');
  const stale = run({ source });
  assert.equal(stale.status, 1);
  assert.match(stale.output, /stale/);
  assert.doesNotMatch(stale.output, /different synthetic entry|[a-f0-9]{64}/);
  assert.equal(run({ source, relock: true }).status, 0);
  assert.equal(run({ source }).status, 0);
});

test('renewal stays beside the dictionary and preserves non-lock files', (t) => {
  const { root, source, lock } = fixture(t);
  const other = join(root, 'other');
  mkdirSync(other);
  assert.equal(run({ source, lock: join(other, 'lock'), relock: true }).status, 1);
  assert.equal(run({ source, lock: source, relock: true }).status, 1);
  writeFileSync(lock, 'unrelated content');
  assert.equal(run({ source, relock: true }).status, 1);
  assert.equal(readFileSync(lock, 'utf8'), 'unrelated content');
  const explicitLock = join(root, 'alternate.lock');
  assert.equal(run({ source, lock: explicitLock, relock: true }).status, 0);
  assert.equal(run({ source, lock: explicitLock }).status, 0);
});

test('a symbolic lock cannot overwrite or read a redirected target', (t) => {
  const { root, source, lock } = fixture(t);
  const target = join(root, 'target');
  writeFileSync(target, 'original');
  try {
    symlinkSync(target, lock, 'file');
  } catch (error) {
    if (error.code === 'EPERM') return t.skip('Symbolic links are unavailable to this account.');
    throw error;
  }
  assert.equal(run({ source }).status, 1);
  assert.equal(run({ source, relock: true }).status, 1);
  assert.equal(readFileSync(target, 'utf8'), 'original');
});
