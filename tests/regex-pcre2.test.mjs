import assert from 'node:assert/strict';
import test from 'node:test';
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRunner } = require('../companion/renderer/shared/tools/regex-core.js');
const url = new URL('../companion/renderer/shared/tools/regex-pcre2-worker.js', import.meta.url);
test('the real PCRE2 module supports branch reset and bounded named-group comparisons', async () => {
  const runner = createRunner(() => new Worker(url));
  try {
    const r = await runner.run({ pattern: '(?|red(:)|blue(:))', flags: 'u', subject: 'blue:' }, 1500);
    assert.equal(r.ok, true, r.error); assert.equal(r.result.engine, 'PCRE2 10.49 (pcre2-wasm 10.49.3)');
    assert.equal(r.result.match.match, 'blue:'); assert.deepEqual(r.result.match.groups, [':']);
    const bad = await runner.run({ pattern: 'a', flags: 'y', subject: 'a' });
    assert.equal(bad.ok, false); assert.match(bad.error, /distinct PCRE2 flags/);
    const oversized = await runner.run({ pattern: 'a', flags:'u', subject:'a'.repeat(2049) });
    assert.equal(oversized.ok,false);assert.match(oversized.error,/2,048/);
  } finally { runner.dispose(); }
});
