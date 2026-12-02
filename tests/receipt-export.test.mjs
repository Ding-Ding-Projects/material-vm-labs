import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../companion/renderer/shared/tools/manager-p1-manager.js';
import '../companion/renderer/shared/tools/manager-p1-export.js';

test('receipt exports project nested summary fields before JSON and JSON Lines serialization', () => {
  const receipt = {
    runId: '42', repository: 'example/project', verdict: 'passed',
    password: 'private-marker', machine: { name: 'machine-42', credentials: 'private-marker' },
    dependencies: { tools: 3, settings: 'private-marker' },
    entrypoints: [{ name: 'build', exitCode: 0, environment: 'private-marker' }],
    commit: { value: 'private-marker' }
  };
  const rows = [globalThis.MVLManagerP1.receiptRow(receipt)];
  const spec = { rows, title: 'Receipts', schema: 'mvl.receipts/1' };
  const expected = { runId: '42', repository: 'example/project', verdict: 'passed', machine: { name: 'machine-42' }, dependencies: { tools: 3 }, entrypoints: [{ name: 'build', exitCode: 0 }] };
  assert.deepEqual(JSON.parse(globalThis.MVLExport.toJSON(spec)).items, [expected]);
  assert.deepEqual(JSON.parse(globalThis.MVLExport.toJSONL(spec).trim().split('\n')[1]), expected);
  for (const format of globalThis.MVLExport.formatsFor('records')) {
    if (format.fn) assert.doesNotMatch(format.fn(spec), /private-marker/);
  }
});
