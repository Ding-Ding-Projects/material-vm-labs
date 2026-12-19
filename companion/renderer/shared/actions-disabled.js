'use strict';
// When GitHub says GitHub Actions is disabled for a user, an organization or a repository (most often
// as an HTTP 422), every app plays a drumroll that speeds up into a cymbal crash, then reveals the
// account on a glass card that stays until it is dismissed: the account, its scope, GitHub's exact
// message, what was being done, and what to do about it. Any other 422 stays an ordinary error.
//
// Reduced motion, Low stimulation and motion off go straight to the card with a still drum. Tokens
// and secrets never reach the card: anything shaped like a GitHub token or an Authorization header
// is replaced before the text is shown.
//
// MVLActionsDisabled.detect(text, context) -> null | { scope, account, message, settingsUrl }
// MVLActionsDisabled.check(text, context)  -> shows the reveal when detect() matches; returns the match
// MVLActionsDisabled.show(match, { doing, onRetry })
(function () {
  const PHRASE = /\b(?:GitHub\s+)?Actions\s+(?:is|are|has\s+been|have\s+been)\s+(?:currently\s+)?disabled\s+(?:for|on)\s+(?:this|the|your)\s+(repository|repo|organi[sz]ation|org|user|account|enterprise)\b[^\n]{0,160}/i;
  const SECRET = [
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g,
    /\b(Authorization|Bearer|token)\s*[:=]?\s+[A-Za-z0-9._\-]{12,}/gi,
    /\b[A-Za-z0-9+/]{40,}={0,2}\b/g
  ];
  const redact = (s) => SECRET.reduce((t, re) => t.replace(re, (m, k) => (k ? k + ' [hidden]' : '[hidden]')), String(s == null ? '' : s));
  const SCOPE = { repository: 'Repository', repo: 'Repository', organization: 'Organization', organisation: 'Organization', org: 'Organization', user: 'User account', account: 'User account', enterprise: 'Enterprise' };
  const OWNER_REPO = /(?:^|[\s'"(=:])([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})\b/g;
  const NOT_OWNER = /^(?:https?|www|api|repos|orgs|users|user|actions|runners|settings|organizations|enterprises)$/i;

  function detect(text, context) {
    const all = String(text == null ? '' : text);
    const m = PHRASE.exec(all);
    if (!m) return null;
    const kind = m[1].toLowerCase();
    const scope = SCOPE[kind] || 'Account';
    const ctx = String(context == null ? '' : context) + '\n' + all;
    const flat = ctx.replace(/https?:\/\/(?:api\.)?github\.com\//gi, ' ').replace(/(^|[\s'"(=:])(?:repos|orgs|users)\//gi, '$1');
    const or = [...flat.matchAll(OWNER_REPO)].find((x) => !NOT_OWNER.test(x[1]));
    let account = '', settingsUrl = '';
    if (or) {
      if (scope === 'Repository') { account = or[1] + '/' + or[2]; settingsUrl = `https://github.com/${or[1]}/${or[2]}/settings/actions`; }
      else if (scope === 'Organization') { account = or[1]; settingsUrl = `https://github.com/organizations/${or[1]}/settings/actions`; }
      else account = or[1];
    }
    if (!settingsUrl) settingsUrl = scope === 'User account' ? 'https://github.com/settings/actions' : 'https://docs.github.com/actions/administering-github-actions';
    return { scope, account: account || 'Your GitHub account', message: redact(m[0].trim()).slice(0, 240), settingsUrl, status: /\b422\b/.test(all) ? 422 : null };
  }

  const still = () => {
    const d = document.documentElement;
    return d.dataset.motion === 'off' || d.dataset.reduceMotion === 'true' || d.dataset.adhdLowStimulation === 'on' ||
      (d.dataset.reduceMotion !== 'false' && !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  };
  const icon = (n) => (window.MVLIcon ? window.MVLIcon.html(n) : '');
  let open = null;

  function show(match, opts) {
    if (!match || typeof document === 'undefined') return null;
    opts = opts || {};
    if (open) open.remove();
    const wrap = document.createElement('div');
    wrap.className = 'ad-scrim' + (still() ? ' ad-still' : '');
    wrap.innerHTML = `<div class="ad-roll" aria-hidden="true"><span class="ad-drum">${icon('music_note')}</span><span class="ad-sticks"><i></i><i></i></span><p class="ad-wait">Checking what GitHub said</p></div>
<section class="ad-card" role="alertdialog" aria-modal="true" aria-labelledby="adTitle" aria-describedby="adMsg" tabindex="-1">
<span class="ad-eyebrow">GitHub Actions is disabled</span>
<h2 id="adTitle" data-i18n-skip></h2>
<div class="ad-facts"><div><span class="small">Scope</span><strong data-scope></strong></div><div><span class="small">What was being done</span><strong data-doing data-i18n-skip></strong></div></div>
<pre class="ad-msg mono" id="adMsg" data-i18n-skip></pre>
<p class="small ad-help">Someone who owns this account can turn GitHub Actions back on in its settings. Nothing else was changed.</p>
<div class="row ad-acts"><button type="button" class="btn primary mvl-shine" data-ad="open">${icon('open_in_new')}Open the Actions settings</button><button type="button" class="btn" data-ad="copy">${icon('content_copy')}Copy the address</button>${opts.onRetry ? '<button type="button" class="btn" data-ad="retry">' + icon('refresh') + 'Try again</button>' : ''}<button type="button" class="btn light" data-ad="close">Dismiss</button></div>
</section>`;
    wrap.querySelector('#adTitle').textContent = match.account;
    wrap.querySelector('[data-scope]').textContent = match.scope;
    wrap.querySelector('[data-doing]').textContent = String(opts.doing || 'Talking to GitHub').slice(0, 200);
    wrap.querySelector('#adMsg').textContent = (match.status ? 'HTTP ' + match.status + ': ' : '') + match.message;
    const card = wrap.querySelector('.ad-card');
    const prev = document.activeElement;
    const close = () => { wrap.remove(); open = null; if (prev && prev.focus) prev.focus(); };
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ad]'); if (!b) return;
      const a = b.dataset.ad;
      if (a === 'close') close();
      if (a === 'open') { const o = (window.mvlDocs && window.mvlDocs.openExternal) || (window.mvl && window.mvl.openExternal); if (o) o(match.settingsUrl); else window.open(match.settingsUrl, '_blank', 'noopener'); }
      if (a === 'copy') { const c = window.mvl && window.mvl.copy ? window.mvl.copy(match.settingsUrl) : navigator.clipboard && navigator.clipboard.writeText(match.settingsUrl); Promise.resolve(c).then(() => window.MVL && window.MVL.toast && window.MVL.toast('Copied ' + match.settingsUrl)); }
      if (a === 'retry') { close(); opts.onRetry(); }
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Tab') { const f = [...card.querySelectorAll('button')]; if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
    });
    document.body.append(wrap); open = wrap;
    const reveal = () => { wrap.classList.add('ad-revealed'); const first = card.querySelector('[data-ad="open"]'); (first || card).focus(); };
    // The drumroll lasts 2.4 seconds and ends in a crash; with motion stopped the card shows at once.
    if (still()) reveal(); else { if (window.MVLNotify && window.MVLNotify.cue) window.MVLNotify.cue('error'); setTimeout(reveal, 2400); }
    return wrap;
  }

  function check(text, context, opts) { const m = detect(text, context); if (m && !open) show(m, opts); return m; }

  const api = { detect, check, show, redact };
  if (typeof window !== 'undefined') window.MVLActionsDisabled = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
