import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const window = { MVLTools: { register() {} }, MVLChart: {} };
vm.runInNewContext(readFileSync(new URL('../companion/renderer/shared/tools/dev-tools-live.js', import.meta.url), 'utf8'), { window });
const { countMachines, buildPoints } = window.MVLDevLive;

test('counts only known machine states and distinguishes a valid empty list', () => {
  const powers = ['running', 'off', 'unknown', 'unavailable'];
  const rows = powers.map((Power, i) => ({ Power, Runners: i }));
  assert.deepEqual({ ...countMachines(rows) }, { total: 4, running: 1, idle: 1, duty: 3 });
  assert.equal(countMachines([]).total, 0);
  for (const input of [undefined, {}, [null], [{ Power: 'off' }]]) assert.throws(() => countMachines(input));
});

test('plots measured build durations only for terminal build verdicts', () => {
  const base = { verdict: 'passed', hostMinutes: 0, finishedUtc: '2025-01-01T00:00:00Z' };
  const pts = buildPoints([base, { ...base, verdict: 'failed' }, { ...base, verdict: 'skipped' },
    { ...base, hostMinutes: '' }, { ...base, hostMinutes: -1 }, { ...base, kind: 'install' }]);
  assert.equal(pts.passed.length, 1);
  assert.equal(pts.failed.length, 1);
  assert.equal(pts.passed[0].v, 0);
});
