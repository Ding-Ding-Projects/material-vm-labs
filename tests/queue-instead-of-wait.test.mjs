import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Q = require('../companion/renderer/shared/queue.js');
function storage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; }

test('a queued action waits for its blocker and starts by itself when it succeeds, one at a time', async () => {
  const ran = [];
  const q = Q.create({ storage: storage(), resolve: (a) => () => ran.push(a.op + ':' + a.name) });
  q.add({ title: 'Start proof-1', hold: 'proof-1', blockerTitle: 'Reset proof-1', action: { op: 'start', name: 'proof-1' } });
  q.add({ title: 'Stop proof-1', hold: 'proof-1', blockerTitle: 'Reset proof-1', action: { op: 'stop', name: 'proof-1' } });
  assert.equal(q.position(q.list()[1].id), 2);
  assert.equal(Q.ordinal(1), '1st in line'); assert.equal(Q.ordinal(2), '2nd in line'); assert.equal(Q.ordinal(11), '11th in line'); assert.equal(Q.ordinal(23), '23rd in line');
  q.release('other', true);
  assert.deepEqual(ran, [], 'another machine ending starts nothing');
  await q.release('proof-1', true);
  assert.deepEqual(ran, ['start:proof-1'], 'only the first waiting action starts; it takes the hold itself');
  assert.equal(q.list().length, 1);
  assert.equal(q.list()[0].blockerTitle, 'Start proof-1', 'the next one now waits for the action that just started');
  await q.release('proof-1', true);
  assert.deepEqual(ran, ['start:proof-1', 'stop:proof-1']);
  assert.equal(q.list().length, 0);
});

test('a failed blocker pauses the queued action with Try again, Run now and Cancel', async () => {
  const ran = [];
  const q = Q.create({ storage: storage(), resolve: (a) => () => ran.push(a.op) });
  const it = q.add({ title: 'Start proof-1', hold: 'proof-1', blockerTitle: 'Reset proof-1', action: { op: 'start', name: 'proof-1' }, blocker: { op: 'reset', name: 'proof-1' } });
  q.release('proof-1', false);
  const paused = q.list()[0];
  assert.equal(paused.state, 'paused');
  assert.match(paused.reason, /Reset proof-1 did not finish/);
  assert.deepEqual(ran, [], 'nothing runs after a failure');
  await q.retry(it.id);
  assert.deepEqual(ran, ['reset'], 'Try again runs the failed job again');
  assert.equal(q.list()[0].state, 'waiting', 'and the action waits for it once more');
  await q.runNow(it.id);
  assert.deepEqual(ran, ['reset', 'start']);
  const b = q.add({ title: 'Start x', hold: 'x', action: { op: 'start', name: 'x' } });
  assert.equal(q.cancel(b.id), true); assert.equal(q.list().length, 0); assert.equal(q.cancel(b.id), false);
});

test('the queue survives a reload, and a waiting action comes back paused instead of running', async () => {
  const st = storage(); const ran = [];
  const q1 = Q.create({ storage: st, storageKey: 'k', resolve: () => () => ran.push(1) });
  q1.add({ title: 'Reset proof-1', hold: 'proof-1', blockerTitle: 'Start proof-1', action: { op: 'reset', name: 'proof-1' } });
  const q2 = Q.create({ storage: st, storageKey: 'k', resolve: () => () => ran.push(2) });
  const [x] = q2.list();
  assert.equal(x.title, 'Reset proof-1'); assert.equal(x.state, 'paused'); assert.match(x.reason, /app closed/);
  await q2.release('proof-1', true);
  assert.deepEqual(ran, [], 'a paused action never starts by itself');
  st.m.set('k', '{not json'); assert.deepEqual(Q.create({ storage: st, storageKey: 'k' }).list(), [], 'a damaged record is ignored');
});

test('the manager never greys out Start, Stop or Reset only because the machine is busy', () => {
  const app = readFileSync(new URL('../companion/renderer/manager/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /\$\{!ready \|\| busy \? 'disabled' : ''\}>\$\{icon\(on \? 'stop'/, 'the power button is not disabled while busy');
  assert.doesNotMatch(app, /data-act="reset" data-n="\$\{nm\}" \$\{!ready \|\| busy/, 'the reset button is not disabled while busy');
  assert.match(app, /'Queue start'/); assert.match(app, /'Queue stop'/); assert.match(app, /Queue reset/);
  assert.match(app, /Runs after/);
  assert.match(app, /queue\.release\(holdKey, !!r\.ok\)/, 'a finished job releases the queue');
  assert.match(app, /superConfirm\(\{ action: `Queue: stop/, 'a risky stop is confirmed when it is queued');
  assert.match(app, /superConfirm\(\{ action: `Queue: reset/, 'a reset is confirmed when it is queued');
  assert.match(readFileSync(new URL('../companion/renderer/manager/index.html', import.meta.url), 'utf8'), /<script src="\.\.\/shared\/queue\.js"><\/script>/);
});
