'use strict';
// Guided domain controller wizard. Five plain-language steps, Back and Next, then one real `mvl dc`
// job: Windows Server 2025 installs unattended and is promoted to the first domain controller of a
// new forest. Every check here mirrors the CLI's own checks; the CLI decides, this only explains.
(function () {
  const DOMAIN = /^(?=.{3,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?=[a-z0-9-]*[a-z])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  const NETBIOS = /^(?=[A-Za-z0-9-]*[A-Za-z])[A-Za-z0-9](?:[A-Za-z0-9-]{0,13}[A-Za-z0-9])?$/;
  const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const SUGGESTIONS = ['lab.test', 'corp.lab.test', 'ad.home.test'];
  const STEPS = [
    ['intro', 'What this makes'],
    ['domain', 'Name your domain'],
    ['password', 'Administrator password'],
    ['media', 'Installation media'],
    ['review', 'Review and create']
  ];
  // The icon each step shows until it is done; done steps show a filled check (UglyFixes board, spot 4).
  const STEP_ICON = { intro: 'info', domain: 'dns', password: 'password', media: 'album', review: 'fact_check' };

  // Same rules as the CLI's Get-MvlNetbiosSuggestion: first label with a letter, up to 15 characters.
  function netbiosFor(domain, computer) {
    for (const label of String(domain).split('.')) {
      let c = label.toUpperCase().replace(/[^A-Z0-9-]/g, '').replace(/^-+|-+$/g, '');
      if (c.length > 15) c = c.slice(0, 15).replace(/-+$/, '');
      if (/[A-Z]/.test(c) && c !== String(computer).toUpperCase()) return c;
    }
    return 'LABDOMAIN';
  }
  function domainChecks(raw) {
    const d = String(raw).trim().replace(/\.$/, '').toLowerCase();
    const labels = d.split('.');
    return {
      value: d,
      list: [
        ['parts', 'At least two parts separated by dots, like corp.lab.test', labels.length >= 2 && labels.every((l) => l.length > 0)],
        ['chars', 'Only letters, digits and hyphens in each part', d.length > 0 && labels.every((l) => /^[a-z0-9-]*$/.test(l))],
        ['edges', 'No part starts or ends with a hyphen, and none is longer than 63', d.length > 0 && labels.every((l) => l.length <= 63 && !/^-|-$/.test(l))],
        ['last', 'The last part has a letter in it (not just numbers)', /[a-z]/.test(labels[labels.length - 1] || '')]
      ],
      ok: DOMAIN.test(d),
      local: /\.local$/.test(d)
    };
  }
  // Same rule as the CLI's Assert-MvlServerPassword: 8 to 127 characters, three of four groups.
  function passwordChecks(pw) {
    const groups = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
    return {
      list: [
        ['len', 'At least 8 characters', pw.length >= 8 && pw.length <= 127],
        ['mix', 'Three of these: capital letters, small letters, digits, symbols', groups >= 3]
      ],
      // eslint-disable-next-line no-control-regex
      ok: pw.length >= 8 && pw.length <= 127 && groups >= 3 && !/[\x00-\x1f]/.test(pw)
    };
  }
  const tick = (esc, ok, text) => `<li class="dcw-check ${ok ? 'ok' : ''}"><span class="dcw-mark" aria-hidden="true">${ok ? '✓' : '•'}</span><span>${esc(text)}</span><span class="vh">${ok ? 'met' : 'not met yet'}</span></li>`;

  function open(ctx) {
    const { api, openSheet, startJob, esc, toast } = ctx;
    const taken = () => (ctx.machines() || []).map((m) => String(m.Name).toLowerCase());
    let n = 1; while (taken().includes('dc-' + n)) n++;
    const w = { step: 0, domain: '', name: 'dc-' + n, computer: 'DC01', netbios: '', netbiosEdited: false, pwMode: 'own', pw: '', pw2: '', media: 'download', iso: null, index: 0, edition: 'desktop', plan: null, planError: '', planFor: '' };

    // DomainWizard (design/canvases/10-soft-glass): the steps in a side column, the current step beside them.
    openSheet(`<div class="dcw-side"><span class="eyebrow">New domain controller</span><h2 data-title>Make a domain controller</h2>
<ol class="dcw-steps" aria-label="Steps">${STEPS.map(([id, label], i) => `<li data-stepdot="${i}"><span class="dcw-num" aria-hidden="true">${window.MVLIcon.html(STEP_ICON[id])}</span><span class="dcw-lab">${esc(label)}<span class="dcw-when" data-when></span></span></li>`).join('')}</ol>
<div class="dcw-pbar" aria-hidden="true"><i data-pbar></i></div>
<p class="small dcw-note">Windows Server 2025, promoted to a domain controller by the command line. The install runs unattended and can take about an hour.</p></div>
<div class="dcw-main"><span class="eyebrow dcw-stepof" data-stepof></span>
<div class="dcw-body" data-body tabindex="-1"></div>
<div class="errbox" data-err role="alert" hidden></div>
<div class="row dcw-nav"><button type="button" class="btn go" data-cancel>Cancel</button><span class="grow"></span><button type="button" class="btn light" data-back>Back</button><button type="button" class="btn primary" data-next>Next</button></div></div>`, (el, close) => {
      el.classList.add('create-sheet', 'dcw');
      const body = el.querySelector('[data-body]');
      const err = el.querySelector('[data-err]');
      const showErr = (m) => { err.hidden = !m; err.textContent = m || ''; };

      function stepValid() {
        const id = STEPS[w.step][0];
        if (id === 'domain') {
          const c = domainChecks(w.domain);
          const nb = w.netbios || netbiosFor(c.value, w.computer);
          if (!c.ok) return 'The domain name does not pass every check yet.';
          if (!NETBIOS.test(nb) || nb.toUpperCase() === w.computer.toUpperCase()) return 'The short name needs 1 to 15 letters, digits or hyphens, with a letter, and must differ from the computer name.';
          if (!NETBIOS.test(w.computer)) return 'The computer name needs 1 to 15 letters, digits or hyphens, with a letter.';
          return '';
        }
        if (id === 'password' && w.pwMode === 'own') {
          if (!passwordChecks(w.pw).ok) return 'The password does not pass every check yet.';
          if (w.pw !== w.pw2) return 'The two passwords are different.';
        }
        if (id === 'media' && w.media === 'own' && !(w.iso && w.index)) return 'Choose your ISO and an edition, or switch back to the free download.';
        if (id === 'review') {
          if (!NAME_RE.test(w.name)) return 'The machine name needs letters, digits, dash or underscore; up to 40.';
          if (taken().includes(w.name.toLowerCase())) return 'A machine with this name already exists.';
          if (w.plan && w.plan.networkProblem) return w.plan.networkProblem;
          if (!w.plan) return w.planError || 'Still checking this PC. Wait a moment.';
        }
        return '';
      }

      function render() {
        const id = STEPS[w.step][0];
        for (const li of el.querySelectorAll('[data-stepdot]')) {
          const i = Number(li.dataset.stepdot);
          li.classList.toggle('done', i < w.step); li.classList.toggle('now', i === w.step);
          if (i === w.step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
          li.querySelector('[data-when]').textContent = i < w.step ? 'Done' : i === w.step ? 'Now' : 'Later';
          const ic = li.querySelector('.dcw-num .ms');
          ic.dataset.icon = i < w.step ? 'check_circle' : STEP_ICON[STEPS[i][0]];
          ic.classList.toggle('fill', i <= w.step);
        }
        el.querySelector('[data-pbar]').style.width = Math.round(((w.step + 0.5) / STEPS.length) * 100) + '%';
        el.querySelector('[data-stepof]').textContent = `Step ${w.step + 1} of ${STEPS.length}`;
        el.querySelector('[data-back]').hidden = w.step === 0;
        el.querySelector('[data-next]').textContent = id === 'review' ? 'Create domain controller' : 'Next';
        showErr('');
        body.classList.remove('dcw-in'); void body.offsetWidth; body.classList.add('dcw-in');
        if (id === 'intro') {
          body.innerHTML = `<p class="dcw-lead">A <b>domain controller</b> is the computer that keeps the user accounts and passwords for a Windows network. Other lab machines can join it and sign in with those accounts. This is the heart of Active Directory.</p>
<ul class="dcw-facts">
<li><b>What you get</b><span>A new Windows Server 2025 machine that runs as the first domain controller of a new domain you name, with its DNS server.</span></li>
<li><b>Where it lives</b><span>On a private host-only network: only this PC and your other lab machines can reach it. It has no internet.</span></li>
<li><b>How long</b><span>About an hour, all automatic. The first time also downloads the free 180-day Microsoft evaluation (6 GB).</span></li>
<li><b>What you do</b><span>Type a domain name and a password. Everything else is done for you, and you can cancel at any time.</span></li></ul>`;
        } else if (id === 'domain') {
          const c = domainChecks(w.domain);
          const nb = w.netbiosEdited ? w.netbios : netbiosFor(c.value, w.computer);
          body.innerHTML = `<label class="field dcw-big">Domain name<input data-f="domain" class="mono" value="${esc(w.domain)}" placeholder="corp.lab.test" autocomplete="off" spellcheck="false" aria-describedby="dcwDomHelp"></label>
<p class="small" id="dcwDomHelp">Use a name that ends in <b class="mono">.test</b>, or a domain you own. Do not use someone else's real domain.</p>
<div class="chips" role="group" aria-label="Suggestions">${SUGGESTIONS.map((s) => `<button type="button" class="chipbtn" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div>
<ul class="dcw-checks" aria-label="Domain name checks" data-domchecks>${c.list.map(([, t, ok]) => tick(esc, ok, t)).join('')}</ul>
<div class="warn" data-localwarn ${c.local ? '' : 'hidden'}>Names ending in .local clash with other devices on many networks. A name ending in .test is safer.</div>
<details class="dcw-adv"><summary>Advanced: short name and computer name</summary>
<div class="row"><label class="field grow">Short (NetBIOS) domain name<input data-f="netbios" class="mono" value="${esc(nb)}" maxlength="15" autocomplete="off" spellcheck="false"></label><label class="field grow">Computer name<input data-f="computer" class="mono" value="${esc(w.computer)}" maxlength="15" autocomplete="off" spellcheck="false"></label></div>
<p class="small">The short name is what people type before their user name, like <span class="mono" data-signin>${esc(nb)}\\Administrator</span>. It is made from your domain name; change it only if you need to.</p></details>`;
          const inp = body.querySelector('[data-f="domain"]');
          const refresh = () => {
            const cc = domainChecks(w.domain);
            body.querySelector('[data-domchecks]').innerHTML = cc.list.map(([, t, ok]) => tick(esc, ok, t)).join('');
            body.querySelector('[data-localwarn]').hidden = !cc.local;
            if (!w.netbiosEdited) body.querySelector('[data-f="netbios"]').value = netbiosFor(cc.value, w.computer);
            body.querySelector('[data-signin]').textContent = (body.querySelector('[data-f="netbios"]').value || 'DOMAIN').toUpperCase() + '\\Administrator';
          };
          inp.addEventListener('input', () => { w.domain = inp.value; refresh(); });
          body.querySelector('[data-f="netbios"]').addEventListener('input', (e) => { w.netbiosEdited = true; w.netbios = e.target.value.toUpperCase(); refresh(); });
          body.querySelector('[data-f="computer"]').addEventListener('input', (e) => { w.computer = e.target.value.toUpperCase(); refresh(); });
          body.querySelectorAll('[data-sug]').forEach((b) => b.addEventListener('click', () => { w.domain = b.dataset.sug; inp.value = w.domain; refresh(); inp.focus(); }));
          setTimeout(() => inp.focus());
        } else if (id === 'password') {
          const nb = (w.netbiosEdited ? w.netbios : netbiosFor(domainChecks(w.domain).value, w.computer));
          body.innerHTML = `<p class="dcw-lead">This password signs in as <b class="mono">${esc(nb)}\\Administrator</b>, the account that runs the whole domain.</p>
<div class="seg" role="group" aria-label="Password"><button type="button" data-pwmode="own" aria-pressed="${w.pwMode === 'own'}">I will type one</button><button type="button" data-pwmode="random" aria-pressed="${w.pwMode === 'random'}">Make one for me</button></div>
<div data-own ${w.pwMode === 'own' ? '' : 'hidden'}>
<div class="row"><label class="field grow">Password<input data-f="pw" type="password" autocomplete="new-password" value=""></label><label class="field grow">Type it again<input data-f="pw2" type="password" autocomplete="new-password" value=""></label></div>
<ul class="dcw-checks" aria-label="Password checks" data-pwchecks></ul></div>
<p class="small" data-random ${w.pwMode === 'random' ? '' : 'hidden'}>A long random password is made, saved encrypted for your Windows account on this PC, and used by the Remote Desktop button. You do not need to remember it.</p>
<p class="small">A second password, for Directory Services Restore Mode (a recovery mode), is made and saved encrypted automatically.</p>`;
          const pw = body.querySelector('[data-f="pw"]'), pw2 = body.querySelector('[data-f="pw2"]');
          pw.value = w.pw; pw2.value = w.pw2;
          const refresh = () => {
            const c = passwordChecks(w.pw);
            body.querySelector('[data-pwchecks]').innerHTML = c.list.map(([, t, ok]) => tick(esc, ok, t)).join('') + tick(esc, w.pw.length > 0 && w.pw === w.pw2, 'Both fields match');
          };
          pw.addEventListener('input', () => { w.pw = pw.value; refresh(); });
          pw2.addEventListener('input', () => { w.pw2 = pw2.value; refresh(); });
          body.querySelectorAll('[data-pwmode]').forEach((b) => b.addEventListener('click', () => { w.pwMode = b.dataset.pwmode; render(); }));
          refresh();
          if (w.pwMode === 'own') setTimeout(() => pw.focus());
        } else if (id === 'media') {
          const eds = w.iso ? w.iso.editions : [];
          body.innerHTML = `<p class="dcw-lead">Windows Server has to come from somewhere. The free evaluation from Microsoft runs for 180 days, which is plenty for a lab.</p>
<div class="seg" role="group" aria-label="Installation media"><button type="button" data-media="download" aria-pressed="${w.media === 'download'}">Free download from Microsoft</button>${w.plan && w.plan.goldenReady ? `<button type="button" data-media="golden" aria-pressed="${w.media === 'golden'}">From the Configuration Manager image</button>` : ''}${w.plan && w.plan.goldenExchangeReady ? `<button type="button" data-media="goldenEx" aria-pressed="${w.media === 'goldenEx'}">From the Exchange image</button>` : ''}<button type="button" data-media="own" aria-pressed="${w.media === 'own'}">Use my own ISO</button></div>
<p class="small" ${w.media === 'golden' ? '' : 'hidden'}>Starts from the Configuration Manager image on this PC, so Windows is not installed again and the Configuration Manager role has less to do. Checked against the SHA-256 its build recorded.</p>
<p class="small" ${w.media === 'goldenEx' ? '' : 'hidden'}>Starts from the Exchange image on this PC, so Windows is not installed or updated again and the Exchange role has less to do. Checked against the SHA-256 its build recorded.</p>
<p class="small" data-dl ${w.media === 'download' ? '' : 'hidden'}>Downloaded once from microsoft.com (6 GB) and checked against Microsoft's signatures. Later domain controllers reuse it.</p>
<div data-ownmedia ${w.media === 'own' ? '' : 'hidden'}><div class="row"><button type="button" class="btn cyan" data-pickiso>Choose a Server 2025 ISO</button><span class="small" role="status" data-isostatus>${w.iso ? esc(w.iso.path.split('\\').pop()) + ' checked' : ''}</span></div>
<div class="runlist" role="radiogroup" aria-label="Edition" data-eds>${eds.map((e) => `<label class="run"><input type="radio" name="dcwed" value="${esc(e.index)}" ${Number(e.index) === Number(w.index) ? 'checked' : ''}><span class="what">${esc(e.name)}<br><span class="small">${esc(e.installation)}</span></span></label>`).join('')}</div></div>
<fieldset class="who" data-edpick ${w.media === 'download' ? '' : 'hidden'}><legend>Edition</legend><div class="seg" role="group" aria-label="Edition"><button type="button" data-ed="desktop" aria-pressed="${w.edition === 'desktop'}">With desktop (recommended)</button><button type="button" data-ed="core" aria-pressed="${w.edition === 'core'}">Server Core, no desktop</button></div></fieldset>`;
          body.querySelectorAll('[data-media]').forEach((b) => b.addEventListener('click', () => { w.media = b.dataset.media; render(); }));
          body.querySelectorAll('[data-ed]').forEach((b) => b.addEventListener('click', () => { w.edition = b.dataset.ed; render(); }));
          body.querySelectorAll('input[name="dcwed"]').forEach((r) => r.addEventListener('change', () => { w.index = Number(r.value); }));
          const pick = body.querySelector('[data-pickiso]');
          if (pick) pick.addEventListener('click', async () => {
            const st = body.querySelector('[data-isostatus]');
            pick.disabled = true; st.textContent = 'Checking the ISO: signatures, editions and its SHA-256. This can take a minute.';
            try {
              const r = await api.selectServerMedia();
              if (r.cancelled) { st.textContent = 'No ISO chosen.'; return; }
              if (!r.ok || !r.data || !Array.isArray(r.data.editions) || !r.data.editions.length) { st.textContent = r.error || 'That ISO has no supported Windows Server 2025 edition.'; return; }
              w.iso = r.data;
              const desk = r.data.editions.find((e) => e.installation === 'Desktop Experience');
              w.index = Number((desk || r.data.editions[0]).index);
              render();
            } catch (e) { st.textContent = e.message || 'The ISO check could not start.'; } finally { pick.disabled = false; }
          });
        } else if (id === 'review') {
          const c = domainChecks(w.domain);
          const nb = (w.netbiosEdited ? w.netbios : netbiosFor(c.value, w.computer)).toUpperCase();
          const ed = w.media === 'own' && w.iso ? (w.iso.editions.find((e) => Number(e.index) === Number(w.index)) || {}).name : (w.edition === 'core' ? 'Standard Evaluation, Server Core' : 'Standard Evaluation, with desktop');
          const p = w.plan;
          body.innerHTML = `<dl class="kv dcw-review">
<dt>Domain</dt><dd class="mono">${esc(c.value)}</dd>
<dt>Sign in as</dt><dd class="mono">${esc(nb)}\\Administrator</dd>
<dt>Password</dt><dd>${w.pwMode === 'random' ? 'Made for you and saved encrypted' : 'The one you typed'}</dd>
<dt>Computer</dt><dd class="mono">${esc(w.computer)}</dd>
<dt>Address</dt><dd data-addr>${p ? esc(p.address ? p.address + '/' + p.prefixLength + ' on the host-only network' : 'not available') : esc(w.planError || 'Checking this PC...')}</dd>
<dt>Hypervisor</dt><dd data-hv>${p ? esc(p.hypervisor === 'vmware' ? 'VMware Workstation' : 'VirtualBox') : '...'}</dd>
<dt>Media</dt><dd>${esc(w.media === 'golden' ? 'Configuration Manager golden image on this PC' : w.media === 'goldenEx' ? 'Exchange golden image on this PC' : w.media === 'own' && w.iso ? w.iso.path.split('\\').pop() : (p && p.mediaDownloaded ? 'Microsoft evaluation, already downloaded' : 'Microsoft evaluation, downloaded now (6 GB)'))}</dd>
<dt>Edition</dt><dd>${esc(ed || '')}</dd></dl>
<label class="field">Machine name in this app<input data-f="name" class="mono" value="${esc(w.name)}" autocomplete="off" spellcheck="false"></label>
${p && p.networkProblem ? `<div class="warn">${esc(p.networkProblem)}</div>` : ''}
<p class="small">It takes about an hour. Watch it in Running operations; you can keep using the app, and cancel at any time.</p>`;
          body.querySelector('[data-f="name"]').addEventListener('input', (e) => { w.name = e.target.value.trim(); });
          const forKey = c.value + '|' + w.computer + '|' + nb;
          if (w.planFor !== forKey) {
            w.plan = null; w.planError = ''; w.planFor = forKey;
            api.run('dc-plan', { domain: c.value }).then((r) => {
              if (w.planFor !== forKey) return;
              if (r.ok && r.data) w.plan = r.data; else w.planError = r.error || 'This PC could not be checked.';
              if (STEPS[w.step][0] === 'review') render();
            });
          }
        }
        body.focus({ preventScroll: true });
        const t = body.querySelector('input:not([type="radio"]):not([hidden])');
        if (t && id !== 'intro') setTimeout(() => t.focus());
      }

      function go(delta) {
        if (delta > 0) {
          const bad = stepValid(); if (bad) { showErr(bad); return; }
          if (STEPS[w.step][0] === 'review') return create();
        }
        w.step = Math.max(0, Math.min(STEPS.length - 1, w.step + delta));
        render();
      }

      function create() {
        const c = domainChecks(w.domain);
        const nb = (w.netbiosEdited ? w.netbios : netbiosFor(c.value, w.computer)).toUpperCase();
        const params = { name: w.name, domain: c.value, netbios: nb, computer: w.computer, edition: w.edition, hv: w.plan ? w.plan.hypervisor : 'auto' };
        if (w.media === 'golden') params.golden = 'configmgr';
        if (w.media === 'goldenEx') params.golden = 'exchange';
        if (w.media === 'own' && w.iso) { params.iso = w.iso.path; params.index = w.index; }
        if (w.pwMode === 'random') params.randomPassword = true; else params.secret = w.pw;
        w.pw = ''; w.pw2 = '';
        close();
        const job = startJob(`Create domain controller ${w.name} for ${c.value} (about an hour)`, 'dc', params, { okText: `The domain controller is ready. Sign in as ${nb}\\Administrator.` });
        params.secret = '';
        if (toast) toast('Started. Follow it in Running operations.');
        if (ctx.onStarted) ctx.onStarted(w.name, job);
        Promise.resolve(job).then((r) => { if (r && r.ok && ctx.onReady) ctx.onReady(w.name, nb); });
      }

      el.querySelector('[data-next]').addEventListener('click', () => go(1));
      el.querySelector('[data-back]').addEventListener('click', () => go(-1));
      el.querySelector('[data-cancel]').addEventListener('click', () => { w.pw = ''; w.pw2 = ''; close(); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'INPUT' && e.target.type !== 'radio') { e.preventDefault(); go(1); }
      });
      render();
    }, () => { w.pw = ''; w.pw2 = ''; });
  }

  window.MVLDcWizard = { open, domainChecks, passwordChecks, netbiosFor };
})();
