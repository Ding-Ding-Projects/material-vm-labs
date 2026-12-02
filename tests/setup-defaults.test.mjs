import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const entry = fileURLToPath(new URL('../src/mvl.ps1', import.meta.url));

test('setup validates, reviews, and preserves machine defaults on rerun and cancellation', {
  skip: process.platform !== 'win32',
}, (t) => {
  const scratch = mkdtempSync(join(tmpdir(), 'mvl-setup-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const home = join(scratch, 'lab data');
  const config = join(home, 'machine-defaults.json');
  function setup(args, input = '') {
    const result = spawnSync('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', entry,
      'setup', '--home', home, ...args,
    ], { input, encoding: 'utf8', timeout: 30_000 });
    assert.ifError(result.error);
    return result;
  }

  const canceled = setup(['--plain'], 'cancel\r\n');
  assert.equal(canceled.status, 1, canceled.stderr);
  assert.equal(existsSync(home), false);

  const initial = setup(['--non-interactive', '--json', '--mem', '12000']);
  assert.equal(initial.status, 0, initial.stderr || initial.stdout);
  assert.deepEqual(JSON.parse(initial.stdout).values, {
    hv: 'auto', mem: 12000, cpus: 4, disk: 96, net: 'nat',
  });
  const unrelated = join(home, 'keep.txt');
  writeFileSync(unrelated, 'keep me');
  const original = readFileSync(config, 'utf8');

  const review = setup(['--plain'], 'auto\r\n1\r\n14000\r\n8\r\n96\r\nnat\r\nback\r\nhostonly\r\nsave\r\n');
  assert.equal(review.status, 0, review.stderr || review.stdout);
  assert.match(review.stdout, /That value is invalid/);
  assert.equal((review.stdout.match(/Review before saving/g) ?? []).length, 2);
  const saved = readFileSync(config, 'utf8');
  assert.deepEqual(JSON.parse(saved), {
    version: 1, hv: 'auto', mem: 14000, cpus: 8, disk: 96, net: 'hostonly',
  });
  assert.notEqual(saved, original);
  assert.equal(readFileSync(unrelated, 'utf8'), 'keep me');

  const rejected = setup(['--non-interactive', '--json', '--net', 'unknown']);
  assert.equal(rejected.status, 2);
  assert.equal(readFileSync(config, 'utf8'), saved);

  const eof = setup(['--plain'], 'virtualbox\r\n');
  assert.equal(eof.status, 1);
  assert.equal(readFileSync(config, 'utf8'), saved);

  const unchanged = setup(['--non-interactive', '--json']);
  assert.equal(unchanged.status, 0, unchanged.stderr || unchanged.stdout);
  assert.equal(JSON.parse(unchanged.stdout).changed, false);

  writeFileSync(config, '{bad json');
  const corrupt = setup(['--non-interactive', '--json']);
  assert.equal(corrupt.status, 1);
  assert.match(JSON.parse(corrupt.stdout).error, /invalid JSON/);
  assert.equal(readFileSync(config, 'utf8'), '{bad json');
});
