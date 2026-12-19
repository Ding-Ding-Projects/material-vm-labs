'use strict';
// Private problem log repository: the pure part (no Electron, no network). Feature private-problem-log.
//
// Problems are grouped by category and code, with a count, the first and last time and the app
// version. Before anything is stored, a problem's text is cleaned: paths, addresses, e-mail
// addresses, URLs, tokens, keys and anything after "password" or "secret" are replaced, and the text
// is cut to 200 characters. Raw logs, stacks and arguments are never kept.
//
// Sending is opt-in twice: the person turns the log on, and separately turns on automatic sends to a
// private repository they created or verified. Before every send the signed-in account, the owner
// and repository identities, private visibility and write access are checked; any change pauses the
// log and nothing is written. One send at a time, at most one automatic send an hour, one commit per
// batch. A batch keeps its id across retries, and the file written for it is read back before the
// batch counts as sent, so a lost answer never makes a duplicate. A failed send never reports itself.

const HOUR = 60 * 60 * 1000;
const MAX_GROUPS = 200;
const MAX_TEXT = 200;
const STATE_VERSION = 1;

function clean(text) {
  let t = String(text == null ? '' : text);
  t = t.replace(/\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|xox[abpr]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16})\b/g, '[token]');
  t = t.replace(/\b(authorization|bearer|token|password|passwd|pwd|secret|api[_-]?key|key)\b\s*[:=]?\s*\S+/gi, '$1 [hidden]');
  t = t.replace(/https?:\/\/[^\s'"<>)]+/gi, '[address]');
  t = t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-mail]');
  t = t.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[address]');
  t = t.replace(/\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4}){3,7}\b/gi, '[address]');
  t = t.replace(/(?:[A-Za-z]:\\|\\\\)[^\s'"<>|]*/g, '[path]');
  t = t.replace(/(?:^|[\s'"(=])(?:~|\/(?:home|Users|root|tmp|var|etc|mnt|opt|usr|srv))\/[^\s'"<>)]*/g, (m) => m[0] === '/' || m[0] === '~' ? '[path]' : m[0] + '[path]');
  t = t.replace(/\b[A-Za-z0-9+/=_-]{32,}\b/g, '[hidden]');
  t = t.replace(/\s+/g, ' ').trim();
  return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT - 1) + '…' : t;
}

const slug = (s, n) => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n) || 'unknown';

function emptyState() {
  return { version: STATE_VERSION, enabled: false, autoSend: false, paused: '', destination: null, pending: {}, inFlight: null, lastSent: null, lastAttempt: null, nextAttempt: null, failures: 0, history: [] };
}

function normalise(s) {
  const d = emptyState();
  if (!s || typeof s !== 'object' || s.version !== STATE_VERSION) return d;
  return Object.assign(d, {
    enabled: !!s.enabled, autoSend: !!s.autoSend, paused: typeof s.paused === 'string' ? s.paused.slice(0, 300) : '',
    destination: s.destination && typeof s.destination === 'object' ? {
      owner: String(s.destination.owner || ''), repo: String(s.destination.repo || ''), ownerId: Number(s.destination.ownerId) || 0,
      repoId: Number(s.destination.repoId) || 0, account: String(s.destination.account || ''), accountId: Number(s.destination.accountId) || 0
    } : null,
    pending: s.pending && typeof s.pending === 'object' ? s.pending : {}, inFlight: s.inFlight && s.inFlight.id ? s.inFlight : null,
    lastSent: s.lastSent || null, lastAttempt: s.lastAttempt || null, nextAttempt: s.nextAttempt || null, failures: Number(s.failures) || 0,
    history: Array.isArray(s.history) ? s.history.slice(-20) : []
  });
}

// Add one problem to its group. Returns the state (changed in place).
function record(state, p, now) {
  if (!state.enabled) return state;
  const category = slug(p && p.category, 40), code = slug(p && p.code != null ? p.code : 'none', 40);
  const key = category + ':' + code;
  const at = new Date(now).toISOString();
  const g = state.pending[key];
  if (g) { g.count += 1; g.last = at; g.version = String(p.version || g.version || '').slice(0, 40); g.example = clean(p.message) || g.example; }
  else {
    if (Object.keys(state.pending).length >= MAX_GROUPS) {
      const oldest = Object.entries(state.pending).sort((a, b) => String(a[1].last).localeCompare(String(b[1].last)))[0];
      if (oldest) delete state.pending[oldest[0]];
    }
    state.pending[key] = { category, code, count: 1, first: at, last: at, version: String(p && p.version || '').slice(0, 40), example: clean(p && p.message) };
  }
  return state;
}

// The batch that the next send would write: the one in flight (same id on every retry) or a new one.
function preview(state, now, makeId) {
  if (state.inFlight) return state.inFlight;
  const groups = Object.values(state.pending).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));
  if (!groups.length) return null;
  return { id: makeId(), createdAt: new Date(now).toISOString(), schema: 'material-vm-labs/problem-batch@1', groups };
}

function batchPath(batch) {
  const d = new Date(batch.createdAt); const y = d.getUTCFullYear(), m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `problems/${y}/${m}/${batch.id}.json`;
}

// Why an automatic send may not run now, or '' when it may.
function blocked(state, now, { manual = false } = {}) {
  if (!state.enabled) return 'The problem log is off.';
  if (!state.destination) return 'No private repository is chosen yet.';
  if (state.paused) return state.paused;
  if (!manual && !state.autoSend) return 'Automatic sends are off.';
  if (!state.inFlight && !Object.keys(state.pending).length) return 'Nothing to send.';
  if (!manual && state.lastSent && now - Date.parse(state.lastSent) < HOUR) return 'At most one automatic send an hour.';
  if (!manual && state.nextAttempt && now < Date.parse(state.nextAttempt)) return 'Waiting before the next try after a problem.';
  return '';
}

// Checks that must all pass before anything is written. gh(args) -> { code, stdout, stderr }.
async function verify(state, gh) {
  const d = state.destination;
  const userRes = await gh(['api', 'user']);
  if (userRes.code !== 0) return { ok: false, pause: false, reason: 'GitHub could not be reached or the sign-in has lapsed.' };
  let user; try { user = JSON.parse(userRes.stdout); } catch { return { ok: false, pause: false, reason: 'GitHub gave an answer that could not be read.' }; }
  if (d.accountId && Number(user.id) !== d.accountId) return { ok: false, pause: true, reason: `The signed-in GitHub account changed to ${user.login}. Choose the repository again to go on.` };
  const repoRes = await gh(['api', `repos/${d.owner}/${d.repo}`]);
  if (repoRes.code !== 0) return { ok: false, pause: true, reason: `The repository ${d.owner}/${d.repo} cannot be read any more. It may have been renamed, deleted or the access removed.` };
  let repo; try { repo = JSON.parse(repoRes.stdout); } catch { return { ok: false, pause: false, reason: 'GitHub gave an answer that could not be read.' }; }
  if (Number(repo.id) !== d.repoId || Number(repo.owner && repo.owner.id) !== d.ownerId) return { ok: false, pause: true, reason: `${d.owner}/${d.repo} is not the repository that was chosen (it was renamed or replaced). Choose it again to go on.` };
  if (repo.private !== true || repo.visibility === 'public') return { ok: false, pause: true, reason: `${d.owner}/${d.repo} is no longer private, so nothing is sent. The app never changes visibility for you.` };
  if (!repo.permissions || !repo.permissions.push) return { ok: false, pause: true, reason: `The signed-in account cannot write to ${d.owner}/${d.repo}.` };
  return { ok: true, user, repo };
}

// One send. Returns { sent, reason, batch }. state is changed in place; the caller saves it.
async function send(state, gh, { now, makeId, manual = false }) {
  const why = blocked(state, now, { manual });
  if (why) return { sent: false, reason: why };
  state.lastAttempt = new Date(now).toISOString();
  const v = await verify(state, gh);
  if (!v.ok) {
    if (v.pause) state.paused = v.reason;
    else { state.failures += 1; state.nextAttempt = new Date(now + Math.min(6 * HOUR, 5 * 60 * 1000 * 2 ** Math.min(state.failures - 1, 6))).toISOString(); }
    return { sent: false, reason: v.reason };
  }
  const batch = preview(state, now, makeId);
  if (!state.inFlight) {
    // The groups go into the batch and leave the pending list; a retry reuses this same batch.
    state.inFlight = batch; state.pending = {};
  }
  const { owner, repo } = state.destination;
  const path = batchPath(batch);
  const body = JSON.stringify(batch, null, 2) + '\n';
  const content = Buffer.from(body, 'utf8').toString('base64');
  const readBack = async () => {
    const r = await gh(['api', `repos/${owner}/${repo}/contents/${path}`]);
    if (r.code !== 0) return null;
    try { const j = JSON.parse(r.stdout); return Buffer.from(String(j.content || ''), 'base64').toString('utf8'); } catch { return null; }
  };
  // A file already there for this batch id means an earlier send landed and only its answer was lost.
  const existing = await readBack();
  if (existing === null) {
    // The body goes through standard input, so a large batch never meets the command-line length limit.
    const put = await gh(['api', '-X', 'PUT', `repos/${owner}/${repo}/contents/${path}`, '--input', '-'], { input: JSON.stringify({ message: `Problem batch ${batch.id}`, content }) });
    // No answer is not the same as no write: read back before deciding, so a lost answer is not sent twice.
    if (put.code !== 0 && (await readBack()) !== body) {
      state.failures += 1; state.nextAttempt = new Date(now + Math.min(6 * HOUR, 5 * 60 * 1000 * 2 ** Math.min(state.failures - 1, 6))).toISOString();
      return { sent: false, reason: 'GitHub did not take the batch. It is kept and tried again later.', batch };
    }
  }
  const back = existing !== null ? existing : await readBack();
  if (back !== body) {
    state.failures += 1; state.nextAttempt = new Date(now + 5 * 60 * 1000).toISOString();
    return { sent: false, reason: 'The batch could not be read back from GitHub yet, so it is not counted as sent.', batch };
  }
  state.inFlight = null; state.failures = 0; state.nextAttempt = null; state.lastSent = new Date(now).toISOString();
  state.history.push({ id: batch.id, at: state.lastSent, groups: batch.groups.length, problems: batch.groups.reduce((a, g) => a + g.count, 0), path });
  state.history = state.history.slice(-20);
  return { sent: true, batch, path };
}

function summary(state) {
  const groups = Object.values(state.pending);
  return {
    enabled: state.enabled, autoSend: state.autoSend, paused: state.paused, destination: state.destination,
    queued: groups.reduce((a, g) => a + g.count, 0) + (state.inFlight ? state.inFlight.groups.reduce((a, g) => a + g.count, 0) : 0),
    groups: groups.length + (state.inFlight ? state.inFlight.groups.length : 0), inFlight: state.inFlight ? state.inFlight.id : null,
    lastSent: state.lastSent, nextAttempt: state.nextAttempt, history: state.history.slice(-5).reverse()
  };
}

module.exports = { HOUR, clean, emptyState, normalise, record, preview, batchPath, blocked, verify, send, summary };
