import test from 'node:test';
import assert from 'node:assert/strict';
import '../companion/renderer/shared/tools/manager-p1-bulk.js';

const bulk = globalThis.MVLBulk;

test('range deselection follows the unchecked anchor across an unchecked endpoint', () => {
  const order = ['a', 'b', 'c', 'd'];
  const selected = bulk.selection();
  selected.set(['a', 'b', 'c']);
  selected.toggle('a', order, false);
  selected.toggle('d', order, true);
  assert.deepEqual(selected.ids(), []);
});

test('an interrupted operation is distinguished from remaining unstarted work', async () => {
  const items = ['a', 'b'];
  let stopped = false;
  const results = await bulk.run(items, async () => {
    items.push('outside the reviewed list');
    stopped = true;
    return { status: 'cancelled', detail: 'Cancelled during processing' };
  }, { shouldStop: () => stopped });
  assert.deepEqual(results.map(r => r.status), ['interrupted', 'cancelled']);
  assert.equal(bulk.summarize(results).text, '1 cancelled after starting, 1 not started');
});

test('destructive changes require the two-step confirmation service', async () => {
  assert.equal(await bulk.confirmDestructive({ change: [{ name: 'sample' }], skip: [] }), false);
});
