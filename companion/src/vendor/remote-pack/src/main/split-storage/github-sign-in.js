import { spawn } from 'node:child_process';

/**
 * Guided GitHub sign-in for Cheap LFS, driven by the bundled GitHub command-line tool. The tool keeps the account in
 * the Windows credential store. Only four facts cross this boundary: a state, the account name, the one-time code
 * while it is needed, and whether the account may write release files. Tool output and tokens never do.
 */
export const GITHUB_DEVICE_PAGE = 'https://github.com/login/device';
export const GITHUB_SIGN_IN_METHODS = new Set(['githubSignInStatus', 'githubSignInStart', 'githubSignInCancel', 'githubSignInOpen']);
const MAX_OUTPUT = 65536;
const CODE = /one-time code:\s*([A-Z0-9]{4}-[A-Z0-9]{4})(?![A-Z0-9-])/;
const ACCOUNT = /Logged in to github\.com account ([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?=\s|$)/;
const strip = value => value.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');

/** A token in the environment would make the tool refuse to sign in, so those names are removed for it alone. */
export function githubToolEnvironment(env = process.env) {
  const out = {};
  for (const [key, value] of Object.entries(env)) if (!/^(?:GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GITHUB_ENTERPRISE_TOKEN|GH_DEBUG)$/i.test(key)) out[key] = value;
  return { ...out, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' };
}

/** Reads `gh auth status`. A token with no listed scopes (a fine-grained one) is reported as unknown, not as refused. */
export function parseGithubStatus(text) {
  const account = ACCOUNT.exec(strip(text))?.[1] ?? null;
  if (!account) return { account: null, canUpload: null };
  const scopes = parseGithubScopes(text);
  return { account, canUpload: scopes ? scopes.includes('repo') : null };
}

/** The OAuth scopes `gh auth status` lists, or null when it lists none (a fine-grained token). */
export function parseGithubScopes(text) {
  const line = /Token scopes:\s*(.+)/.exec(strip(text))?.[1];
  const scopes = line ? [...line.matchAll(/'([a-z_:]+)'/g)].map(match => match[1]) : [];
  return scopes.length ? scopes : null;
}

// `scopes` is what a new sign-in asks for. A surface that needs more scopes than an existing sign-in has passes
// `requiredScopes`: a signed-in account missing any of them reports 'needs-scopes', and start() asks GitHub to add only
// those with `gh auth refresh`, so another feature's scopes are kept.
export function createGithubSignIn({ resolveTool, openPage, spawnProcess = spawn, env = process.env, now = Date.now, deadlineMs = 900000,
  statusTimeoutMs = 15000, setTimer = setTimeout, clearTimer = clearTimeout, scopes = ['repo', 'read:org'], requiredScopes = [] }) {
  let state = { state: 'idle', account: null, canUpload: null, code: null, expiresAt: null, reason: null };
  const missingScopes = found => found?.scopes ? requiredScopes.filter(scope => !found.scopes.includes(scope)) : [];
  let active = null, closed = false;
  const snapshot = () => ({ ...state });
  const set = patch => { state = { state: 'idle', account: null, canUpload: null, code: null, expiresAt: null, reason: null, ...patch }; return snapshot(); };
  function run(executable, args, { onText, timeoutMs, operation } = {}) {
    return new Promise(resolve => {
      let child, text = '', settled = false;
      const done = code => { if (settled) return; settled = true; clearTimer(timer); const out = text; text = ''; resolve({ code, text: out }); };
      const timer = setTimer(() => { try { child?.kill(); } catch { /* already gone */ } done(null); }, timeoutMs);
      timer?.unref?.(); // a waiting sign-in never keeps the app open
      try { child = spawnProcess(executable, args, { env: githubToolEnvironment(env), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch { done(null); return; }
      if (operation) operation.child = child;
      for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
        if (settled) return;
        text += chunk.toString('utf8');
        if (text.length > MAX_OUTPUT) { try { child.kill(); } catch { /* already gone */ } done(null); return; }
        onText?.(text);
      });
      child.once('error', () => done(null));
      child.once('close', code => done(code));
    });
  }
  async function inspect(executable) {
    const result = await run(executable, ['auth', 'status', '--hostname', 'github.com', '--active'], { timeoutMs: statusTimeoutMs });
    return result.code === null ? null : { ...parseGithubStatus(result.text), scopes: parseGithubScopes(result.text), accepted: result.code === 0 };
  }
  async function tool() { try { return await resolveTool('gh'); } catch { return null; } }
  function settled(found) {
    if (!found) return set({ state: 'unavailable', reason: 'check-failed' });
    if (!found.account) return set({ state: 'signed-out' });
    if (!found.accepted) return set({ state: 'signed-out', reason: 'not-accepted' });
    const missing = missingScopes(found);
    if (missing.length) return set({ state: 'needs-scopes', account: found.account, canUpload: found.canUpload, missingScopes: missing });
    return set({ state: 'signed-in', account: found.account, canUpload: found.canUpload });
  }
  async function status() {
    if (closed || active) return snapshot();
    const executable = await tool();
    if (active) return snapshot();
    if (!executable) return set({ state: 'unavailable', reason: 'tool-missing' });
    const found = await inspect(executable);
    return active ? snapshot() : settled(found);
  }
  async function start() {
    if (closed || active) return snapshot();
    const operation = active = { child: null, cancelled: false, deadline: now() + deadlineMs };
    set({ state: 'starting' });
    const executable = await tool();
    if (active !== operation) return snapshot();
    if (!executable) { active = null; return set({ state: 'unavailable', reason: 'tool-missing' }); }
    // Organization discovery uses GET /user/orgs, which requires the read:org OAuth scope.
    // Keep repo for repository creation and write-permission checks.
    const existing = requiredScopes.length ? await inspect(executable) : null;
    if (active !== operation) return snapshot();
    const missing = existing?.account && existing.accepted ? missingScopes(existing) : [];
    const args = missing.length
      ? ['auth', 'refresh', '--hostname', 'github.com', '--scopes', missing.join(',')]
      : ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--skip-ssh-key', '--scopes', [...new Set([...scopes, ...requiredScopes])].join(',')];
    void run(executable, args, {
      timeoutMs: deadlineMs, operation,
      onText: text => {
        if (active !== operation || operation.cancelled || state.code) return;
        const clean = strip(text), code = CODE.exec(clean)?.[1];
        // The code is shown only with the fixed official page. Any other address in the output is never used.
        if (code && clean.includes(GITHUB_DEVICE_PAGE)) set({ state: 'waiting', code, expiresAt: new Date(operation.deadline).toISOString() });
      }
    }).then(async result => {
      if (active !== operation) return;
      if (operation.cancelled) { active = null; set({ state: 'cancelled' }); return; }
      if (result.code !== 0) { active = null; set(now() >= operation.deadline ? { state: 'failed', reason: 'expired' } : { state: 'failed', reason: 'not-finished' }); return; }
      set({ state: 'checking' });
      const found = await inspect(executable);
      if (active !== operation) return;
      active = null;
      if (operation.cancelled) set({ state: 'cancelled' }); else settled(found);
    });
    return snapshot();
  }
  return {
    status, start,
    cancel() {
      if (!active) return snapshot();
      const operation = active; operation.cancelled = true; active = null;
      try { operation.child?.kill(); } catch { /* already gone */ }
      return set({ state: 'cancelled' });
    },
    async open() { if (state.state !== 'waiting' || !state.code) throw Error('There is no sign-in waiting for GitHub.'); await openPage(GITHUB_DEVICE_PAGE); return snapshot(); },
    get pending() { return Boolean(active); },
    close() { closed = true; this.cancel(); }
  };
}

export function dispatchGithubSignIn(service, method) {
  return { githubSignInStatus: () => service.status(), githubSignInStart: () => service.start(), githubSignInCancel: () => service.cancel(), githubSignInOpen: () => service.open() }[method]();
}
