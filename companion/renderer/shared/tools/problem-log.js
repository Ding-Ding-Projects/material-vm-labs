'use strict';
// Private problem log repository (feature private-problem-log), the Tools page. The manager can keep a
// grouped log of its own failures and, only when you choose, send it to a private GitHub repository
// you created or checked here. Every rule (cleaning, grouping, checks before a send, one send an hour,
// read-back) lives in the main process (companion/src/shared/problem-log-core.js); this page only shows
// the state and asks.
(function () {
  const api = window.mvlProblemLog;
  if (!api || !window.MVLTools) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ic = (n) => (window.MVLIcon ? window.MVLIcon.html(n) : '');
  const call = async (a, p) => { const r = await api.call(a, p || {}); if (!r || !r.ok) throw new Error(r && r.error || 'The request did not finish.'); return r.value; };
  const when = (s) => { if (!s) return 'never'; const d = new Date(s); return isNaN(d) ? String(s) : d.toLocaleString([], { hour12: false, month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); };

  // Failures from notifications are recorded here (the main process keeps them only while the log is on).
  if (window.MVLNotify && window.MVLNotify.onChange) {
    let seen = new Set((window.MVLNotify.list() || []).map((i) => i.id));
    window.MVLNotify.onChange(() => {
      for (const i of window.MVLNotify.list() || []) {
        if (seen.has(i.id)) continue; seen.add(i.id);
        if (i.kind === 'error') call('record', { category: String(i.title || 'error').replace(/\s+(failed|did not finish).*$/i, '').slice(0, 40), code: (/exit code (\d+)/i.exec(i.body || '') || [])[1] || 'error', message: i.body }).catch(() => {});
      }
      if (seen.size > 500) seen = new Set([...seen].slice(-200));
    });
  }

  function mount(el) {
    el.innerHTML = `<div class="pl-root">
<p class="small">Keep a grouped log of the manager's failures and, only if you choose, send it once an hour to a private GitHub repository of yours. Paths, addresses, e-mail addresses, tokens and passwords are taken out before anything is kept; raw logs never leave this PC.</p>
<section class="card pl-sec"><h3>${ic('toggle_on')}The log</h3><label class="row pl-switch"><input type="checkbox" data-pl="enabled"> Keep a problem log on this PC</label><p class="small" data-pl="state" role="status"></p></section>
<section class="card pl-sec"><h3>${ic('key')}GitHub sign-in</h3><p class="small" data-pl="gh" role="status">Checking for the GitHub CLI…</p><div class="row"><button type="button" class="btn primary" data-pla="signin">Sign in with GitHub</button><button type="button" class="btn" data-pla="open" hidden>Open GitHub's approval page</button><button type="button" class="btn light" data-pla="cancel" hidden>Cancel</button></div></section>
<section class="card pl-sec"><h3>${ic('lock')}Private repository</h3><p class="small" data-pl="dest" role="status"></p>
<div class="row"><label class="field grow">New private repository name<input data-pl="newname" value="mvl-problem-log" spellcheck="false"></label><button type="button" class="btn" data-pla="create">Create it, private</button></div>
<div class="row"><label class="field grow">Or use one you own (owner/name)<input data-pl="existing" placeholder="owner/name" spellcheck="false"></label><button type="button" class="btn" data-pla="verify">Check and use it</button></div></section>
<section class="card pl-sec"><h3>${ic('send')}Sending</h3><label class="row pl-switch"><input type="checkbox" data-pl="auto"> Send automatically, at most once an hour</label>
<p class="small" data-pl="queue" role="status"></p>
<div class="row"><button type="button" class="btn" data-pla="preview">Show exactly what would be sent</button><button type="button" class="btn" data-pla="send">Send now</button><button type="button" class="btn" data-pla="resume" hidden>Resume</button><button type="button" class="btn danger" data-pla="clear">Clear the queue</button></div>
<pre class="log pl-preview mono" data-pl="preview" tabindex="0" hidden></pre><ul class="pl-history" data-pl="history"></ul></section>
<p class="small pl-err" data-pl="err" role="alert"></p></div>`;
    const $ = (s) => el.querySelector(s);
    const err = (e) => { $('[data-pl="err"]').textContent = e ? String(e.message || e) : ''; };
    function draw(s) {
      $('[data-pl="enabled"]').checked = !!s.enabled; $('[data-pl="auto"]').checked = !!s.autoSend; $('[data-pl="auto"]').disabled = !s.enabled || !s.destination;
      $('[data-pl="state"]').textContent = s.enabled ? 'On. Failures are grouped by kind with a count and the first and last time.' : 'Off. Nothing is kept or sent.';
      $('[data-pl="dest"]').textContent = s.destination ? `Sending to ${s.destination.owner}/${s.destination.repo} (private), as ${s.destination.account}.` : 'No repository chosen. The log only ever goes to a private repository, and the app never changes visibility.';
      $('[data-pl="queue"]').textContent = (s.paused ? 'Paused: ' + s.paused + ' ' : '') + `${s.queued} problem${s.queued === 1 ? '' : 's'} in ${s.groups} group${s.groups === 1 ? '' : 's'} waiting. Last send: ${when(s.lastSent)}.` + (s.nextAttempt ? ` Next try: ${when(s.nextAttempt)}.` : '');
      $('[data-pla="resume"]').hidden = !s.paused;
      $('[data-pl="history"]').innerHTML = (s.history || []).map((h) => `<li class="small">${esc(when(h.at))}: ${esc(h.problems)} problems in ${esc(h.groups)} groups, read back from ${esc(h.path)}</li>`).join('');
    }
    async function refresh() { try { draw(await call('status')); err(); } catch (e) { err(e); } }
    async function ghLine() {
      try {
        const g = await call('ghStatus');
        if (!g.present) { $('[data-pl="gh"]').textContent = g.reason; $('[data-pla="signin"]').disabled = true; return; }
        const st = await call('signInStatus');
        $('[data-pl="gh"]').textContent = st.state === 'signed-in' ? `Signed in as ${st.account}.` : st.state === 'waiting' ? `Approve the sign-in on GitHub's own page${st.code ? ' with the code ' + st.code : ''}.` : st.state === 'needs-scopes' ? `Signed in as ${st.account}; GitHub needs to add repository access.` : 'Not signed in. The sign-in opens GitHub\'s own device approval page in your browser; your password never passes through this app.';
        $('[data-pla="signin"]').hidden = st.state === 'signed-in'; $('[data-pla="open"]').hidden = st.state !== 'waiting'; $('[data-pla="cancel"]').hidden = st.state !== 'waiting';
        if (['starting', 'waiting', 'checking'].includes(st.state)) setTimeout(ghLine, 2000);
        if (st.state === 'failed' || st.state === 'cancelled') $('[data-pl="gh"]').textContent = st.state === 'failed' ? 'The sign-in did not finish' + (st.reason === 'expired' ? ' in time' : '') + '. Try again.' : 'The sign-in was cancelled.';
      } catch (e) { err(e); }
    }
    el.addEventListener('change', async (e) => {
      try {
        if (e.target.matches('[data-pl="enabled"]')) draw(await call('setEnabled', { on: e.target.checked }));
        if (e.target.matches('[data-pl="auto"]')) draw(await call('setAutoSend', { on: e.target.checked }));
        err();
      } catch (x) { err(x); refresh(); }
    });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-pla]'); if (!b) return;
      const a = b.dataset.pla; b.disabled = true;
      try {
        if (a === 'signin') { await call('signInStart'); ghLine(); }
        if (a === 'open') await call('signInOpen');
        if (a === 'cancel') { await call('signInCancel'); ghLine(); }
        if (a === 'create') draw(await call('createRepo', { name: $('[data-pl="newname"]').value.trim() }));
        if (a === 'verify') draw(await call('verifyRepo', { fullName: $('[data-pl="existing"]').value.trim() }));
        if (a === 'preview') { const p = await call('preview'); const pre = $('[data-pl="preview"]'); pre.hidden = false; pre.textContent = p.text ? 'Would write ' + p.path + '\n\n' + p.text : 'Nothing is waiting to be sent.'; }
        if (a === 'send') { const r = await call('sendNow'); draw(r.summary); if (window.MVL && window.MVL.toast) window.MVL.toast(r.sent ? 'Sent and read back from GitHub' : r.reason); }
        if (a === 'resume') draw(await call('resume'));
        if (a === 'clear') {
          const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Clear the problem log queue', affected: 'Every problem waiting to be sent is removed from this PC. Batches already sent stay in the repository.', anchor: b }) : false;
          if (ok) draw(await call('clear', { confirm: 'clear' }));
        }
        err();
      } catch (x) { err(x); } finally { b.disabled = false; }
    });
    refresh(); ghLine();
  }

  window.MVLTools.register({ id: 'problem-log', title: 'Private problem log', group: 'Safety', summary: 'Grouped failures, sent once an hour to a private GitHub repository only if you choose', icon: 'error', mount });
})();
