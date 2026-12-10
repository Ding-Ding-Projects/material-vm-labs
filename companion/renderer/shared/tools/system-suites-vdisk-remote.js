'use strict';
// Quick pack on a GitHub-hosted runner (feature remote-quick-pack): the part of the Quick pack panel
// that packs on a public hosted Windows runner instead of this PC. Everything that needs gh, files or
// the network goes through window.mvlRemotePack (companion/src/shared/remote-pack-ipc.js), which runs
// Material File Encryptor's engine. Built from the RemoteQuickPack board on the design canvas.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const size = (n) => (n == null || !isFinite(n) ? 'unknown' : n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB');
  const STATE_TEXT = { idle: 'Not checked yet', checking: 'Checking the sign-in…', 'signed-out': 'Not signed in to GitHub', 'needs-scopes': 'Signed in, but missing permissions', starting: 'Starting the GitHub sign-in…', waiting: 'Waiting for you to approve on GitHub', 'signed-in': 'Signed in', cancelled: 'Sign-in cancelled', failed: 'Sign-in failed', unavailable: 'The GitHub CLI is not available' };

  function mount(el, opts) {
    const api = window.mvlRemotePack;
    if (!api) { el.innerHTML = '<p class="sys-meta">Packing on a GitHub-hosted runner needs the desktop app.</p>'; return () => {}; }
    const call = async (action, payload) => { const r = await api.call(action, payload); if (!r.ok) throw new Error(r.error); return r.value; };
    const S = { sign: null, about: null, plan: null, jobs: [], confirmed: '' };
    el.innerHTML = `<section class="sys-panel rqp" aria-label="Pack on a GitHub-hosted runner">
<h4>Or pack on a GitHub-hosted runner</h4>
<p class="sys-meta">For when this PC cannot or should not pack: no administrator rights, little free space or a slow disk. The result is the same: one new VHDX beside the items, every file checked by SHA-256, nothing overwritten. The files are encrypted on this PC before they leave, and the runner encrypts the VHDX before sending it back.</p>
<div data-x="gh"></div><div data-x="sign"></div><div data-x="plan"></div><h4>Runner jobs</h4><div data-x="jobs" aria-live="polite"></div></section>`;
    const $ = (s) => el.querySelector(`[data-x="${s}"]`);
    async function drawGh() {
      const g = await call('ghStatus').catch((e) => ({ present: false, reason: e.message }));
      $('gh').innerHTML = g.present ? '' : `<p class="warn">${esc(g.reason)}</p><button type="button" class="btn sm" data-r="recheck">Check again</button>`;
      return g.present;
    }
    async function drawSign() {
      if (!S.about) S.about = await call('about').catch(() => null);
      S.sign = await call('signInStatus').catch((e) => ({ state: 'failed', reason: e.message }));
      const s = S.sign; const scopes = (S.about && S.about.scopes) || [];
      let html = `<p><strong>GitHub:</strong> ${esc(STATE_TEXT[s.state] || s.state)}${s.account ? ' as <strong>' + esc(s.account) + '</strong>' : ''}${s.reason ? ' · ' + esc(s.reason) : ''}</p>`;
      if (s.state === 'waiting' && s.code) html += `<div class="sys-row"><label class="field">One-time code<input readonly value="${esc(s.code)}" data-x="code" class="mono" aria-label="One-time code"></label><button type="button" class="btn sm" data-r="copy">Copy the code</button><a href="${esc((S.about && S.about.devicePage) || 'https://github.com/login/device')}" data-r="open" class="btn sm tonal">Open https://github.com/login/device</a><button type="button" class="btn sm" data-r="cancel-sign">Cancel</button></div><p class="sys-meta">Type the code and approve on GitHub's own page. Your password is never typed here.</p>`;
      else if (s.state !== 'signed-in') html += `<p class="sys-meta">It asks only for these permissions:</p><ul class="sys-meta">${scopes.map((x) => `<li><code>${esc(x.scope)}</code>: ${esc(x.en)}</li>`).join('')}</ul><button type="button" class="btn sm primary" data-r="sign-in">Sign in to GitHub</button>`;
      else html += `<div class="sys-row"><label class="sys-meta"><input type="checkbox" data-x="acct"${S.confirmed === s.account ? ' checked' : ''}> Pack with the account <strong>${esc(s.account)}</strong></label><button type="button" class="btn sm" data-r="sign-out">Sign out</button></div>`;
      $('sign').innerHTML = html;
      if (s.state === 'waiting' || s.state === 'starting' || s.state === 'checking') setTimeout(() => { if (el.isConnected) drawSign(); }, 2000);
    }
    async function drawPlan() {
      const items = opts.getItems();
      if (!items.length) { $('plan').innerHTML = '<p class="sys-meta">Add files or folders above to see the plan.</p>'; return; }
      $('plan').innerHTML = '<p class="sys-meta">Working out the plan…</p>';
      try { S.plan = await call('plan', { items: items.map((p) => ({ path: p })), fileSystem: opts.getFs() }); } catch (e) { $('plan').innerHTML = `<p class="warn">${esc(e.message)}</p>`; return; }
      const p = S.plan;
      $('plan').innerHTML = `<p><strong>${p.files}</strong> files in ${p.folders} folders, ${size(p.inputBytes)}, become <code>${esc(p.target)}</code> (${size(p.vhdxBytes)}, ${esc(p.fileSystem)}).</p>
<table class="sys-table"><thead><tr><th scope="col">Limit</th><th scope="col">This job needs</th><th scope="col">Limit</th><th scope="col">Fits</th></tr></thead><tbody>${p.limits.checks.map((c) => `<tr><td>${esc(c.en)}</td><td>${c.id === 'parts' ? c.need : size(c.need)}</td><td>${c.id === 'parts' ? c.limit : size(c.limit)}</td><td>${c.ok ? 'Yes' : '<strong>No</strong>'}</td></tr>`).join('')}</tbody></table>
<p class="sys-meta">A hosted runner job can run for at most ${Math.round((p.limits.jobMinutes || 360) / 60)} hours.</p>
<p class="warn">The temporary repository is public until it is deleted: anyone could see the encrypted parts and the run's logs (counts, sizes and timings only, never a file name or the password) until then.</p>
<button type="button" class="btn primary" data-r="start" ${p.limits.ok ? '' : 'disabled'}>Pack on GitHub…</button>${p.limits.ok ? '' : '<p class="warn">This job is over a limit, so it cannot start.</p>'}`;
    }
    async function drawJobs() {
      const r = await call('jobs').catch(() => ({ jobs: [] })); S.jobs = r.jobs || [];
      const stages = (S.about && S.about.stages) || [];
      $('jobs').innerHTML = S.jobs.length ? S.jobs.map((j) => `<div class="sys-item"><div class="sys-row"><strong class="grow">${esc(j.target)}</strong><span class="chip">${esc(j.state)}</span></div>
<ol class="rqp-stages">${stages.map((s) => `<li data-on="${j.stage === s.id}" data-done="${j.done.includes(s.id)}">${j.done.includes(s.id) ? '✓ ' : j.stage === s.id && j.state === 'running' ? '… ' : ''}${esc(s.en)}${j.stage === s.id && j.progress ? ` (${size(j.progress.done)} of ${size(j.progress.total)})` : ''}</li>`).join('')}</ol>
${j.steps && j.steps.length ? `<p class="sys-meta">Runner: ${j.steps.map((s) => esc(s.name) + ' ' + esc(s.conclusion || s.status)).join(' · ')}</p>` : ''}
${j.error ? `<p class="warn">Stopped at ${esc(j.errorStage)}: ${esc(j.error)}</p>` : ''}${j.needsManualDelete ? `<p class="warn">The temporary repository could not be deleted: delete it yourself at <a href="https://github.com/${esc(j.needsManualDelete)}/settings">its settings page</a>.</p>` : ''}${j.placed ? `<p>Placed <code>${esc(j.placed)}</code>; ${j.files} files checked.</p>` : ''}
<div class="sys-row">${j.state === 'running' ? `<button type="button" class="btn sm" data-r="cancel" data-id="${esc(j.id)}">Cancel</button>` : ''}${['failed', 'interrupted'].includes(j.state) ? `<button type="button" class="btn sm" data-r="retry" data-id="${esc(j.id)}">Retry from this stage</button><button type="button" class="btn sm" data-r="cleanup" data-id="${esc(j.id)}">Clean up</button>` : ''}</div></div>`).join('') : '<p class="sys-meta">No runner jobs yet.</p>';
    }
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return; const r = b.dataset.r;
      try {
        if (r === 'recheck') { if (await drawGh()) drawSign(); }
        if (r === 'sign-in') { await call('signInStart'); drawSign(); }
        if (r === 'cancel-sign') { await call('signInCancel'); drawSign(); }
        if (r === 'open') { e.preventDefault(); await call('signInOpen'); }
        if (r === 'copy') { await navigator.clipboard.writeText($('code').value); opts.toast('Code copied.'); }
        if (r === 'sign-out') { await call('signOut'); S.confirmed = ''; drawSign(); }
        if (r === 'start') {
          if (!S.sign || S.sign.state !== 'signed-in') return opts.toast('Sign in to GitHub first.', 'error');
          if (S.confirmed !== S.sign.account) return opts.toast('Tick the box to confirm the GitHub account first.', 'error');
          const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Pack on a public GitHub runner', affected: `A temporary public repository under ${S.sign.account} holds the encrypted parts and the run's bare logs until the VHDX is back, then it is deleted.`, anchor: b }) : false;
          if (!ok) return;
          await call('start', { items: opts.getItems().map((p) => ({ path: p })), fileSystem: opts.getFs(), account: S.sign.account }); opts.toast('Started. Each stage shows here as it runs.'); drawJobs();
        }
        if (r === 'cancel') { await call('cancel', { id: b.dataset.id }); drawJobs(); }
        if (r === 'retry') { await call('retry', { id: b.dataset.id }); drawJobs(); }
        if (r === 'cleanup') { await call('cleanUp', { id: b.dataset.id }); drawJobs(); }
      } catch (err) { opts.toast(err.message, 'error'); }
    });
    el.addEventListener('change', (e) => { if (e.target.dataset.x === 'acct') S.confirmed = e.target.checked && S.sign ? S.sign.account : ''; });
    const off = api.onEvent(() => { if (el.isConnected) drawJobs(); });
    (async () => { if (await drawGh()) await drawSign(); drawPlan(); drawJobs(); })();
    return { refreshPlan: drawPlan, close: off };
  }
  window.MVLRemotePackUI = { mount };
})();
