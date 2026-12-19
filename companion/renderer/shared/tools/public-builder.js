'use strict';
// Public builder (feature public-builder): the Tools entry. Runs a private repository's GitHub Actions
// builds on a public repository's free runners. Five steps on one glass page: sign in, pick the private
// repository, check its workflows, add the secrets, then build and bring the output back. Everything that
// touches the network or a token goes through window.mvlPublicBuilder (companion/src/shared/public-builder-ipc.js);
// a token typed here is sent once to the main process and never shown, stored or logged.
(function () {
  if (!window.MVLTools) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (n, o) => (window.MVLIcon ? window.MVLIcon.html(n, o) : '');
  const when = (t) => { try { return new Date(t).toLocaleString(); } catch { return ''; } };
  const size = (n) => n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n > 1e3 ? `${Math.round(n / 1e3)} KB` : `${n} B`;
  const SYL = ['ba', 'ko', 'mi', 'ru', 'ze', 'ta', 'lo', 'ni', 'vu', 'pe', 'sa', 'do', 'ki', 'fu', 'ra', 'mo'];
  const neutralName = () => { const r = new Uint32Array(6); crypto.getRandomValues(r); const w = (i) => SYL[r[i] % 16] + SYL[r[i + 1] % 16]; return `${w(0)}-${w(2)}-${w(4)}`; };
  const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';
  const STEPS = [['account', 'GitHub account', 'account_circle'], ['source', 'Private repository', 'lock'], ['plan', 'Check the workflows', 'fact_check'], ['secrets', 'Secrets', 'key'], ['build', 'Build and get the output', 'rocket_launch']];
  const SECRET_HELP = {
    PRIVATE_REPO: 'The private repository, as owner/name. Filled in for you.',
    PRIVATE_REPO_TOKEN: 'A fine-grained token for the private repository only, with Contents read and write and Metadata read. Make one on GitHub, paste it here, and it goes straight into the builder.',
  };

  function mount(root, ctx) {
    const api = window.mvlPublicBuilder;
    root.classList.add('pb-root');
    if (!api) {
      root.innerHTML = '<p class="pb-note">The public builder needs the desktop app: it signs in to GitHub with the GitHub CLI on this computer, which a web page cannot run. Download Material VM Labs to use it.</p>';
      return () => {};
    }
    const S = { step: 'account', sign: null, gh: true, repos: null, owners: [], login: '', filter: '', repo: '', owner: '', name: '', plan: null, builder: '', present: [], runs: [], drafts: [], busy: '', error: '', progress: {} };
    let alive = true; let poll = null;
    const toast = (m, k) => ctx && ctx.toast ? ctx.toast(m, k) : null;
    const call = (a, p) => api.call(a, p);
    const off = api.onEvent ? api.onEvent((m) => { if (m && m.step) { S.progress[m.step] = m.state || `${m.done}/${m.total}`; draw(); } }) : null;

    function stepState(id) {
      if (id === 'account') return S.sign && S.sign.state === 'signed-in' ? 'done' : 'open';
      if (id === 'source') return S.repo ? 'done' : 'open';
      if (id === 'plan') return S.builder ? 'done' : S.plan ? 'ready' : 'open';
      if (id === 'secrets') return S.builder && S.plan && S.plan.secrets.every((s) => S.present.includes(s)) ? 'done' : 'open';
      return 'open';
    }

    function rail() {
      return `<ol class="pb-rail" aria-label="Steps">${STEPS.map(([id, label, icon], i) => `<li><button type="button" class="pb-railbtn" data-go="${id}" aria-current="${S.step === id ? 'step' : 'false'}" data-state="${stepState(id)}"><span class="pb-railic">${stepState(id) === 'done' ? ic('check', { fill: true }) : ic(icon)}</span><span class="pb-raill"><small>Step ${i + 1}</small>${esc(label)}</span></button></li>`).join('')}</ol>`;
    }

    function hero() {
      return `<header class="pb-hero"><span class="pb-orb" aria-hidden="true">${ic('shield_lock', { fill: true, size: 'lg' })}</span><div><p class="pb-eyebrow">Encrypted builder</p><h3>Build private repositories on free public runners</h3><p class="small">Your build steps stay in the private repository. The public repository only holds neutral workflows, and its logs show pass or fail, never your code. Built files come back to the private repository as a hidden draft release.</p></div></header>`;
    }

    function viewAccount() {
      const s = S.sign || { state: 'checking' };
      if (!S.gh || s.state === 'unavailable') return `<p class="pb-note">The GitHub CLI (gh) is not installed. Install it from <button type="button" class="pb-link" data-open="https://github.com/cli/cli">github.com/cli/cli</button>, then check again.</p><div class="pb-actions"><button type="button" class="btn" data-a="status">Check again</button></div>`;
      if (s.state === 'signed-in') return `<div class="pb-ok">${ic('verified', { fill: true })}<p>Signed in as <strong>${esc(s.account)}</strong>.</p></div><div class="pb-actions"><button type="button" class="btn filled" data-go="source">Next: pick the private repository</button></div>`;
      if (s.state === 'waiting') return `<p>Open the GitHub page and type this code:</p><p class="pb-code" aria-live="polite">${esc(s.code)}</p><div class="pb-actions"><button type="button" class="btn filled" data-a="signOpen">Open GitHub</button><button type="button" class="btn" data-a="signCancel">Cancel</button></div>`;
      if (s.state === 'needs-scopes') return `<p class="pb-note">Signed in as ${esc(s.account)}, but the sign-in cannot add workflows or secrets yet. Sign in again to allow them.</p><div class="pb-actions"><button type="button" class="btn filled" data-a="signIn">Sign in again</button></div>`;
      if (s.state === 'starting' || s.state === 'checking') return '<p class="small" aria-live="polite">Checking the GitHub sign-in…</p>';
      return `<p>Sign in to GitHub so this app can create the builder, add its secrets and read the build output. It uses the GitHub CLI's own sign-in on this computer.</p>${s.reason ? `<p class="pb-note">The last sign-in did not finish (${esc(s.reason)}).</p>` : ''}<div class="pb-actions"><button type="button" class="btn filled" data-a="signIn">Sign in to GitHub</button></div>`;
    }

    function viewSource() {
      if (!S.repos) return '<p class="small" aria-live="polite">Reading your private repositories…</p>';
      const f = S.filter.toLowerCase();
      const list = S.repos.filter((r) => !f || r.fullName.toLowerCase().includes(f)).slice(0, 60);
      return `<label class="pb-field"><span>Find a repository</span><input type="search" data-x="filter" value="${esc(S.filter)}" placeholder="Search private repositories"></label>
<ul class="pb-repos" role="listbox" aria-label="Private repositories">${list.map((r) => `<li><button type="button" role="option" class="pb-repo" data-repo="${esc(r.fullName)}" aria-selected="${S.repo === r.fullName}">${ic('lock')}<span><strong>${esc(r.fullName)}</strong><small>Last change ${esc(when(r.pushedAt))}</small></span></button></li>`).join('') || '<li class="small">No private repository matches.</li>'}</ul>
<div class="pb-grid2"><label class="pb-field"><span>Builder owner</span><select data-x="owner">${S.owners.map((o) => `<option ${o === S.owner ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>
<label class="pb-field"><span>Builder name</span><span class="pb-inline"><input data-x="name" value="${esc(S.name)}" spellcheck="false" aria-describedby="pb-name-help"><button type="button" class="iconbtn" data-a="shuffle" aria-label="Pick another name" title="Pick another name">${ic('casino')}</button></span><small id="pb-name-help">A neutral name that says nothing about the private repository. It is public.</small></label></div>
<div class="pb-actions"><button type="button" class="btn filled" data-a="plan" ${S.repo ? '' : 'disabled'}>Check the workflows</button></div>`;
    }

    function viewPlan() {
      const p = S.plan;
      if (!p) return '<p class="small">Pick a private repository first, then check its workflows.</p>';
      const prog = (k, l) => `<li data-state="${esc(S.progress[k] || 'waiting')}">${ic(S.progress[k] === 'done' ? 'check_circle' : S.progress[k] === 'running' ? 'progress_activity' : 'pending')}${esc(l)}</li>`;
      return `<div class="pb-stats"><div class="pb-stat"><b>${p.workflows.length}</b><span>workflows</span></div><div class="pb-stat"><b>${p.workflows.reduce((a, w) => a + w.jobs, 0)}</b><span>jobs</span></div><div class="pb-stat"><b>${p.warnings.length}</b><span>notes</span></div></div>
<ul class="pb-list">${p.workflows.map((w) => `<li>${ic('account_tree')}<span><strong>${esc(w.source)}</strong> becomes <span class="pb-mono">${esc(w.file)}</span><small>${esc(w.map.join(', '))}</small></span></li>`).join('')}</ul>
${p.warnings.length ? `<details class="pb-notes"><summary>${p.warnings.length} notes about jobs and steps that changed or were left out</summary><ul>${p.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
<p class="small">The builder will be the public repository <span class="pb-mono">${esc(p.builder)}</span>. Creating it adds a <span class="pb-mono">.builder</span> folder to ${esc(p.repo)} on ${esc(p.branch)}, in one commit.</p>
${S.busy === 'setup' ? `<ul class="pb-progress" aria-live="polite">${prog('create', 'Create the public builder')}${prog('builder', 'Add the neutral workflows to it')}${prog('source', 'Add the .builder folder to the private repository')}</ul>` : ''}
<div class="pb-actions"><button type="button" class="btn filled" data-a="setup" ${S.busy ? 'disabled' : ''}>${S.builder ? 'Update the builder' : 'Create the builder'}</button>${S.builder ? `<button type="button" class="btn" data-open="https://github.com/${esc(S.builder)}">Open the builder on GitHub</button>` : ''}</div>`;
    }

    function viewSecrets() {
      if (!S.builder) return '<p class="small">Create the builder first.</p>';
      const names = (S.plan && S.plan.secrets) || ['PRIVATE_REPO', 'PRIVATE_REPO_TOKEN'];
      return `<p class="small">Secrets live in the builder's settings. GitHub hides their values, even from this app.</p><ul class="pb-secrets">${names.map((n) => {
        const have = S.present.includes(n);
        const auto = n === 'PRIVATE_REPO';
        return `<li class="pb-secret" data-have="${have}"><div class="pb-sechead">${ic(have ? 'check_circle' : 'key', { fill: have })}<span class="pb-mono">${esc(n)}</span><span class="pb-chip" data-ok="${have}">${have ? 'Saved' : 'Missing'}</span></div><small>${esc(SECRET_HELP[n] || 'Used by the build steps. Paste the same value the private repository uses.')}</small>${auto ? `<div class="pb-actions"><button type="button" class="btn ${have ? '' : 'filled'}" data-secret-auto="${esc(n)}">${have ? 'Save it again' : 'Fill it in'}</button></div>` : `<form class="pb-inline" data-secret-form="${esc(n)}"><input type="password" autocomplete="off" spellcheck="false" aria-label="Value for ${esc(n)}" placeholder="Paste the value"><button type="submit" class="btn ${have ? '' : 'filled'}">${have ? 'Replace' : 'Save'}</button></form>`}${n === 'PRIVATE_REPO_TOKEN' ? `<button type="button" class="pb-link" data-open="${TOKEN_PAGE}">Make a fine-grained token on GitHub</button>` : ''}</li>`;
      }).join('')}</ul><div class="pb-actions"><button type="button" class="btn" data-a="secretsRefresh">Check again</button><button type="button" class="btn filled" data-go="build">Next: build</button></div>`;
    }

    function viewBuild() {
      if (!S.builder) return '<p class="small">Create the builder first.</p>';
      const wfs = (S.plan && S.plan.workflows) || [];
      const chip = (r) => { const k = r.status !== 'completed' ? 'run' : r.conclusion === 'success' ? 'ok' : 'bad'; return `<span class="pb-chip" data-k="${k}">${esc(r.status !== 'completed' ? (r.status === 'queued' ? 'Waiting' : 'Running') : r.conclusion === 'success' ? 'Passed' : r.conclusion === 'cancelled' ? 'Cancelled' : 'Failed')}</span>`; };
      return `<div class="pb-grid2"><label class="pb-field"><span>Workflow</span><select data-x="wf">${(wfs.length ? wfs : [{ file: 'build-1.yml', source: 'build-1.yml' }]).map((w) => `<option value="${esc(w.file)}">${esc(w.source)} (${esc(w.file)})</option>`).join('')}</select></label>
<label class="pb-field"><span>Branch, tag or commit</span><input data-x="ref" value="${esc((S.plan && S.plan.branch) || 'main')}" spellcheck="false"></label></div>
<div class="pb-actions"><button type="button" class="btn filled" data-a="run" ${S.busy ? 'disabled' : ''}>${ic('play_arrow')}Start a build</button><button type="button" class="btn" data-a="refreshRuns">Refresh</button></div>
<section class="pb-card" aria-label="Recent builds"><p class="pb-h">Recent builds</p><ul class="pb-runs" aria-live="polite">${S.runs.map((r) => `<li>${chip(r)}<span><strong>${esc(r.name)}</strong><small>${esc(when(r.createdAt))}</small></span><button type="button" class="iconbtn" data-open="${esc(r.url)}" aria-label="Open this build on GitHub" title="Open this build on GitHub">${ic('open_in_new')}</button></li>`).join('') || '<li class="small">No builds yet.</li>'}</ul></section>
<section class="pb-card" aria-label="Build output"><p class="pb-h">Build output in the private repository</p><ul class="pb-runs">${S.drafts.map((d) => `<li>${ic('download')}<span><strong>${esc(d.title || d.tag)}</strong><small>${d.assets.length} files, ${esc(size(d.assets.reduce((a, x) => a + x.size, 0)))}, ${esc(when(d.createdAt))}</small></span><button type="button" class="btn" data-download="${esc(d.id)}">Download</button></li>`).join('') || '<li class="small">No output yet. It appears here when a build finishes.</li>'}</ul></section>`;
    }

    const VIEWS = { account: viewAccount, source: viewSource, plan: viewPlan, secrets: viewSecrets, build: viewBuild };
    function draw() {
      if (!alive) return;
      const focus = document.activeElement && root.contains(document.activeElement) ? document.activeElement.getAttribute('data-x') : null;
      const label = STEPS.find((s) => s[0] === S.step)[1];
      root.innerHTML = `${hero()}<div class="pb-split">${rail()}<section class="pb-stage" aria-labelledby="pb-step-title"><h3 id="pb-step-title" tabindex="-1">${esc(label)}</h3>${S.error ? `<p class="pb-error" role="alert">${esc(S.error)}</p>` : ''}${VIEWS[S.step]()}</section></div>`;
      if (focus) { const el = root.querySelector(`[data-x="${focus}"]`); if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); } }
    }

    async function guard(name, fn) {
      S.busy = name; S.error = ''; draw();
      try { await fn(); } catch (e) { S.error = e && e.message ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Something went wrong.'; }
      S.busy = ''; draw();
    }
    async function status() { await guard('status', async () => { const r = await call('status'); S.gh = r.gh; S.sign = r.signIn; }); if (S.sign && S.sign.state === 'waiting') schedule(); }
    function schedule() { clearTimeout(poll); poll = setTimeout(async () => { if (!alive) return; const r = await call('status').catch(() => null); if (r) { S.sign = r.signIn; draw(); if (['waiting', 'starting', 'checking'].includes(S.sign.state)) schedule(); } }, 2500); }
    async function loadRepos() { await guard('repos', async () => { const r = await call('repos'); S.repos = r.repos; S.owners = r.owners; S.login = r.login; if (!S.owner) S.owner = r.login; }); }
    async function refreshBuild() {
      if (!S.builder) return;
      const [r, d, s] = await Promise.all([call('runs', { builder: S.builder }).catch(() => null), call('outputs', { repo: S.repo }).catch(() => null), call('secrets', { builder: S.builder }).catch(() => null)]);
      if (r) S.runs = r.runs; if (d) S.drafts = d.drafts; if (s) S.present = s.present; draw();
    }
    async function go(step) {
      S.step = step; S.error = ''; draw(); root.querySelector('#pb-step-title').focus();
      if (step === 'source' && !S.repos) loadRepos();
      if ((step === 'build' || step === 'secrets') && S.builder) refreshBuild();
    }

    root.addEventListener('input', (e) => {
      const x = e.target.getAttribute('data-x');
      if (x === 'filter') { S.filter = e.target.value; draw(); }
      if (x === 'name') S.name = e.target.value.trim();
    });
    root.addEventListener('change', (e) => { if (e.target.getAttribute('data-x') === 'owner') S.owner = e.target.value; });
    root.addEventListener('submit', async (e) => {
      const f = e.target.closest('[data-secret-form]'); if (!f) return; e.preventDefault();
      const input = f.querySelector('input'); const name = f.getAttribute('data-secret-form'); const value = input.value; input.value = '';
      if (!value) { S.error = 'Paste the value first.'; draw(); return; }
      await guard('secret', async () => { await call('setSecret', { builder: S.builder, name, value }); toast(`${name} is saved in the builder.`); });
      refreshBuild();
    });
    root.addEventListener('click', async (e) => {
      const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
      const o = e.target.closest('[data-open]'); if (o) { call('openPage', { url: o.dataset.open }).catch((err) => toast(err.message, 'error')); return; }
      const r = e.target.closest('[data-repo]');
      if (r) {
        S.repo = r.dataset.repo; S.plan = null; S.builder = ''; S.progress = {};
        const saved = await call('builders').catch(() => ({}));
        if (saved[S.repo]) { S.builder = saved[S.repo].builder; [S.owner, S.name] = S.builder.split('/'); }
        draw(); return;
      }
      const sa = e.target.closest('[data-secret-auto]');
      if (sa) { await guard('secret', async () => { await call('setSecret', { builder: S.builder, name: 'PRIVATE_REPO', repo: S.repo }); toast('PRIVATE_REPO is saved in the builder.'); }); refreshBuild(); return; }
      const dl = e.target.closest('[data-download]');
      if (dl) { await guard('download', async () => { const res = await call('download', { repo: S.repo, id: Number(dl.dataset.download) }); if (!res.canceled) toast(`Saved ${res.saved} files.`); }); return; }
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'status') status();
      if (act === 'signIn') { await call('signInStart').catch(() => null); status(); schedule(); }
      if (act === 'signCancel') { await call('signInCancel').catch(() => null); status(); }
      if (act === 'signOpen') call('signInOpen').catch(() => null);
      if (act === 'shuffle') { S.name = neutralName(); draw(); }
      if (act === 'plan') await guard('plan', async () => { S.plan = await call('plan', { repo: S.repo, owner: S.owner, name: S.name || undefined }); S.name = S.plan.builder.split('/')[1]; S.step = 'plan'; });
      if (act === 'setup') {
        const ok = ctx && ctx.confirm ? await ctx.confirm({ action: `Create the public builder ${S.plan.builder}`, affected: `A new public repository with neutral workflows, and one commit adding a .builder folder to ${S.repo} on ${S.plan.branch}.` }) : true;
        if (!ok) return;
        S.progress = {};
        await guard('setup', async () => { const res = await call('setup', { repo: S.repo }); S.builder = res.builder; toast(res.created ? 'The builder is ready. Add its secrets next.' : 'The builder is updated.'); S.step = 'secrets'; });
        refreshBuild();
      }
      if (act === 'secretsRefresh') refreshBuild();
      if (act === 'refreshRuns') refreshBuild();
      if (act === 'run') {
        const missing = ((S.plan && S.plan.secrets) || []).filter((s) => !S.present.includes(s));
        if (missing.length) { S.error = `Add these secrets first: ${missing.join(', ')}.`; draw(); return; }
        await guard('run', async () => { await call('run', { builder: S.builder, workflow: root.querySelector('[data-x="wf"]').value, ref: root.querySelector('[data-x="ref"]').value.trim() }); toast('The build started. It shows below in a few seconds.'); });
        setTimeout(refreshBuild, 4000);
      }
    });

    draw(); status();
    const timer = setInterval(() => { if (alive && S.step === 'build') refreshBuild(); }, 20000);
    return () => { alive = false; clearTimeout(poll); clearInterval(timer); if (typeof off === 'function') off(); };
  }

  let cleanup = null;
  window.MVLTools.register({ id: 'public-builder', title: 'Public builder', group: 'Developer tools', icon: 'shield_lock', summary: 'Build a private repository on free public GitHub runners; your steps and logs stay private and the output comes back as a hidden draft', mount(el, ctx) { cleanup = mount(el, ctx); }, unmount() { if (typeof cleanup === 'function') cleanup(); cleanup = null; } });
})();
