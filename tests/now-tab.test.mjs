import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const N = require('../companion/renderer/manager/now.js');
const app = readFileSync(new URL('../companion/renderer/manager/app.js', import.meta.url), 'utf8');

test('the tab has a plain-word label, Confusion, with the full name in its tooltip', () => {
  assert.match(app, /\['now', 'Confusion'\]/, 'the section label is a plain word');
  assert.match(app, /pageHead\('now', 'What the app is doing right now', 'Confusion'/);
  assert.match(app, /now: 'Confusion: what the app is doing right now'/);
  assert.match(app, /now: 'monitoring'/, 'it has an icon like every other page');
  assert.match(readFileSync(new URL('../companion/renderer/manager/index.html', import.meta.url), 'utf8'), /<script src="now\.js"><\/script>/);
});

test('idle: each section says so in plain words, nothing is invented', () => {
  const html = N.html({ jobs: [], queue: [], problems: [] });
  assert.match(html, /Nothing is running, nothing is waiting and nothing has gone wrong\./);
  assert.match(html, /Nothing is running\. Start, reset or create a machine/);
  assert.match(html, /The queue is empty\./);
  assert.match(html, /No job has failed since the app started\./);
  for (const [q] of N.HELP) assert.ok(html.includes(q.replace(/'/g, '&#39;')), 'help: ' + q);
});

test('busy: a running build and install, a queued job and a failed job each appear in their own section', () => {
  const html = N.html({
    jobs: [
      { id: 'j1', title: 'Create proof-2', where: 'Lab machine proof-2', steps: [{ name: '1. Check the media', state: 'ok', at: N.clock(16 * 3600 + 59 * 60 + 40) }, { name: '2. Install Windows', state: 'run', at: '17:01:05' }] },
      { id: 'j2', title: 'Fresh build on proof-1', where: 'Lab machine proof-1', steps: [] }
    ],
    queue: [{ id: 'q1', title: 'Start proof-1', blockerTitle: 'Reset proof-1', state: 'waiting' }, { id: 'q2', title: 'Stop runner-1', reason: 'Reset runner-1 did not finish, so this did not run.', blocker: { op: 'reset' }, state: 'paused' }],
    problems: [{ id: 'p1', title: 'Create ubu-agent failed', step: '5. Install guest tools', error: 'The guest did not answer.', when: '19 Dec, 17:02:41', lines: ['17:02:41 [xx] Step 5 of 7: guest tools timed out'], canRetry: true, hasLog: true }]
  });
  const section = (id) => html.slice(html.indexOf(`id="${id}"`), html.indexOf('</section>', html.indexOf(`id="${id}"`)));
  const run = section('now-h-run'), wait = section('now-h-wait'), prob = section('now-h-prob');
  assert.match(run, /Create proof-2/); assert.match(run, /Fresh build on proof-1/);
  assert.match(run, /16:59:40/, 'each step shows the time it was reached');
  assert.match(run, /does not report separate steps/, 'a job with no steps says so instead of inventing some');
  assert.match(wait, /Start proof-1/); assert.match(wait, /Runs after Reset proof-1/);
  assert.match(wait, /data-now="retry" data-id="q2"/, 'a paused action offers Try again'); assert.match(wait, /data-now="run" data-id="q2"/); assert.match(wait, /data-now="cancel" data-id="q2"/);
  assert.match(prob, /Create ubu-agent failed/); assert.match(prob, /Stopped at: 5\. Install guest tools/); assert.match(prob, /guest tools timed out/);
  assert.doesNotMatch(run, /ubu-agent/); assert.doesNotMatch(prob, /proof-2/);
  assert.match(html, /2 jobs running, 2 waiting, 1 problem\./);
});

test('text from jobs is escaped', () => {
  const html = N.html({ jobs: [{ id: 'x', title: '<img src=x onerror=alert(1)>', steps: [] }], queue: [], problems: [] });
  assert.ok(!html.includes('<img src=x'));
});

test('every new visible phrase has a Hong Kong Cantonese translation', () => {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(new URL('../companion/renderer/shared/i18n-zh-hk.js', import.meta.url), 'utf8'), ctx);
  const P = ctx.window.MVLI18nZhHK.phrases;
  const phrases = ['Confusion', 'Confusion: what the app is doing right now', 'Running now', 'Waiting', 'Problems', 'Quick help', 'Run now', 'Try again', 'Open the output', 'Made by you', 'Made by an agent', 'Queue start', 'Queue stop', 'Queue reset', 'See the queue', 'State unknown: the hypervisor did not answer', 'Notices', 'Tools', 'New tab', 'Create', ...N.HELP.flat()];
  const missing = phrases.filter((p) => !P[p]);
  assert.deepEqual(missing, []);
});
