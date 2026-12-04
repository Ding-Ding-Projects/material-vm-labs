'use strict';
// Running operations panel: one card per operation, drawn from design/canvases/10-soft-glass
// (OperationsMedia, "Running operations").
//
// Each card has an icon tile, the title and where it runs, the elapsed time, a status chip, Cancel and
// Dismiss, a segmented step bar with step rows, and the output tail. Steps come only from the real
// output of the command line:
//   "HH:MM:SS [..] Step 2 of 5: text"            a phase with a known total (domain lab, servers)
//   "HH:MM:SS [ok] Step name: success"           a finished GitHub Actions step (golden image builds)
//   "HH:MM:SS [..] Following https://.../runs/N"  the GitHub run being followed
// When an operation reports no steps the card says so and keeps the indeterminate bar; no count,
// duration or percentage is ever made up.
//
// MVLOps.mount(card, { title, op, params })  fills a new card and returns its view
// MVLOps.line(view, { stream, text })          adds one output line and updates the steps
// MVLOps.settle(view, 'done' | 'failed' | 'cancelled')
// MVLOps.header(panel, { onCollapse })        wires the panel's collapse button
(function () {
  const icon = (name, o) => (window.MVLIcon ? window.MVLIcon.html(name, o) : '');
  const LINE = /^(\d{2}):(\d{2}):(\d{2}) \[(\.\.|ok|!!|xx)\] (.*)$/;
  const STEP = /^Step (\d{1,2}) of (\d{1,2}): (.+)$/;
  const GH_STEP = /^(.+): (success|failure|skipped|cancelled|timed_out|neutral|action_required)$/;
  const FOLLOW = /^Following (https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/(\d{1,20}))\b/;
  const TONE = { '..': 'info', ok: 'ok', '!!': 'warn', xx: 'bad' };

  // Icon, tile shape and where an operation runs, by command.
  const GOLD = { icon: 'deployed_code', shape: 'leaf', where: 'On GitHub Actions · keeps running if this app closes' };
  const KIND = {
    'golden-build': GOLD, 'golden-follow': GOLD,
    'golden-download': { icon: 'cloud_download', shape: 'round', where: 'From GitHub to this PC' },
    'golden-open': { icon: 'folder_open', shape: 'soft', where: 'On this PC' },
    'golden-setup': { icon: 'construction', shape: 'soft', where: 'On GitHub and this PC' },
    'golden-report': { icon: 'description', shape: 'soft', where: 'On this PC' },
    media: { icon: 'album', shape: 'soft', where: 'On this PC' },
    new: { icon: 'computer', shape: 'soft' }, dc: { icon: 'dns', shape: 'round' }, 'dc-resume': { icon: 'dns', shape: 'round' },
    member: { icon: 'lan', shape: 'leaf' }, client: { icon: 'lan', shape: 'leaf' }, role: { icon: 'account_tree', shape: 'leaf' },
    stop: { icon: 'stop', shape: 'soft' }, start: { icon: 'play_arrow', shape: 'soft' }, up: { icon: 'play_arrow', shape: 'soft' },
    reset: { icon: 'restart_alt', shape: 'soft' }, rm: { icon: 'delete', shape: 'soft' }, remove: { icon: 'delete', shape: 'soft' },
    hv: { icon: 'install_desktop', shape: 'round' }, 'hv-install': { icon: 'install_desktop', shape: 'round' }, install: { icon: 'install_desktop', shape: 'round' }
  };
  const kindOf = (op) => KIND[op] || { icon: 'terminal', shape: 'soft' };
  const whereOf = (op, params) => kindOf(op).where || (params && typeof params.name === 'string' && /^[A-Za-z0-9][A-Za-z0-9-]{0,62}$/.test(params.name) ? 'Lab machine ' + params.name : 'On this PC');
  let seq = 0;

  function mount(card, o) {
    const k = kindOf(o.op), id = 'op' + (++seq);
    card.classList.add('opcard');
    card.dataset.op = String(o.op || '');
    if (o.params && /^(test|configmgr|exchange)$/.test(String(o.params.kind))) card.dataset.kind = o.params.kind;
    card.setAttribute('aria-labelledby', id + '-t');
    card.innerHTML = `<div class="op-main">
  <div class="op-top">
    <span class="op-tile sh-${k.shape}" aria-hidden="true">${icon(k.icon, { fill: true })}</span>
    <div class="op-id"><strong id="${id}-t" data-title></strong><span class="small" data-sub></span></div>
    <span class="op-tm mono" data-tm aria-label="Elapsed time"></span>
    <span class="chipst cyan" data-st>Running</span>
    <span class="op-acts"><button type="button" class="btn danger sm" data-cancel>${icon('cancel')}Cancel</button><button type="button" class="btn sm" data-close hidden>${icon('close')}Dismiss</button></span>
  </div>
  <div class="op-jobs" role="img" data-jobs hidden></div>
  <div class="bar run" data-ind><i></i></div>
  <ol class="op-steps" data-steps aria-label="Steps" hidden></ol>
  <p class="small op-none" data-none>This operation does not report separate steps. Its live output is beside this.</p>
</div>
<div class="op-out">
  <div class="op-out-head">${icon('terminal', { size: 'md' })}<strong>Output</strong><span class="op-follow" data-follow>Following</span></div>
  <pre class="log" tabindex="0" role="log" aria-live="off" aria-label="Output"></pre>
</div>`;
    card.querySelector('[data-title]').textContent = o.title;
    card.querySelector('[data-sub]').textContent = whereOf(o.op, o.params);
    const v = {
      card, op: o.op, log: card.querySelector('.log'), jobs: card.querySelector('[data-jobs]'), ind: card.querySelector('[data-ind]'),
      list: card.querySelector('[data-steps]'), none: card.querySelector('[data-none]'), follow: card.querySelector('[data-follow]'),
      steps: [], total: 0, final: null
    };
    // "Following" while the tail is pinned to the newest line; "Paused" after scrolling up to read.
    v.log.addEventListener('scroll', () => {
      const pinned = v.log.scrollTop + v.log.clientHeight >= v.log.scrollHeight - 30;
      v.follow.textContent = pinned ? 'Following' : 'Paused';
      v.follow.classList.toggle('paused', !pinned);
    }, { passive: true });
    return v;
  }

  function secs(m) { return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]); }
  function dur(a, b) {
    if (a == null || b == null) return '';
    let s = b - a; if (s < 0) s += 86400; // the clock passed midnight between the two lines
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  }

  // One output line: a muted time stamp and a toned message. textContent stays the exact line.
  function line(v, p) {
    const text = String(p.text == null ? '' : p.text);
    const div = document.createElement('div');
    const m = LINE.exec(text);
    if (m) {
      const t = document.createElement('span'); t.className = 'lt'; t.textContent = text.slice(0, 9);
      const x = document.createElement('span'); x.className = 'lx'; x.textContent = text.slice(9);
      div.append(t, x); div.dataset.tone = TONE[m[4]];
    } else div.textContent = text;
    if (p.stream === 'err') div.className = 'err';
    if (m) step(v, m);
    return div;
  }

  function step(v, m) {
    const at = secs(m), msg = m[5];
    const f = FOLLOW.exec(msg);
    if (f && /^golden-(build|follow)$/.test(v.op)) { v.card.querySelector('[data-sub]').textContent = 'On GitHub Actions · run ' + f[2] + ' · keeps running if this app closes'; return; }
    const s = STEP.exec(msg);
    if (s) {
      const n = +s[1], total = +s[2];
      if (n < 1 || total < n || total > 40) return;
      v.total = Math.max(v.total, total);
      for (const x of v.steps) if (x.state === 'run' && x.n < n) { x.state = 'ok'; x.end = at; }
      const old = v.steps.find((x) => x.n === n);
      if (old) old.name = s[3]; else v.steps.push({ n, name: s[3], state: 'run', start: at, end: null });
      v.steps.sort((a, b) => a.n - b.n);
      return draw(v);
    }
    const g = GH_STEP.exec(msg);
    if (g && /^golden-(build|follow)$/.test(v.op) && (m[4] === 'ok' || m[4] === 'xx')) {
      const ok = g[2] === 'success' || g[2] === 'skipped';
      v.steps.push({ n: v.steps.length + 1, name: g[1], state: ok ? (g[2] === 'skipped' ? 'skip' : 'ok') : 'bad', start: null, end: at, gh: true });
      if (v.steps.length > 60) v.steps.shift();
      draw(v);
    }
  }

  const ROW = {
    ok: ['check_circle', 'Done'], run: ['progress_activity', 'Running'], bad: ['error', 'Failed'],
    skip: ['do_not_disturb_on', 'Skipped'], stop: ['stop_circle', 'Cancelled'], wait: ['hourglass_empty', 'Waiting']
  };
  function draw(v) {
    const has = v.steps.length > 0;
    v.list.hidden = !has; v.none.hidden = has;
    // The segmented bar needs a known total; GitHub steps arrive one by one with no total, so they get
    // rows but keep the indeterminate bar.
    const seg = v.total > 0;
    v.jobs.hidden = !seg; v.ind.hidden = seg;
    if (seg) {
      const by = new Map(v.steps.map((x) => [x.n, x]));
      let html = '';
      for (let i = 1; i <= v.total; i++) { const x = by.get(i); html += `<i class="s-${x ? x.state : 'wait'}"></i>`; }
      v.jobs.innerHTML = html;
      const cur = v.steps.find((x) => x.state === 'run' || x.state === 'bad' || x.state === 'stop');
      const done = v.steps.filter((x) => x.state === 'ok').length;
      v.jobs.setAttribute('aria-label', cur ? `Step ${cur.n} of ${v.total} ${ROW[cur.state][1].toLowerCase()}` : `${done} of ${v.total} steps done`);
    }
    const rows = v.steps.map((x) => {
      const [ic, word] = ROW[x.state];
      const d = x.gh ? '' : dur(x.start, x.end);
      return `<li class="op-step st-${x.state}"><span class="ms${x.state === 'run' ? ' op-spin' : ''}" data-icon="${ic}" aria-hidden="true"></span><span class="op-sn" data-i18n-skip></span><span class="op-sw">${word}</span><span class="op-sd mono">${d}</span></li>`;
    });
    if (seg && !v.final) {
      const last = v.steps.reduce((a, x) => Math.max(a, x.n), 0);
      if (v.total > last) rows.push(`<li class="op-step st-wait op-more"><span class="ms" data-icon="hourglass_empty" aria-hidden="true"></span><span class="op-sn">${v.total - last === 1 ? '1 more step' : (v.total - last) + ' more steps'}</span><span class="op-sw">Waiting</span><span class="op-sd"></span></li>`);
    }
    v.list.innerHTML = rows.join('');
    v.list.querySelectorAll('.op-step:not(.op-more) .op-sn').forEach((el, i) => { el.textContent = (v.total ? v.steps[i].n + '. ' : '') + v.steps[i].name; });
    if (v.list.scrollHeight > v.list.clientHeight) v.list.scrollTop = v.list.scrollHeight;
  }

  function settle(v, how) {
    v.final = how;
    const now = new Date(), at = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    for (const x of v.steps) if (x.state === 'run') { x.state = how === 'done' ? 'ok' : how === 'cancelled' ? 'stop' : 'bad'; x.end = at; }
    if (how === 'done' && v.total) {
      // A clean exit with an announced total means every announced step ran.
      for (const x of v.steps) if (x.state !== 'skip') x.state = 'ok';
    }
    v.card.dataset.final = how;
    v.follow.hidden = true;
    if (v.steps.length) draw(v); else { v.ind.hidden = false; }
  }

  // Collapse: hides the cards and keeps the header, remembered between runs.
  function header(panel, body, btn) {
    const key = 'mvl.ops.collapsed';
    let collapsed = false;
    try { collapsed = localStorage.getItem(key) === '1'; } catch { /* storage is optional */ }
    function apply() {
      body.hidden = collapsed;
      panel.toggleAttribute('data-collapsed', collapsed);
      btn.setAttribute('aria-expanded', String(!collapsed));
      const label = collapsed ? 'Expand the running operations panel' : 'Collapse the running operations panel';
      btn.setAttribute('aria-label', label); btn.title = label;
      btn.innerHTML = icon(collapsed ? 'expand_more' : 'expand_less');
    }
    btn.addEventListener('click', () => { collapsed = !collapsed; try { localStorage.setItem(key, collapsed ? '1' : '0'); } catch { /* optional */ } apply(); });
    apply();
    return { expand() { if (collapsed) { collapsed = false; apply(); } } };
  }

  const api = { mount, line, settle, header, kindOf, whereOf };
  window.MVLOps = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
