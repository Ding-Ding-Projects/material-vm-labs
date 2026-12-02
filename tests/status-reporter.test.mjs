import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import reporter from '../companion/src/shared/status-reporter.js';

test('reporting is disabled without an explicit trusted provider and commands still work', async () => {
  const hub = reporter.createReporter({
    surface: 'manager', version: '1.0.0',
    loadProvider: () => assert.fail('provider accessed with reporting disabled')
  });
  const operation = await hub.observe('Lab command', () => ({ ok: true }), () => 'succeeded');
  assert.deepEqual(operation, { ok: true });
  assert.deepEqual(hub.snapshot(), { state: 'disabled', latest: 'succeeded' });
});

test('reports observed checkpoints with the same session and finishes after pending checkpoints', async () => {
  const requests = [];
  const hub = reporter.createReporter({
    surface: 'manager', version: '1.0.0', providerPath: resolve('fixture.mjs'),
    loadProvider: async () => ({
      createClient: async (options) => {
        requests.push(options);
        return {
          status: () => ({ lastSuccessAt: '2026-12-01T12:00:00.000Z' }),
          pollAtCheckpoint: async (partial) => requests.push(partial),
          finish: async (status) => requests.push(status)
        };
      }
    })
  });
  await hub.observe('Lab command', async () => ({ privatePath: 'never reported' }), () => 'failed');
  await hub.finish();
  assert.match(requests[0].sessionId, /^material-vm-labs-[a-f0-9-]+$/);
  assert.equal(requests[0].repository, reporter.repository);
  assert.deepEqual(requests.slice(1), [
    { status: 'running', summary: 'Lab command started.' },
    { status: 'waiting', summary: 'Lab command finished with outcome failed.' },
    'waiting'
  ]);
  assert.deepEqual(hub.snapshot(), { state: 'connected', latest: 'failed' });
});

test('provider failure stays unavailable even when a local operation succeeds', async () => {
  const hub = reporter.createReporter({
    surface: 'build', version: '1.0.0', providerPath: resolve('fixture.mjs'),
    loadProvider: async () => { throw new Error('private endpoint'); }
  });
  await hub.observe('Build request', async () => 0, () => 'succeeded');
  await hub.finish();
  assert.deepEqual(hub.snapshot(), { state: 'unavailable', latest: 'succeeded' });
});

test('a healthy probe without successful session delivery is unavailable', async () => {
  const hub = reporter.createReporter({
    surface: 'docs', version: '1.0.0', providerPath: resolve('fixture.mjs'),
    loadProvider: async () => ({
      createClient: async () => ({ status: () => ({ lastSuccessAt: '' }), finish: async () => {} })
    })
  });
  await hub.finish();
  assert.deepEqual(hub.snapshot(), { state: 'unavailable', latest: 'idle' });
});
