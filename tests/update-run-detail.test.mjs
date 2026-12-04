// "Update coming soon" build detail: job and step mapping, run segments, problem ordering and
// line links, the log reader, rate-limit pacing, IPC argument validation, and the console's ANSI and
// marker parsing. Everything runs against recorded fixtures in tests/fixtures/update-run; no test
// touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const D = require(join(root, 'companion/src/shared/update-run-detail.js'));
const RL = require(join(root, 'companion/renderer/shared/tools/records-run-log.js'));
const fx = (name) => readFileSync(join(root, 'tests/fixtures/update-run', name), 'utf8');
const json = (name) => JSON.parse(fx(name));
const NOW = Date.parse('2026-12-04T02:42:20Z');
const REPO = 'Ding-Ding-Projects/material-vm-labs';
const RUN = json('run.json');

// A fetch that answers from recorded fixtures and records every request it was given.
function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, headers: { ...(init && init.headers) } });
    for (const [re, answer] of routes) {
      const m = re.exec(url);
      if (m) { const a = typeof answer === 'function' ? answer(m, init, calls) : answer; return a; }
    }
    return new Response('not found', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}
const rateHeaders = (remaining, reset = Math.floor(NOW / 1000) + 3600) => ({ 'x-ratelimit-limit': '60', 'x-ratelimit-remaining': String(remaining), 'x-ratelimit-reset': String(reset), 'content-type': 'application/json' });
const ok = (body, remaining = 50) => new Response(JSON.stringify(body), { status: 200, headers: rateHeaders(remaining) });
const manualTimers = () => { const q = []; return { q, setTimer: (fn, t) => { q.push({ fn, t }); return q.length; }, clearTimer: () => {} }; };

test('jobs map to states, runner, durations and a real step fraction', () => {
  const jobs = D.mapJobs(json('jobs-running.json').jobs, NOW);
  assert.deepEqual(jobs.map((j) => j.state), ['done', 'skipped', 'running', 'skipped']);
  const rel = jobs[2];
  assert.equal(rel.runner, 'GitHub Actions 1000121782');
  assert.deepEqual(rel.progress, { finished: 9, total: 17 });
  assert.deepEqual({ position: rel.current.position, of: rel.current.of, name: rel.current.name }, { position: 10, of: 17, name: 'build-installer.bat /s' });
  assert.equal(rel.durationMs, NOW - Date.parse('2026-12-04T02:34:40Z'));
  assert.equal(jobs[1].durationMs, null, 'a skipped job has no duration');
  assert.equal(rel.steps.find((s) => s.state === 'waiting').durationMs, null, 'a waiting step has no duration');
  assert.match(rel.url, /\/actions\/runs\/\d+\/job\/144772026755$/);
  assert.equal(D.mapJob({ id: 1, status: 'completed', conclusion: 'success', html_url: 'javascript:alert(1)', steps: [] }, NOW).url, null, 'only a GitHub job address is kept');
});

test('counts and one segment per job, with the update feed last', () => {
  const jobs = D.mapJobs(json('jobs-running.json').jobs, NOW);
  assert.deepEqual(D.countJobs(jobs), { done: 1, running: 1, waiting: 0, failed: 0, skipped: 2 });
  const segs = D.segments(jobs, 'building');
  assert.equal(segs.length, jobs.length + 1);
  assert.equal(segs[0].fill, 1);
  assert.equal(segs[2].state, 'running');
  assert.equal(segs[2].fill, 9 / 17, 'a running segment is filled only by finished steps');
  assert.deepEqual(segs.at(-1), { key: 'feed', name: 'Update feed moved', state: 'waiting', fill: 0 });
  assert.equal(D.segments(jobs, 'publishing').at(-1).state, 'running');
  assert.equal(D.segments(jobs, 'failed').at(-1).state, 'skipped');
  for (const s of segs) assert.ok(s.fill >= 0 && s.fill <= 1);
});

test('problems: newest first, a failed run leads with its first failure, each linked to its log line', () => {
  const jobs = D.mapJobs(json('jobs-failed.json').jobs, NOW);
  const rel = jobs.find((j) => j.name === 'release');
  const lines = D.logLines(fx('log-release-failed.txt'));
  const logs = { [rel.id]: { lines, owners: D.assignSteps(lines, rel.steps), truncated: false } };
  const annotations = { [jobs[0].id]: json('annotations-inventory.json'), [rel.id]: json('annotations-release-failed.json') };
  const p = D.buildProblems({ jobs, annotations, logs, runFailed: true });
  assert.equal(p.length, 4);
  assert.equal(p[0].message, 'MSB3073: The command "squirrel --releasify" exited with code 1.');
  assert.equal(p[0].first, true);
  assert.equal(p[0].stepNumber, 10);
  assert.equal(p[0].stepName, 'build-installer.bat /s');
  // The step opens with its "##[group]Run" line; the error is the 8th line of the step.
  assert.equal(p[0].line, 8);
  assert.equal(p[0].precision, 'line');
  assert.equal(p[0].url, `${rel.url}#step:10:8`);
  assert.ok(p[0].excerpt.some((t) => t.includes('##[error]MSB3073')));
  // After the leading failure: the rest newest first (release job finished last, later annotation first).
  assert.deepEqual(p.slice(1).map((x) => [x.jobName, x.level]), [['release', 'warning'], ['release', 'failure'], ['select-runner / inventory', 'warning']]);
  // The inventory job's log was not read, so its warning links to the job, not a guessed line.
  assert.equal(p[3].precision, 'job');
  assert.equal(p[3].url, jobs[0].url);
  // Not a failed run: plain newest-first order.
  const q = D.buildProblems({ jobs, annotations, logs, runFailed: false });
  assert.equal(q[0].level, 'warning');
});

test('a truncated log never claims a line number it cannot know', () => {
  const jobs = D.mapJobs(json('jobs-failed.json').jobs, NOW);
  const rel = jobs.find((j) => j.name === 'release');
  const all = D.logLines(fx('log-release-failed.txt'));
  const tail = all.slice(all.findIndex((l) => l.text.includes('Writing Squirrel')));
  const where = D.locate({ lines: tail, truncated: true }, rel.steps, { level: 'failure', message: 'Process completed with exit code 1.' });
  assert.equal(where.step, 10);
  assert.equal(where.line, null);
});

test('rate limits: budget spread over the hour, wait for reset when spent, back off after failures', () => {
  const reset = NOW + 3600 * 1000;
  assert.equal(D.nextDelay({ rate: null, now: NOW }), D.MIN_POLL_MS);
  // 60 left, 8 kept back, 3 calls a poll: 17 polls over an hour.
  assert.equal(D.nextDelay({ rate: { remaining: 60, resetAt: reset, retryAfterMs: null }, now: NOW, callsPerPoll: 3 }), Math.ceil(3600000 / 17));
  // Budget spent: wait until the window resets.
  assert.equal(D.nextDelay({ rate: { remaining: 9, resetAt: NOW + 20 * 60000, retryAfterMs: null }, now: NOW, callsPerPoll: 3 }), 20 * 60000 + 1000);
  // Retry-After is honoured.
  assert.equal(D.nextDelay({ rate: { remaining: null, resetAt: null, retryAfterMs: 120000 }, now: NOW }), 120000);
  // Failures double the wait, capped.
  assert.equal(D.nextDelay({ rate: null, now: NOW, failures: 1 }), 30000);
  assert.equal(D.nextDelay({ rate: null, now: NOW, failures: 3 }), 120000);
  assert.equal(D.nextDelay({ rate: null, now: NOW, failures: 20 }), D.MAX_POLL_MS);
  const r = D.readRate(new Headers({ 'x-ratelimit-remaining': '7', 'x-ratelimit-reset': '1796355417', 'retry-after': '30' }), NOW);
  assert.deepEqual([r.remaining, r.resetAt, r.retryAfterMs], [7, 1796355417000, 30000]);
});

test('IPC arguments are validated strictly', () => {
  const jobs = json('jobs-running.json').jobs;
  assert.equal(D.validWatch(true), true);
  for (const bad of ['true', 1, null, undefined, {}]) assert.throws(() => D.validWatch(bad));
  assert.equal(D.validJobId(144772026755, jobs), 144772026755);
  for (const bad of ['144772026755', 0, -1, 1.5, NaN, 2 ** 60, null]) assert.throws(() => D.validJobId(bad, jobs));
  assert.throws(() => D.validJobId(12345, jobs), /not part of the build/);
  const links = { run: 'https://github.com/o/r/actions/runs/1', 'job:5': 'x', 'problem:0': 'y' };
  assert.equal(D.validLinkKey('job:5', links), 'job:5');
  for (const bad of ['job:6', 'https://evil.example', 'problem:-1', 'toString', '__proto__', 5, '', 'job:5 ']) assert.throws(() => D.validLinkKey(bad, links));
});

test('controller: running run reads jobs and annotations once, says the running log is not published yet, sends no token', async () => {
  const timers = manualTimers();
  const jobsBody = json('jobs-running.json');
  const fetch = fakeFetch([
    [/\/actions\/runs\/\d+\/jobs/, () => ok(jobsBody)],
    [/\/check-runs\/144771971068\/annotations/, () => ok(json('annotations-inventory.json'))],
    [/\/actions\/jobs\/144772026755\/logs/, () => new Response('<Error><Code>BlobNotFound</Code></Error>', { status: 404, headers: rateHeaders(47) })],
    [/\/actions\/jobs\/144771971068\/logs/, () => new Response(fx('log-inventory.txt'), { status: 200 })]
  ]);
  let changes = 0;
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => NOW, onChange: () => changes++, ...timers });
  c.setRun({ runId: RUN.id, phase: 'building', url: RUN.html_url });
  assert.equal(fetch.calls.length, 0, 'nothing is read until someone watches');
  c.setWatch(true);
  await c.poll();
  const v = c.view();
  assert.equal(v.jobs.length, 4);
  assert.equal(v.console.jobId, 144772026755, 'the running job is selected first');
  assert.equal(v.console.status, 'not-published');
  assert.equal(v.console.text, '');
  assert.equal(v.problems.length, 1);
  assert.equal(v.problems[0].link, 'problem:0');
  assert.ok(!('url' in v.problems[0]), 'addresses stay in the main process');
  for (const call of fetch.calls) {
    assert.ok(!Object.keys(call.headers).some((k) => /authorization|cookie/i.test(k)), 'no credentials are sent');
    assert.match(call.url, /^https:\/\/api\.github\.com\/repos\/Ding-Ding-Projects\/material-vm-labs\//);
  }
  assert.equal(timers.q.length, 1, 'one next poll is scheduled');
  assert.ok(timers.q[0].t >= D.MIN_POLL_MS);
  // Second poll: annotations are not read again.
  const before = fetch.calls.filter((x) => /annotations/.test(x.url)).length;
  await c.poll();
  assert.equal(fetch.calls.filter((x) => /annotations/.test(x.url)).length, before);
  // Choosing the finished job shows its full log.
  c.select(144771971068);
  await c.poll();
  const w = c.view();
  assert.equal(w.console.status, 'complete');
  assert.match(w.console.text, /Runner inventory/);
  assert.throws(() => c.select(999), /not part of the build/);
  assert.equal(c.linkFor('job:144771971068'), json('jobs-running.json').jobs[0].html_url);
  assert.throws(() => c.linkFor('https://example.com'));
  // Stop watching: no further poll is scheduled.
  const n = timers.q.length;
  c.setWatch(false);
  assert.equal(timers.q.length, n);
  assert.ok(changes > 0);
});

test('controller: a failed run leads with its first problem and reads the failed job log', async () => {
  const timers = manualTimers();
  const fetch = fakeFetch([
    [/\/actions\/runs\/\d+\/jobs/, () => ok(json('jobs-failed.json'))],
    [/\/check-runs\/144771971068\/annotations/, () => ok(json('annotations-inventory.json'))],
    [/\/check-runs\/144772026755\/annotations/, () => ok(json('annotations-release-failed.json'))],
    [/\/actions\/jobs\/144772026755\/logs/, () => new Response(fx('log-release-failed.txt'), { status: 200 })]
  ]);
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => NOW, ...timers });
  c.setRun({ runId: RUN.id, phase: 'failed', url: RUN.html_url });
  c.setWatch(true);
  await c.poll();
  const v = c.view();
  assert.equal(v.counts.failed, 1);
  assert.equal(v.console.jobId, 144772026755);
  assert.equal(v.console.status, 'complete');
  assert.equal(v.problems[0].first, true);
  assert.equal(c.linkFor(v.problems[0].link), `${json('jobs-failed.json').jobs[2].html_url}#step:10:8`);
  // Everything is in: no more polling for a finished run.
  assert.equal(timers.q.length, 0);
});

test('controller: a finished job whose log is not out yet is delayed, then complete once published', async () => {
  const timers = manualTimers();
  let published = false;
  const fetch = fakeFetch([
    [/\/actions\/runs\/\d+\/jobs/, () => ok(json('jobs-delayed.json'))],
    [/\/annotations/, () => ok([])],
    [/\/actions\/jobs\/144772026755\/logs/, () => (published ? new Response(fx('log-release-failed.txt'), { status: 200 }) : new Response('BlobNotFound', { status: 404 }))]
  ]);
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => NOW, ...timers });
  c.setRun({ runId: RUN.id, phase: 'building', url: RUN.html_url });
  c.setWatch(true);
  await c.poll();
  assert.equal(c.view().console.status, 'delayed');
  assert.equal(c.view().console.text, '', 'no line is invented while the log is not out');
  published = true;
  await c.poll();
  assert.equal(c.view().console.status, 'complete');
});

test('controller: a log published while its job runs is read incrementally by byte offset', async () => {
  const timers = manualTimers();
  const full = Buffer.from(fx('log-release-failed.txt'));
  const fetch = fakeFetch([
    [/\/actions\/runs\/\d+\/jobs/, () => ok(json('jobs-running.json'))],
    [/\/annotations/, () => ok([])],
    [/\/actions\/jobs\/144772026755\/logs/, (_m, init) => {
      const range = init.headers.Range;
      if (!range) return new Response(full.subarray(0, 1200), { status: 200 });
      const from = Number(/^bytes=(\d+)-$/.exec(range)[1]);
      return from >= full.length ? new Response('', { status: 416 }) : new Response(full.subarray(from), { status: 206 });
    }]
  ]);
  let now = Date.parse('2026-12-04T02:41:30Z');
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => now, ...timers });
  c.setRun({ runId: RUN.id, phase: 'building', url: RUN.html_url });
  c.setWatch(true);
  await c.poll();
  assert.equal(c.view().console.bytes, 1200);
  await c.poll();
  const logCalls = fetch.calls.filter((x) => /\/logs$/.test(x.url));
  assert.equal(logCalls[1].headers.Range, 'bytes=1200-');
  const con = c.view().console;
  assert.equal(con.bytes, full.length);
  assert.equal(con.text.replace(/^﻿/, ''), full.toString('utf8').replace(/^﻿/, ''), 'the two reads join into the whole log');
  assert.equal(con.status, 'live');
  // Later, with nothing new and the last line 2 minutes old, the console says it is behind.
  now = Date.parse('2026-12-04T02:45:00Z');
  await c.poll();
  assert.equal(c.view().console.status, 'delayed');
  assert.ok(c.view().console.behindMs > 30000);
});

test('log reader keeps only the last part of a large log and says it is truncated', async () => {
  const timers = manualTimers();
  const big = Array.from({ length: 9000 }, (_, i) => `2026-12-04T02:40:00.0000000Z line ${i} ${'x'.repeat(30)}`).join('\n') + '\n';
  const fetch = fakeFetch([
    [/\/actions\/runs\/\d+\/jobs/, () => ok(json('jobs-failed.json'))],
    [/\/annotations/, () => ok([])],
    [/\/logs/, () => new Response(big, { status: 200 })]
  ]);
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => NOW, ...timers });
  c.setRun({ runId: RUN.id, phase: 'failed', url: RUN.html_url });
  c.setWatch(true);
  await c.poll();
  const con = c.view().console;
  assert.equal(con.truncated, true);
  assert.ok(con.keptBytes <= D.LOG_KEEP_BYTES);
  assert.equal(con.bytes, Buffer.byteLength(big));
  assert.match(con.text, /line 8999 /);
  assert.match(con.text, /^2026-12-04T/, 'a partial first line is dropped');
});

test('controller: a rate-limited answer backs off until the reset and is reported', async () => {
  const timers = manualTimers();
  const fetch = fakeFetch([[/./, () => new Response('{}', { status: 403, headers: rateHeaders(0, Math.floor(NOW / 1000) + 600) })]]);
  const c = D.createRunDetail({ fetch, repo: REPO, now: () => NOW, ...timers });
  c.setRun({ runId: RUN.id, phase: 'building', url: RUN.html_url });
  c.setWatch(true);
  await c.poll();
  const v = c.view();
  assert.equal(v.status, 'limited');
  assert.ok(timers.q.at(-1).t >= 600000, 'the next poll waits for the reset');
  // A manual refresh does not spend requests the limit does not allow.
  const n = fetch.calls.length;
  await c.refresh();
  assert.equal(fetch.calls.length, n);
});

test('ANSI: SGR colours become safe segments; other escapes and control characters are dropped', () => {
  const p = RL.parseAnsi('\u001b[1;31merror\u001b[0m plain \u001b[38;5;208mo\u001b[38;2;300;999;7mrgb\u001b[39m \u001b[2K\u001b]0;title\u0007end\u0007');
  assert.deepEqual(p.segments.map((s) => s.text), ['error', ' plain ', 'o', 'rgb', ' end']);
  assert.equal(p.segments[0].fg, 1);
  assert.equal(p.segments[0].bold, true);
  assert.equal(p.segments[1].fg, null);
  assert.equal(p.segments[2].fg, 'rgb(255, 135, 0)');
  assert.equal(p.segments[3].fg, 'rgb(255, 255, 7)', 'true colour is clamped to 0-255');
  assert.equal(RL.parseAnsi('\u001b[94mbright\u001b[0m').segments[0].fg, 12);
  assert.equal(RL.parseAnsi('\u001b[48;5;17mx').segments[0].bg, 'rgb(0, 0, 95)');
  // Markup in a log line stays text.
  assert.equal(RL.stripAnsi('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
  // Style carries over to the next line, as in a terminal.
  const log = RL.parseLog('2026-12-04T02:00:00.0000000Z \u001b[32mgreen\n2026-12-04T02:00:01.0000000Z still\n');
  assert.equal(log.lines[1].segments[0].fg, 2);
});

test('log markers: group, error, warning, notice, debug and command lines are classified', () => {
  const log = RL.parseLog(fx('log-release-failed.txt'));
  const kinds = (k) => log.lines.filter((l) => l.kind === k).length;
  assert.equal(log.lines[0].kind, 'plain');
  assert.ok(log.lines[0].ts > 0, 'the byte-order mark does not hide the first timestamp');
  assert.equal(kinds('error'), 2);
  assert.equal(kinds('warning'), 1);
  assert.ok(kinds('group') >= 5);
  assert.equal(log.lines.find((l) => l.kind === 'error').plain, 'MSB3073: The command "squirrel --releasify" exited with code 1.');
  assert.equal(RL.classify('##[notice]hello').kind, 'notice');
  assert.equal(RL.classify('##[debug]x').kind, 'debug');
  assert.equal(RL.classify('[command]/usr/bin/git').kind, 'command');
  assert.equal(RL.firstProblem(log.lines), log.lines.findIndex((l) => l.kind === 'error'));
  assert.equal(RL.parseLog(fx('log-release-failed.txt'), 5).lines.length, 5, 'only the last lines are kept');
});
