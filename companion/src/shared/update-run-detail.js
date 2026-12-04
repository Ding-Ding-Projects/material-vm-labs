'use strict';
// Rich detail for "Update coming soon", in the main process only.
//
// Reads the public GitHub Actions record of the in-flight release run: every job and step, the
// check-run annotations (errors, warnings and notices) and the log of one selected job. Requests
// are unauthenticated and carry no token, account or user data; polling is bounded, happens only
// while someone is looking at the Updates tool, and follows the rate-limit headers GitHub sends.
//
// What the public record really gives, and what this module therefore never invents:
//  - A job has no percentage. The only real progress inside a job is how many of its steps have
//    finished, so that fraction is the only determinate progress reported.
//  - GitHub publishes a job's log through this record when the job finishes. While a job is still
//    running the log request answers "not found"; the console says so instead of making lines up.
//
// The pure helpers have no Electron dependency so tests can load this file with recorded fixtures.

const API = 'https://api.github.com';
const LOG_KEEP_BYTES = 256 * 1024;        // the console keeps the last 256 KB of a job's log
const LOG_FETCH_CAP = 8 * 1024 * 1024;    // a full re-fetch stops reading after 8 MB
const MIN_POLL_MS = 15 * 1000;
const MAX_POLL_MS = 15 * 60 * 1000;
const RATE_RESERVE = 8;                   // requests left alone for the ordinary update check
const MAX_JOBS = 30;
const MAX_ANNOTATIONS = 50;
const DELAY_AFTER_MS = 30 * 1000;         // a live log older than this is called delayed
const JOB_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/\d+\/job\/\d+$/;
const RUN_URL_RE = /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/\d+$/;
const LOG_HOST_RE = /^(?:[a-z0-9-]+\.)*(?:blob\.core\.windows\.net|actions\.githubusercontent\.com|github\.com|githubusercontent\.com)$/i;
const LINK_KEY_RE = /^(?:run|job:\d{1,20}|problem:\d{1,4})$/;

// ---------- validation of renderer arguments ----------
function validWatch(v) {
  if (typeof v !== 'boolean') throw new TypeError('watch must be true or false');
  return v;
}
function validJobId(v, jobs) {
  if (!Number.isSafeInteger(v) || v <= 0) throw new TypeError('job id must be a positive whole number');
  if (!Array.isArray(jobs) || !jobs.some((j) => j && j.id === v)) throw new RangeError('that job is not part of the build being shown');
  return v;
}
function validLinkKey(v, links) {
  if (typeof v !== 'string' || v.length > 32 || !LINK_KEY_RE.test(v)) throw new TypeError('link key is not valid');
  if (!links || !Object.prototype.hasOwnProperty.call(links, v)) throw new RangeError('that link is not part of the build being shown');
  return v;
}

// ---------- jobs, steps, counts and segments ----------
const ms = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? t : null; };
function stateOf(x) {
  if (!x) return 'waiting';
  if (x.status === 'completed') {
    if (x.conclusion === 'success' || x.conclusion === 'neutral') return 'done';
    if (x.conclusion === 'skipped') return 'skipped';
    return 'failed'; // failure, cancelled, timed_out, action_required, startup_failure
  }
  if (x.status === 'in_progress') return 'running';
  return 'waiting'; // queued, waiting, pending, requested
}
function span(startIso, endIso, now) {
  const a = ms(startIso);
  if (a === null) return null;
  const b = ms(endIso);
  return Math.max(0, (b === null ? now : b) - a);
}
const cleanText = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').slice(0, max);

function mapJob(job, now) {
  const state = stateOf(job);
  const steps = (Array.isArray(job.steps) ? job.steps : []).slice(0, 200).map((s) => {
    const st = stateOf(s);
    return {
      number: Number.isSafeInteger(s.number) ? s.number : null, name: cleanText(s.name, 200), state: st, conclusion: s.conclusion || null,
      startedAt: s.started_at || null, completedAt: s.completed_at || null,
      durationMs: st === 'waiting' ? null : span(s.started_at, s.completed_at, now)
    };
  });
  const finished = steps.filter((s) => s.state === 'done' || s.state === 'skipped' || s.state === 'failed').length;
  const runningIdx = steps.findIndex((s) => s.state === 'running');
  const failedIdx = steps.findIndex((s) => s.state === 'failed');
  const at = runningIdx >= 0 ? runningIdx : failedIdx;
  const url = typeof job.html_url === 'string' && JOB_URL_RE.test(job.html_url) ? job.html_url : null;
  return {
    id: job.id, name: cleanText(job.name, 200), state, conclusion: job.conclusion || null,
    runner: job.runner_name ? cleanText(job.runner_name, 120) : null,
    labels: Array.isArray(job.labels) ? job.labels.slice(0, 6).map((l) => cleanText(l, 60)) : [],
    startedAt: state === 'waiting' ? null : job.started_at || null, completedAt: job.completed_at || null,
    durationMs: state === 'waiting' || state === 'skipped' ? null : span(job.started_at, job.completed_at, now),
    steps,
    // Real progress only: finished steps out of all steps. Null when the record lists no steps yet.
    progress: steps.length ? { finished, total: steps.length } : null,
    // "Step 7 of 12": the position of the running (or failed) step in the job's step list.
    current: at >= 0 ? { position: at + 1, of: steps.length, number: steps[at].number, name: steps[at].name, state: steps[at].state } : null,
    url
  };
}
function mapJobs(jobs, now) {
  return (Array.isArray(jobs) ? jobs : []).filter((j) => j && Number.isSafeInteger(j.id)).slice(0, MAX_JOBS).map((j) => mapJob(j, now));
}
function countJobs(mapped) {
  const c = { done: 0, running: 0, waiting: 0, failed: 0, skipped: 0 };
  for (const j of mapped) c[j.state] += 1;
  return c;
}
// One segment per job, then the publishing stage that moves the update feed. A segment's fill is
// the job's finished-step fraction; "running" marks where the indeterminate wave is drawn.
function segments(mapped, phase) {
  const out = mapped.map((j) => ({
    key: `job:${j.id}`, name: j.name, state: j.state,
    fill: j.state === 'done' || j.state === 'failed' ? 1 : j.state === 'running' && j.progress ? j.progress.finished / j.progress.total : 0
  }));
  const feed = phase === 'publishing' ? 'running' : phase === 'failed' || phase === 'replaced' ? 'skipped' : 'waiting';
  out.push({ key: 'feed', name: 'Update feed moved', state: feed, fill: 0 });
  return out;
}

// ---------- the log ----------
// One raw log line: "2026-12-04T02:34:32.8545150Z text". Returns { ts, text } with ts in ms or null.
function splitLogLine(raw) {
  const s = String(raw).replace(/^﻿/, '');
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) ?(.*)$/.exec(s);
  if (!m) return { ts: null, text: s };
  return { ts: Date.parse(m[1].replace(/(\.\d{3})\d+Z$/, '$1Z')), text: m[2] };
}
function logLines(text) {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.map(splitLogLine);
}
const MARK = { failure: 'error', warning: 'warning', notice: 'notice' };
// Assigns every log line to a step number by its timestamp: the last step (skipped steps write no
// log) that had started by the line's second. Step times in the record are whole seconds, so this is how GitHub's own step view
// can be matched; a line with no timestamp keeps the step of the line before it.
function assignSteps(lines, steps) {
  const timed = steps.filter((s) => s.number !== null && s.state !== 'skipped' && ms(s.startedAt) !== null).sort((a, b) => ms(a.startedAt) - ms(b.startedAt) || a.number - b.number);
  let prev = null;
  return lines.map((l) => {
    if (l.ts === null) return prev;
    const sec = Math.floor(l.ts / 1000) * 1000;
    let hit = null;
    for (const s of timed) if (ms(s.startedAt) <= sec) hit = s.number;
    // A "##[group]Run ..." line opens the step that started in that second.
    if (/^##\[group\]/.test(l.text)) { const opening = timed.find((s) => ms(s.startedAt) === sec && s.number !== prev); if (opening) hit = opening.number; }
    prev = hit === null ? prev : hit;
    return prev;
  });
}
// Finds an annotation in a job's log and returns where it is: the step number, the line within that
// step (GitHub's #step:N:L anchor) and a short excerpt. Null when the log does not contain it.
function locate(log, steps, ann) {
  if (!log || !log.lines || !log.lines.length) return null;
  const first = String(ann.message || '').split(/\r?\n/)[0].trim();
  if (!first) return null;
  const marker = MARK[ann.level] || 'error';
  let idx = log.lines.findIndex((l) => l.text.trim() === `##[${marker}]${first}`);
  if (idx < 0) idx = log.lines.findIndex((l) => l.text.includes(first));
  if (idx < 0) return null;
  const owners = log.owners || assignSteps(log.lines, steps);
  const step = owners[idx];
  const excerpt = log.lines.slice(Math.max(0, idx - 3), idx + 3).map((l) => l.text);
  if (step === null || step === undefined) return { step: null, line: null, excerpt, index: idx };
  const firstOfStep = owners.indexOf(step);
  // A truncated log may have lost the step's first lines; then the line number would be wrong.
  const line = log.truncated && firstOfStep === 0 ? null : idx - firstOfStep + 1;
  return { step, line, excerpt, index: idx };
}

// ---------- problems ----------
const LEVEL = { failure: 'failure', warning: 'warning', notice: 'notice' };
// annotations: { [jobId]: [raw annotation] }; logs: { [jobId]: { lines, owners, truncated } }.
// Newest first: by the time the job finished (or started), then the later annotation first. A failed
// run leads with its first failure, because that is usually the cause of everything after it.
function buildProblems({ jobs, annotations, logs, runFailed }) {
  const out = [];
  const byId = new Map(jobs.map((j) => [j.id, j]));
  for (const [key, list] of Object.entries(annotations || {})) {
    const job = byId.get(Number(key));
    if (!job || !Array.isArray(list)) continue;
    list.slice(0, MAX_ANNOTATIONS).forEach((a, order) => {
      if (!a) return;
      const level = LEVEL[a.annotation_level] || 'notice';
      const message = cleanText(a.message, 2000);
      const where = locate(logs && logs[job.id], job.steps, { level, message });
      const step = where && where.step !== null ? job.steps.find((s) => s.number === where.step) : null;
      let url = job.url, precision = 'job';
      if (url && step) { url += where.line ? `#step:${step.number}:${where.line}` : `#step:${step.number}`; precision = where.line ? 'line' : 'step'; }
      out.push({
        level, message, title: cleanText(a.title, 200), jobId: job.id, jobName: job.name,
        stepNumber: step ? step.number : null, stepName: step ? step.name : null, line: where ? where.line : null,
        path: cleanText(a.path, 300), startLine: Number.isSafeInteger(a.start_line) ? a.start_line : null,
        excerpt: where ? where.excerpt.map((t) => cleanText(t, 400)) : [], precision, url,
        at: ms(job.completedAt) || ms(job.startedAt) || 0, order
      });
    });
  }
  out.sort((a, b) => b.at - a.at || b.order - a.order);
  if (runFailed) {
    const firsts = out.filter((p) => p.level === 'failure').sort((a, b) => a.at - b.at || a.order - b.order);
    if (firsts.length) { out.splice(out.indexOf(firsts[0]), 1); out.unshift(firsts[0]); out[0].first = true; }
  }
  return out;
}

// ---------- rate limits and back-off ----------
// Reads GitHub's rate-limit headers into { limit, remaining, resetAt, retryAfterMs }.
function readRate(headers, now) {
  const h = (k) => { const v = headers && typeof headers.get === 'function' ? headers.get(k) : null; return v === null || v === undefined || v === '' ? null : Number(v); };
  const reset = h('x-ratelimit-reset');
  const retry = h('retry-after');
  return {
    limit: Number.isFinite(h('x-ratelimit-limit')) ? h('x-ratelimit-limit') : null,
    remaining: Number.isFinite(h('x-ratelimit-remaining')) ? h('x-ratelimit-remaining') : null,
    resetAt: Number.isFinite(reset) ? reset * 1000 : null,
    retryAfterMs: Number.isFinite(retry) ? Math.max(0, retry * 1000) : null,
    at: now
  };
}
// How long to wait before the next poll. Spreads the remaining hourly budget over the time left
// until it resets, waits for the reset when the budget is spent, honours Retry-After, and doubles
// the wait after each failure in a row. Always between MIN_POLL_MS and MAX_POLL_MS, except that a
// spent budget waits for its reset however long that is (GitHub's window is one hour).
function nextDelay({ rate, now, callsPerPoll = 2, failures = 0, base = MIN_POLL_MS }) {
  let wait = Math.max(MIN_POLL_MS, base);
  if (rate && rate.retryAfterMs !== null && rate.retryAfterMs !== undefined) wait = Math.max(wait, rate.retryAfterMs);
  if (rate && rate.remaining !== null && rate.remaining !== undefined && rate.resetAt) {
    const left = Math.max(0, rate.resetAt - now);
    const spare = rate.remaining - RATE_RESERVE;
    if (spare < callsPerPoll) return Math.min(Math.max(wait, left + 1000), 61 * 60 * 1000);
    wait = Math.max(wait, Math.ceil(left / Math.floor(spare / callsPerPoll)));
  }
  if (failures > 0) wait = Math.max(wait, Math.min(MAX_POLL_MS, MIN_POLL_MS * 2 ** Math.min(failures, 10)));
  return Math.min(wait, MAX_POLL_MS);
}

// ---------- the controller ----------
// opts: { fetch, repo, now?, onChange?, setTimer?, clearTimer? }. fetch is the only network access.
function createRunDetail(opts) {
  const doFetch = opts.fetch;
  const repo = opts.repo;
  const now = opts.now || (() => Date.now());
  const onChange = opts.onChange || (() => {});
  const setTimer = opts.setTimer || ((fn, t) => { const h = setTimeout(fn, t); if (h && h.unref) h.unref(); return h; });
  const clearTimer = opts.clearTimer || clearTimeout;
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'material-vm-labs-updater', 'X-GitHub-Api-Version': '2022-11-28' };
  const etags = new Map();

  let run = null;            // { runId, phase, url }
  let watching = false;
  let raw = [];              // jobs as the record gave them
  let annotations = {};      // jobId -> list, fetched once per finished job
  const logs = {};           // jobId -> { buf, offset, truncated, complete, status, reason, fetchedAt, lines, owners }
  let selected = null, userSelected = false;
  let status = 'idle', reason = null, checkedAt = null, nextAt = null;
  let rate = null, failures = 0, timer = null, busy = null, rev = 0;
  let links = {};

  const changed = () => { rev += 1; onChange(); };

  async function api(url, conditional) {
    const h = { ...headers };
    const cached = conditional ? etags.get(url) : null;
    if (cached) h['If-None-Match'] = cached.etag;
    let res;
    try { res = await doFetch(url, { headers: h, signal: AbortSignal.timeout(20000) }); }
    catch (e) { const err = new Error(`No connection to GitHub (${e.message || e}).`); err.offline = true; throw err; }
    rate = readRate(res.headers, now());
    if (res.status === 304 && cached) return cached.body;
    if (res.status === 403 || res.status === 429) {
      const err = new Error(`GitHub asked this app to slow down (HTTP ${res.status}).`);
      err.limited = true;
      if (!rate.retryAfterMs && rate.resetAt) rate.retryAfterMs = Math.max(0, rate.resetAt - now());
      throw err;
    }
    if (res.status === 404) { const e = new Error('GitHub has no record at that address.'); e.notFound = true; throw e; }
    if (!res.ok) throw new Error(`GitHub answered HTTP ${res.status}.`);
    const body = await res.json();
    const etag = res.headers.get('etag');
    if (conditional && etag) etags.set(url, { etag, body });
    return body;
  }

  // Reads a response body, keeping only its last `keep` bytes and stopping after `cap` bytes.
  async function readTail(res, keep, cap) {
    const chunks = []; let kept = 0, total = 0, cut = false;
    const push = (b) => {
      total += b.length; chunks.push(b); kept += b.length;
      while (kept - chunks[0].length >= keep) { kept -= chunks.shift().length; cut = true; }
    };
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      for (;;) {
        const r = await reader.read();
        if (r.done) break;
        push(Buffer.from(r.value));
        if (total > cap) { try { await reader.cancel(); } catch { /* stopped */ } cut = true; break; }
      }
    } else push(Buffer.from(await res.arrayBuffer()));
    let buf = Buffer.concat(chunks);
    if (buf.length > keep) { buf = buf.subarray(buf.length - keep); cut = true; }
    return { buf, total, cut, capped: total > cap };
  }

  async function fetchLog(job) {
    const prev = logs[job.id] || { buf: Buffer.alloc(0), offset: 0, truncated: false, complete: false };
    const url = `${API}/repos/${repo}/actions/jobs/${job.id}/logs`;
    const h = { ...headers };
    // Incremental: ask only for the bytes after what is already held. The record ignores the range
    // and redirects; the log store behind it answers 206 with just the new bytes when it can.
    if (prev.offset > 0) h.Range = `bytes=${prev.offset}-`;
    let res;
    try { res = await doFetch(url, { headers: h, redirect: 'follow', signal: AbortSignal.timeout(30000) }); }
    catch (e) { return { ...prev, status: 'unavailable', reason: `No connection to GitHub (${e.message || e}).`, fetchedAt: now() }; }
    if (res.url && res.url !== url) {
      let host = '';
      try { const u = new URL(res.url); host = u.protocol === 'https:' ? u.hostname : ''; } catch { host = ''; }
      if (!LOG_HOST_RE.test(host)) return { ...prev, status: 'unavailable', reason: 'The log address GitHub gave was not an expected HTTPS log store, so it was not read.', fetchedAt: now() };
    }
    if (res.status === 404) {
      return { ...prev, status: job.state === 'running' || job.state === 'waiting' ? 'not-published' : 'delayed', reason: null, fetchedAt: now() };
    }
    if (res.status === 416) {
      // Nothing new since the last read. A job that has finished since then has a complete log.
      const same = { ...prev, complete: job.state !== 'running' && job.state !== 'waiting', fetchedAt: now() };
      return { ...same, status: prev.offset ? statusFor(job, same) : 'not-published' };
    }
    if (res.status === 403 || res.status === 429 || res.status === 410) {
      return { ...prev, status: 'unavailable', reason: res.status === 410 ? 'GitHub no longer keeps this log.' : `GitHub refused the log request (HTTP ${res.status}). It may need a signed-in account; this app never sends one.`, fetchedAt: now() };
    }
    if (!res.ok) return { ...prev, status: 'unavailable', reason: `GitHub answered HTTP ${res.status} for the log.`, fetchedAt: now() };
    let next;
    if (res.status === 206 && prev.offset > 0) {
      const part = await readTail(res, LOG_KEEP_BYTES, LOG_FETCH_CAP);
      let buf = Buffer.concat([prev.buf, part.buf]);
      let truncated = prev.truncated || part.cut;
      if (buf.length > LOG_KEEP_BYTES) { buf = buf.subarray(buf.length - LOG_KEEP_BYTES); truncated = true; }
      next = { buf, offset: prev.offset + part.total, truncated, capped: part.capped };
    } else {
      const all = await readTail(res, LOG_KEEP_BYTES, LOG_FETCH_CAP);
      next = { buf: all.buf, offset: all.total, truncated: all.cut, capped: all.capped };
    }
    let text = next.buf.toString('utf8');
    if (next.truncated) { const nl = text.indexOf('\n'); text = nl >= 0 ? text.slice(nl + 1) : text; } // drop a partial first line
    const lines = logLines(text);
    const out = { ...next, lines, owners: assignSteps(lines, job.steps), text, complete: job.state !== 'running' && job.state !== 'waiting', fetchedAt: now(), reason: null };
    out.status = statusFor(job, out);
    return out;
  }
  function statusFor(job, log) {
    if (job.state !== 'running') return 'complete';
    const last = [...(log.lines || [])].reverse().find((l) => l.ts !== null);
    return last && now() - last.ts > DELAY_AFTER_MS ? 'delayed' : 'live';
  }

  function pickDefault(mapped) {
    const failed = mapped.find((j) => j.state === 'failed');
    const running = mapped.find((j) => j.state === 'running');
    const finished = mapped.filter((j) => j.state === 'done').sort((a, b) => (ms(b.completedAt) || 0) - (ms(a.completedAt) || 0))[0];
    return (failed || running || finished || {}).id || null;
  }

  async function poll() {
    if (!run || busy) return busy;
    busy = (async () => {
      let calls = 0;
      try {
        status = status === 'idle' ? 'loading' : status;
        const body = await api(`${API}/repos/${repo}/actions/runs/${run.runId}/jobs?per_page=${MAX_JOBS}&filter=latest`, true); calls++;
        raw = Array.isArray(body.jobs) ? body.jobs : [];
        const mapped = mapJobs(raw, now());
        // Annotations: once per finished, not-skipped job; they do not change after the job ends.
        for (const j of mapped) {
          if (annotations[j.id] || j.state === 'running' || j.state === 'waiting' || j.state === 'skipped') continue;
          try { annotations[j.id] = (await api(`${API}/repos/${repo}/check-runs/${j.id}/annotations?per_page=${MAX_ANNOTATIONS}`, false)) || []; calls++; }
          catch (e) { if (e.limited || e.offline) throw e; annotations[j.id] = []; }
        }
        if (!userSelected || !mapped.some((j) => j.id === selected)) selected = pickDefault(mapped);
        const job = mapped.find((j) => j.id === selected);
        if (job && !(logs[job.id] && logs[job.id].complete) && job.state !== 'waiting' && job.state !== 'skipped') { logs[job.id] = await fetchLog(job); calls++; }
        status = 'ok'; reason = null; failures = 0; checkedAt = now();
      } catch (e) {
        failures += 1;
        status = e.limited ? 'limited' : e.offline ? 'offline' : 'error';
        reason = e.message;
        checkedAt = now();
      } finally {
        busy = null;
        schedule(Math.max(2, calls));
        changed();
      }
    })();
    return busy;
  }

  function active() {
    if (!run || !watching) return false;
    if (run.phase === 'building') return true;
    // A finished run is read until its jobs, annotations and selected log are all in.
    const mapped = mapJobs(raw, now());
    if (!mapped.length) return true;
    if (mapped.some((j) => j.state === 'running' || j.state === 'waiting')) return true;
    const sel = selected && logs[selected];
    return !(sel && sel.complete);
  }
  function schedule(callsPerPoll) {
    clearTimer(timer); timer = null; nextAt = null;
    if (!active()) return;
    const wait = nextDelay({ rate, now: now(), callsPerPoll: callsPerPoll || 3, failures });
    nextAt = now() + wait;
    timer = setTimer(() => { timer = null; poll(); }, wait);
  }

  function setRun(view) {
    const next = view && view.runId && ['building', 'publishing', 'failed'].includes(view.phase)
      ? { runId: view.runId, phase: view.phase, url: typeof view.url === 'string' && RUN_URL_RE.test(view.url) ? view.url : null } : null;
    const same = run && next && run.runId === next.runId;
    if (!same) {
      raw = []; annotations = {}; for (const k of Object.keys(logs)) delete logs[k];
      selected = null; userSelected = false; status = 'idle'; reason = null; failures = 0;
    }
    run = next;
    if (!run) { clearTimer(timer); timer = null; nextAt = null; changed(); return; }
    if (!same && watching) poll(); else if (same && run.phase !== 'building') schedule();
    changed();
  }
  function setWatch(on) {
    watching = validWatch(on);
    if (!watching) { clearTimer(timer); timer = null; nextAt = null; }
    else if (run && !busy && (!timer || status === 'idle')) poll();
    return view();
  }
  function select(jobId) {
    const id = validJobId(jobId, raw);
    selected = id; userSelected = true;
    changed();
    if (watching) { const j = mapJobs(raw, now()).find((x) => x.id === id); if (j && !(logs[id] && logs[id].complete)) { clearTimer(timer); timer = null; poll(); } }
    return view();
  }
  async function refresh() {
    if (rate && rate.remaining !== null && rate.remaining - RATE_RESERVE < 2 && rate.resetAt && rate.resetAt > now()) { changed(); return view(); }
    clearTimer(timer); timer = null;
    await poll();
    return view();
  }
  function linkFor(key) { validLinkKey(key, links); return links[key]; }

  function view() {
    if (!run) return null;
    const t = now();
    const mapped = mapJobs(raw, t);
    const logView = {};
    for (const [k, l] of Object.entries(logs)) logView[k] = l;
    const problems = buildProblems({ jobs: mapped, annotations, logs: logView, runFailed: run.phase === 'failed' || mapped.some((j) => j.state === 'failed') });
    links = {};
    if (run.url) links.run = run.url;
    for (const j of mapped) if (j.url) links[`job:${j.id}`] = j.url;
    problems.forEach((p, i) => { if (p.url) { links[`problem:${i}`] = p.url; p.link = `problem:${i}`; } delete p.url; delete p.at; delete p.order; });
    const job = mapped.find((j) => j.id === selected) || null;
    const log = job ? logs[job.id] : null;
    let consoleView = { jobId: null, status: 'none' };
    if (job) {
      const lastTs = log && log.lines ? [...log.lines].reverse().find((l) => l.ts !== null) : null;
      let st = log ? log.status : job.state === 'waiting' ? 'waiting' : job.state === 'skipped' ? 'skipped' : 'loading';
      if (log && log.lines && (st === 'live' || st === 'delayed')) st = statusFor(job, log);
      consoleView = {
        jobId: job.id, jobName: job.name, jobState: job.state, link: job.url ? `job:${job.id}` : null,
        stepName: job.current ? job.current.name : null,
        status: st, reason: log ? log.reason : null,
        text: log && log.text ? log.text : '', truncated: !!(log && log.truncated), capped: !!(log && log.capped),
        bytes: log ? log.offset || 0 : 0, keptBytes: log && log.buf ? log.buf.length : 0,
        lastLineAt: lastTs ? new Date(lastTs.ts).toISOString() : null,
        behindMs: lastTs && job.state === 'running' ? Math.max(0, t - lastTs.ts) : null,
        completedAt: job.completedAt,
        fetchedAt: log && log.fetchedAt ? new Date(log.fetchedAt).toISOString() : null
      };
    }
    return {
      runId: run.runId, phase: run.phase, runLink: run.url ? 'run' : null, rev,
      status, reason, watching, checkedAt: checkedAt ? new Date(checkedAt).toISOString() : null, nextPollAt: nextAt ? new Date(nextAt).toISOString() : null,
      rate: rate ? { limit: rate.limit, remaining: rate.remaining, resetAt: rate.resetAt ? new Date(rate.resetAt).toISOString() : null } : null,
      jobs: mapped.map((j) => ({ ...j, url: undefined, link: j.url ? `job:${j.id}` : null, selected: j.id === selected, hasLog: !!(logs[j.id] && logs[j.id].lines && logs[j.id].lines.length) })),
      counts: countJobs(mapped), segments: segments(mapped, run.phase), problems, console: consoleView
    };
  }

  return { setRun, setWatch, select, refresh, poll, view, linkFor, _state: () => ({ run, watching, selected, rate, failures, nextAt, timer }) };
}

module.exports = {
  createRunDetail, mapJob, mapJobs, countJobs, segments, buildProblems, locate, assignSteps, logLines, splitLogLine,
  readRate, nextDelay, validWatch, validJobId, validLinkKey, stateOf,
  LOG_KEEP_BYTES, LOG_FETCH_CAP, MIN_POLL_MS, MAX_POLL_MS, RATE_RESERVE
};
