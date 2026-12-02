import { test } from 'node:test';
import assert from 'node:assert/strict';
import core from '../companion/renderer/shared/tools/personal-core.js';

const rule = { id: 'r01234', label: 'Evening reading', every: true, enabled: true,
  start: '22:00', end: '06:00', setting: 'typeface', value: 'serif', source: 'local' };

test('persisted reading and density rules resume overnight and expire together', () => {
  const rules = [rule, { ...rule, id: 'r56789', setting: 'density', value: 'compact' }];
  const restored = core.importSchedule(JSON.parse(JSON.stringify({ v: 1, rules })));
  const at = hour => core.resolve(restored, new Date(2026, 4, 2, hour)).values;
  assert.equal(at(2).typeface.value, 'serif');
  assert.equal(at(2).density.value, 'compact');
  assert.deepEqual(at(6), {});
});
test('invalid replacement files cannot be mistaken for empty schedules', () => {
  for (const raw of [null, {}, { v: 99, rules: [] }, { v: 1, rules: [null] },
    { v: 1, rules: [rule, rule] }, { v: 1, rules: Array(101).fill(rule) }])
    assert.throws(() => core.importSchedule(raw));
  assert.deepEqual(core.importSchedule([rule]), { v: 1, rules: [rule] });
});
