import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { pull, writeBlobBody } from '../src/MaterialVmLabs/Golden/golden-oci.mjs';

test('sustained blob backpressure keeps writer listeners bounded', async () => {
  const expected = Buffer.alloc(128 * 1024, 41);
  let offset = 0;
  let received = 0;
  let maxErrorListeners = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (offset === expected.length) {
        controller.close();
      } else {
        controller.enqueue(expected.subarray(offset, offset + 1024));
        offset += 1024;
      }
    },
  });
  const out = new Writable({
    highWaterMark: 1,
    write(chunk, encoding, done) {
      assert.deepEqual(chunk, expected.subarray(received, received + chunk.length));
      received += chunk.length;
      maxErrorListeners = Math.max(maxErrorListeners, this.listenerCount('error'));
      setImmediate(done);
    },
  });
  await writeBlobBody(body, out);
  assert.equal(received, expected.length);
  assert.ok(maxErrorListeners > 0 && maxErrorListeners < 10);
});

test('blob transfer preserves read and write failures', async () => {
  const networkError = new Error('synthetic network drop');
  const networkBody = new ReadableStream({ pull(controller) { controller.error(networkError); } });
  const output = new Writable({ write(chunk, encoding, done) { done(); } });
  await assert.rejects(writeBlobBody(networkBody, output), (error) => error === networkError);
  assert.ok(output.destroyed);

  const diskError = new Error('synthetic disk failure');
  let canceled = false;
  const writeBody = new ReadableStream({
    pull(controller) { controller.enqueue(Buffer.alloc(1024)); },
    cancel() { canceled = true; },
  });
  const brokenOutput = new Writable({
    highWaterMark: 1,
    write(chunk, encoding, done) { setImmediate(done, diskError); },
  });
  await assert.rejects(writeBlobBody(writeBody, brokenOutput), (error) => error === diskError);
  assert.ok(canceled);
});

test('a stalled response is canceled and reported as retryable', { timeout: 1500 }, async (t) => {
  let elapsed = 0;
  t.mock.method(Date, 'now', () => elapsed);
  t.mock.timers.enable({ apis: ['setInterval'] });
  let canceled = false;
  const stalledBody = new ReadableStream({ cancel() { canceled = true; } });
  const output = new Writable({ write(chunk, encoding, done) { done(); } });
  const rejected = assert.rejects(writeBlobBody(stalledBody, output), /^Error: stalled$/);
  await new Promise(setImmediate);
  elapsed = 121000;
  t.mock.timers.tick(10000);
  await rejected;
  assert.ok(canceled);
  assert.ok(output.destroyed);
});

test('an incomplete blob resumes and the finished bytes must match their SHA-256', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mvl-oci-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const data = Buffer.from('known bytes used for the resumed transfer');
  const digest = createHash('sha256').update(data).digest('hex');
  let corrupt = false;
  const ranges = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.includes('/token?')) return Response.json({ token: 'unused-fixture' });
    if (url.includes('/manifests/')) {
      const title = corrupt ? 'wrong.bin' : 'good.bin';
      return Response.json({ layers: [{ digest: 'sha256:' + digest, size: data.length, annotations: { 'org.opencontainers.image.title': title } }] });
    }
    ranges.push(options.headers.Range);
    if (corrupt) return new Response(Buffer.alloc(data.length));
    if (!options.headers.Range) return new Response(data.subarray(0, 8));
    return new Response(data.subarray(8), { status: 206 });
  });

  await pull('example.invalid/owner/image:run-1', dir);
  assert.deepEqual(ranges, [undefined, 'bytes=8-']);
  assert.deepEqual(await readFile(path.join(dir, 'good.bin')), data);

  corrupt = true;
  await assert.rejects(pull('example.invalid/owner/image:run-2', dir), /does not match its registry SHA-256/);
  assert.deepEqual(await readdir(dir), ['good.bin']);
});
