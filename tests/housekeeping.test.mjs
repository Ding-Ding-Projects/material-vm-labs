import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const modulePath = require.resolve('../companion/src/shared/housekeeping.js');
const { openStore } = require(modulePath);
const hour = 3600000;

test('one claim across eight companion processes, restart and a long sleep', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'reminder-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.sqlite');
  let now = new Date(2026, 0, 1, 9).getTime();
  const initial = openStore(file, () => now);
  initial.update('hours', 6);
  now += 3 * hour - 1;
  assert.equal(initial.update('claim', 'ready').delivered, false);
  initial.close();
  now++;
  const script = "const s=require(process.argv[1]).openStore(process.argv[2],()=>Number(process.argv[3]));process.stdout.write(String(s.update('claim','ready').delivered));s.close()";
  const claim = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', script, modulePath, file, String(now)], { windowsHide: true });
    let out = '', err = '';
    child.stdout.on('data', b => { out += b; }); child.stderr.on('data', b => { err += b; });
    child.once('error', reject); child.once('close', code => code ? reject(new Error(err)) : resolve(out));
  });
  const results = await Promise.all(Array.from({ length: 8 }, claim));
  assert.equal(results.filter(x => x === 'true').length, 1);
  const reopened = openStore(file, () => now);
  now += hour * 96;
  assert.equal(reopened.update('claim', 'busy').delivered, false);
  assert.equal(reopened.update('claim', 'ready').delivered, true);
  assert.equal(reopened.update('claim', 'ready').delivered, false);
  reopened.close();
});

test('quiet hours skip an occurrence, snooze and settings survive restart', t => {
  const dir = mkdtempSync(join(tmpdir(), 'reminder-clock-'));
  const file = join(dir, 'test.sqlite');
  let now = new Date(2026, 0, 1, 20).getTime();
  let s = openStore(file, () => now);
  try {
    s.update('quietStart', '22:00'); s.update('quietEnd', '07:00');
    now += 3 * hour;
    assert.equal(s.update('claim', 'ready').delivered, false);
    assert.equal(s.update('read').snoozeUntil, now + 3 * hour);
    now += 9 * hour;
    assert.equal(s.update('claim', 'ready').delivered, true);
    s.update('hours', 6); now += hour; s.update('snooze'); s.close();
    s = openStore(file, () => now);
    assert.equal(s.update('read').hours, 6);
    now += 6 * hour - 1;
    assert.equal(s.update('claim', 'ready').delivered, false);
    now++;
    assert.equal(s.update('claim', 'ready').delivered, true);
    assert.throws(() => s.update('hours', 1));
    s.update('enabled', false); now += 7 * 24 * hour;
    assert.equal(s.update('claim', 'ready').delivered, false);
    assert.equal(s.update('reset').enabled, true);
  } finally { s.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('every native entrypoint connects its own renderer and shared schedule', () => {
  const source = file => readFileSync(new URL('../companion/' + file, import.meta.url), 'utf8');
  for (const role of ['build', 'docs', 'manager']) {
    assert.match(source('src/' + role + '/main.js'), /require\('\.\.\/shared\/housekeeping'\)\.register/);
    assert.match(source('src/' + role + '/preload.js'), /exposeInMainWorld\('mvlReminder'.*housekeeping:update/);
    assert.match(source('renderer/' + role + '/index.html'), /src="\.\.\/shared\/housekeeping\.js"/);
  }
});
