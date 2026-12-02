import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readReceipts from '../companion/src/manager/read-receipts.js';

test('missing, inaccessible, partial and valid receipt inventories remain distinguishable', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipt-list-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  assert.equal(readReceipts(path.join(dir, 'absent')).error, null);
  const file = path.join(dir, 'unrelated.txt');
  fs.writeFileSync(file, 'ordinary file');
  assert.ok(readReceipts(file).error);
  for (const run of ['in-progress', 'damaged', 'finished']) fs.mkdirSync(path.join(dir, run));
  fs.writeFileSync(path.join(dir, 'damaged', 'receipt.json'), '{');
  fs.writeFileSync(path.join(dir, 'finished', 'receipt.json'), '{"verdict":"passed"}');
  const result = readReceipts(dir);
  assert.equal(result.error, null);
  assert.equal(result.unavailable, 1);
  assert.deepEqual(result.receipts.map(r => [r.runId, r.verdict]), [['finished', 'passed']]);
});
