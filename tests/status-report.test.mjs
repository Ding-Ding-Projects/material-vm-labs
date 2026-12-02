import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import receiver from '../integrations/status-receiver/receiver.cjs';
import native from '../companion/src/shared/status-report-ipc.js';
import wire from '../companion/src/shared/status-report-wire.js';
import ssh from '../companion/src/shared/status-report-ssh.js';
const row = {
  kind: 'build',
  id: '117',
  state: 'failed',
  source: 'a'.repeat(40),
  updatedAt: '2026-12-01T09:00:00Z',
};
function setup(response = 'verified') {
  const store = new Map(),
    calls = [],
    submitted = [];
  const records = {
    read: (op) => store.get(op),
    claim(op) {
      if (store.has(op)) return false;
      store.set(op, { state: 'unknown' });
      return true;
    },
    save: (op, v) => store.set(op, v),
  };
  const profile = {
    id: 'fixture',
    host: 'service.invalid',
    port: 22,
    user: 'fixture',
    knownHosts: 'fixture.known_hosts',
    alias: 'mvl-status-fixture',
    fingerprint: 'fixture',
  };
  let drop = false;
  const client = async (sessionId) => ({
    async update(value) {
      submitted.push(value);
      if (response === 'coalesced') return { ok: true, coalesced: true };
      if (response === 'no-record') return { ok: true, status: 200, data: {} };
      const session = { ...value, id: sessionId, updatedAt: '2026-12-02T09:00:00Z' };
      if (response === 'wrong-owner') session.id = randomUUID();
      return { ok: true, status: 200, data: { session } };
    },
    close() {},
  });
  const controller = native.controller({
    profiles: () => [profile],
    snapshot: () => ({ records: [row] }),
    transport: async (p, frame) => {
      assert.equal(p, profile);
      calls.push(frame);
      const result = await receiver.handle(frame, { records, available: () => response !== 'absent', client });
      if (drop && frame.action === 'send') throw new Error('Connection lost after durable write');
      return result;
    },
  });
  return {
    controller,
    submitted,
    calls,
    profile,
    drop: () => {
      drop = true;
    },
  };
}
test('explicit report uses native snapshot, verifies the owner and reconciles a lost response without replaying a write', async () => {
  const { controller: c, calls, submitted, drop } = setup();
  assert.equal((await c.connect('fixture')).state, 'disconnected');
  assert.equal(calls.length, 0);
  c.optIn(true);
  assert.equal((await c.connect('fixture')).state, 'ready');
  const review = c.prepare('build');
  assert.equal(review.row.state, 'failed');
  assert.deepEqual(
    calls.map((f) => f.action),
    ['hello'],
  );
  drop();
  assert.equal((await c.send(review.ticket)).state, 'unknown');
  assert.equal((await c.check(review.ticket)).state, 'acknowledged');
  const next = c.prepare('build');
  assert.equal((await c.send(next.ticket)).state, 'acknowledged');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].evidence[0].state, 'failed');
  assert.ok(calls.filter((f) => f.action === 'read').every((f) => !Object.hasOwn(f, 'row')));
});
test('a bare success, coalesced result or record for another owner is not an acknowledgement', async () => {
  for (const [input, expected] of [
    ['no-record', 'sent-unverified'],
    ['coalesced', 'unknown'],
    ['wrong-owner', 'sent-unverified'],
  ]) {
    const { controller: c } = setup(input);
    c.optIn(true);
    await c.connect('fixture');
    const review = c.prepare('build');
    assert.equal((await c.send(review.ticket)).state, expected);
  }
  const { controller: c } = setup('absent');
  c.optIn(true);
  assert.equal((await c.connect('fixture')).state, 'client-unavailable');
});
test('the transport invokes a fixed SSH subsystem and rejects extra fields, arbitrary URLs and altered records', () => {
  const { profile } = setup();
  const args = ssh.args(profile);
  assert.deepEqual(args.slice(-3), ['-s', 'service.invalid', 'material-status-v1']);
  for (const opt of ['StrictHostKeyChecking=yes', 'IdentityFile=none', 'ForwardAgent=no', 'PermitLocalCommand=no'])
    assert.ok(args.includes(opt));
  const base = { v: 1, nonce: randomUUID(), action: 'send', row, operation: wire.operation(row) };
  assert.throws(() => wire.request({ ...base, command: 'anything' }));
  assert.throws(() => wire.request({ ...base, row: { ...row, url: 'https://example.invalid' } }));
  assert.throws(() => wire.request({ ...base, row: { ...row, state: 'succeeded' } }));
});

test('closing the owner window while readback is pending prevents a new submission', async () => {
  const profile = { id: 'fixture', fingerprint: 'dummy' },
    actions = [];
  let release;
  const c = native.controller({
    profiles: () => [profile],
    snapshot: () => ({ records: [row] }),
    transport: async (_p, frame) => {
      actions.push(frame.action);
      if (frame.action === 'read')
        await new Promise((r) => {
          release = r;
        });
      return {
        v: 1,
        nonce: frame.nonce,
        ...(frame.operation ? { operation: frame.operation } : {}),
        state: frame.action === 'hello' ? 'ready' : 'not-sent',
      };
    },
  });
  c.optIn(true);
  await c.connect('fixture');
  const r = c.prepare('build');
  const pending = c.send(r.ticket);
  c.close();
  release();
  assert.equal((await pending).state, 'disconnected');
  assert.deepEqual(actions, ['hello', 'read']);
});

test('a destination rotation after explicit connection stops before a new report leaves', async () => {
  let fingerprint = 'original';
  const frames = [];
  const c = native.controller({
    profiles: () => [{ id: 'fixture', fingerprint }],
    snapshot: () => ({ records: [row] }),
    transport: async (_profile, frame) => {
      frames.push(frame.action);
      return { v: 1, nonce: frame.nonce, state: 'ready' };
    },
  });
  c.optIn(true);
  assert.equal((await c.connect('fixture')).state, 'ready');
  const review = c.prepare('build');
  fingerprint = 'replacement';
  assert.equal((await c.send(review.ticket)).state, 'readback-unavailable');
  assert.deepEqual(frames, ['hello']);
});
