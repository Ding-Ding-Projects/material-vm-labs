import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const core = require('../companion/src/shared/problem-log-core.js');
const T0 = Date.parse('2026-12-19T12:00:00Z');
const H = core.HOUR;

// A fake GitHub behind `gh api`: one account, repositories, and a contents store with optional faults.
function fakeGitHub(o = {}) {
  const files = new Map(); const calls = [];
  const repo = Object.assign({ id: 77, name: 'log', private: true, visibility: 'private', owner: { id: 5, login: 'me', type: 'User' }, permissions: { push: true } }, o.repo || {});
  const gh = async (args, opts = {}) => {
    calls.push(args.join(' '));
    if (args[0] !== 'api') return { code: 1, stdout: '', stderr: 'unexpected' };
    if (args[1] === 'user') return { code: 0, stdout: JSON.stringify({ id: o.userId || 5, login: o.login || 'me' }) };
    if (args[1] === 'repos/me/log') return o.repoGone ? { code: 1, stdout: '', stderr: 'Not Found' } : { code: 0, stdout: JSON.stringify(repo) };
    if (args[1] === '-X' && args[2] === 'PUT') {
      if (o.putFails) { o.putFails -= 1; return { code: 1, stdout: '', stderr: 'HTTP 502' }; }
      const body = JSON.parse(opts.input); files.set(args[3], Buffer.from(body.content, 'base64').toString('utf8'));
      if (o.loseAnswer) { o.loseAnswer = false; return { code: null, stdout: '', stderr: '' }; }
      return { code: 0, stdout: '{}' };
    }
    const m = /^repos\/me\/log\/contents\/(.+)$/.exec(args[1]);
    if (m) { const k = 'repos/me/log/contents/' + m[1]; return files.has(k) ? { code: 0, stdout: JSON.stringify({ content: Buffer.from(files.get(k)).toString('base64') }) } : { code: 1, stdout: '', stderr: 'Not Found' }; }
    return { code: 1, stdout: '', stderr: 'unexpected ' + args.join(' ') };
  };
  return { gh, files, calls, repo };
}
const ready = () => Object.assign(core.emptyState(), { enabled: true, autoSend: true, destination: { owner: 'me', repo: 'log', ownerId: 5, repoId: 77, account: 'me', accountId: 5 } });
let n = 0; const makeId = () => 'b' + (++n);

test('problems are cleaned before they are kept: no paths, addresses, e-mails, tokens or passwords', () => {
  const t = core.clean('Failed at C:\\Users\\Pat\\lab\\x.vmx and /home/pat/a.log for pat@example.com via https://lab.test/x?k=1 on 192.168.1.20 token ghp_abcdefghijklmnopqrstuvwxyz012345 password hunter2 key=ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef0123');
  for (const bad of ['Users\\Pat', '/home/pat', 'pat@example.com', 'lab.test', '192.168.1.20', 'ghp_', 'hunter2', 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef0123']) assert.ok(!t.includes(bad), bad + ' was removed: ' + t);
  assert.ok(core.clean('x'.repeat(500)).length <= 200);
});

test('a burst of the same failure is one group with a count, first and last time; off keeps nothing', () => {
  const off = core.emptyState(); core.record(off, { category: 'reset', code: 1, message: 'm' }, T0); assert.deepEqual(off.pending, {});
  const s = ready();
  for (let i = 0; i < 50; i++) core.record(s, { category: 'reset', code: 1, message: 'Reset failed ' + i, version: '0.1.0' }, T0 + i * 1000);
  core.record(s, { category: 'start', code: 2, message: 'Start failed' }, T0);
  const g = s.pending['reset:1'];
  assert.equal(Object.keys(s.pending).length, 2); assert.equal(g.count, 50);
  assert.equal(g.first, new Date(T0).toISOString()); assert.equal(g.last, new Date(T0 + 49000).toISOString()); assert.equal(g.version, '0.1.0');
});

test('a send checks first, writes one batch and reads it back; at most one automatic send an hour', async () => {
  const s = ready(); const f = fakeGitHub();
  core.record(s, { category: 'reset', code: 1, message: 'x' }, T0);
  const r = await core.send(s, f.gh, { now: T0, makeId });
  assert.equal(r.sent, true); assert.equal(f.files.size, 1);
  assert.match(r.path, /^problems\/2026\/12\/b\d+\.json$/);
  assert.deepEqual(s.pending, {}); assert.equal(s.inFlight, null); assert.equal(s.history.length, 1);
  core.record(s, { category: 'reset', code: 1, message: 'y' }, T0 + 1000);
  assert.match(core.blocked(s, T0 + 30 * 60 * 1000), /one automatic send an hour/);
  assert.equal(core.blocked(s, T0 + H + 1), '');
  assert.equal(core.blocked(s, T0 + 60 * 1000, { manual: true }), '', 'Send now is not held by the hourly limit');
});

test('a lost answer never makes a duplicate: the retry reuses the batch id and finds it already written', async () => {
  const s = ready(); const f = fakeGitHub({ loseAnswer: true });
  core.record(s, { category: 'start', code: 3, message: 'x' }, T0);
  const r1 = await core.send(s, f.gh, { now: T0, makeId });
  const id = s.inFlight && s.inFlight.id;
  assert.equal(r1.sent, true, 'the read-back proved the lost answer had landed');
  assert.equal(f.calls.filter((c) => c.startsWith('api -X PUT')).length, 1);
  assert.equal(id, null);
  const s2 = ready(); const f2 = fakeGitHub({ putFails: 1 });
  core.record(s2, { category: 'start', code: 3, message: 'x' }, T0);
  const a = await core.send(s2, f2.gh, { now: T0, makeId }); assert.equal(a.sent, false);
  const keep = s2.inFlight.id; assert.ok(s2.nextAttempt, 'it backs off after a problem');
  assert.match(core.blocked(s2, T0 + 1000), /Waiting before the next try/);
  const b = await core.send(s2, f2.gh, { now: T0 + 6 * 60 * 1000, makeId }); assert.equal(b.sent, true);
  assert.equal(b.batch.id, keep, 'the retry used the same batch id'); assert.equal(f2.files.size, 1);
});

test('a changed account, a renamed or public repository or lost write access pauses before anything is written', async () => {
  for (const [name, o, re] of [
    ['account', { userId: 9, login: 'other' }, /account changed/],
    ['public', { repo: { private: false, visibility: 'public' } }, /no longer private/],
    ['replaced', { repo: { id: 78 } }, /not the repository/],
    ['access', { repo: { permissions: { push: false } } }, /cannot write/],
    ['gone', { repoGone: true }, /cannot be read/]
  ]) {
    const s = ready(); const f = fakeGitHub(o);
    core.record(s, { category: 'x', code: 1, message: 'm' }, T0);
    const r = await core.send(s, f.gh, { now: T0, makeId });
    assert.equal(r.sent, false, name); assert.match(s.paused, re, name);
    assert.equal(f.calls.filter((c) => c.includes('PUT')).length, 0, name + ': nothing written');
    assert.match(core.blocked(s, T0 + 2 * H), re, name + ': stays paused until resumed');
  }
});

test('the state file survives a restart, and a damaged one starts clean', async () => {
  const s = ready(); core.record(s, { category: 'reset', code: 1, message: 'm' }, T0);
  const back = core.normalise(JSON.parse(JSON.stringify(s)));
  assert.equal(back.pending['reset:1'].count, 1); assert.equal(back.destination.repoId, 77);
  assert.deepEqual(core.normalise({ version: 99 }), core.emptyState());
  const ipc = require('../companion/src/shared/problem-log-ipc.js');
  const dir = mkdtempSync(join(tmpdir(), 'pl-'));
  try {
    const one = ipc.register(null, { getPath: () => dir, getVersion: () => '0.1.0' }, { findGh: () => null, tickMs: 1e9 });
    await one.handlers.setEnabled({ on: true }); await one.handlers.record({ category: 'reset', code: 1, message: 'at C:\\Users\\Pat\\x' }); one.stop();
    const saved = readFileSync(join(dir, 'problem-log', 'state.json'), 'utf8');
    assert.ok(!saved.includes('Pat'), 'nothing personal is stored');
    const two = ipc.register(null, { getPath: () => dir, getVersion: () => '0.1.0' }, { findGh: () => null, tickMs: 1e9 });
    assert.equal((await two.handlers.status()).queued, 1); two.stop();
    await assert.rejects(two.handlers.setAutoSend({ on: true }), /private repository first/);
    await assert.rejects(two.handlers.clear({}), /Confirm/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
