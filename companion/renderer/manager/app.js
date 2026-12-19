'use strict';
// lab machine manager renderer. Every action is a real call into the CLI through the main process;
// nothing here pretends to succeed. Long operations stream into the activity panel and can be cancelled.
(function () {
  const { esc, ring, makeSearch, toast } = window.MVL;
  const $ = (s, r = document) => r.querySelector(s);
  const api = window.mvl;

  const state = {
    settings: null, machines: null, metas: {}, receipts: [], media: null, hv: null, vbox: null,
    tab: 'machines', machineTabs: [], jobs: new Map(), filter: 'all', loadError: '', busy: new Set(), recovered: []
  };
  const SECTIONS = [['machines', 'Machines'], ['runner', 'Runners'], ['receipts', 'Receipts'], ['media', 'Media'], ['build', 'Build'], ['docs', 'Docs'], ['now', '🐤'], ['settings', 'Settings']];
  // Material Symbols names (shared/icons.css), as on the IconSet design board.
  const ICONS = { machines: 'computer', runner: 'directions_run', receipts: 'receipt_long', media: 'album', build: 'construction', docs: 'menu_book', settings: 'settings', machine: 'computer', now: '' };
  // Tab tooltips where the label alone is not words (the 🐤 page's label is only the emoji).
  const TAB_TITLE = { now: '🐤 What the app is doing right now' };
  const PAL_ICON = 'keyboard_command_key';
  // System badges: shapes, never vendor logos.
  const OS_ICON = { windows: 'grid_view', linux: 'terminal', duty: 'bolt', dc: 'dns', ubuntu: 'terminal', desktop: 'desktop_mac', debian: 'deployed_code' };
  // One badge per system the Create machine form offers, so a Debian runner never looks like an Ubuntu desktop.
  const osVariant = (m, role) => {
    if (!m) return '';
    if (m.OS === 'windows' || !m.OS) return role === 'parent' || (m.Roles || []).length ? 'dc' : '';
    return m.OS === 'ubuntu-desktop' ? 'desktop' : m.OS === 'debian' ? 'debian' : 'ubuntu';
  };
  const OS_LABEL = { windows: 'Windows 11', ubuntu: 'Ubuntu 24.04', 'ubuntu-desktop': 'Ubuntu Desktop 24.04', debian: 'Debian 13' };
  const HV_LABEL = { hyperv: 'Hyper-V', 'hyper-v': 'Hyper-V', vmware: 'VMware', virtualbox: 'VirtualBox' };
  const hvLabel = (h) => HV_LABEL[String(h || '').toLowerCase()] || h;
  const COPY_ICON = 'content_copy';
  const MORE_ICON = 'more_vert';
  const CHEV_ICON = 'expand_more';
  const RDP_ICON = 'desktop_windows';
  const EXPORT_ICON = 'download';
  const icon = (name, opts) => window.MVLIcon.html(name, opts);
  const OWNERS = { you: 'Made by you', agent: 'Made by an agent' };
  const WHO_NOTE = {
    you: 'Setup and the sign-in assist open at your first sign-in. You type your own password; nothing is stored by the tooling.',
    agent: 'No Setup and no sign-in at first logon. Tools and sharing are off unless you switch them on.'
  };
  const SIZES = [{ id: 's', label: '8 GB · 4', mem: 8192, cpus: 4 }, { id: 'm', label: '12 GB · 8', mem: 12288, cpus: 8 }, { id: 'l', label: '16 GB · 12', mem: 16384, cpus: 12 }];
  const NETS = [['nat', 'NAT'], ['bridged', 'Bridged'], ['hostonly', 'Host-only']];
  const NET_HELP = {
    nat: 'Private address behind your PC. Reaches the internet; only this PC reaches it.',
    bridged: 'Its own address on your LAN, like another PC on the network.',
    hostonly: 'Only this PC and other lab machines. No internet, so builds cannot fetch dependencies.'
  };
  const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9._-]{1,100}$/;

  let gh = null; // the self-hosted runner assist, created below once the helpers exist
  let p1 = null; // exports, bulk actions and settings history (shared/tools/manager-p1-*.js), created below
  let queue = null; // queue it instead of making you wait (shared/queue.js), created below
  let nowReady = false; // the 🐤 page (now.js), set up below
  const panels = $('#panels');
  const mk = (id, cls) => { const d = document.createElement('section'); d.id = 'panel-' + id; d.className = 'page'; d.setAttribute('role', 'tabpanel'); d.hidden = true; if (cls) d.classList.add(cls); panels.append(d); return d; };
  const P = {};
  for (const [id] of SECTIONS) P[id] = mk(id);
  // Every section starts with the same page header: eyebrow, big heading, optional search, and the primary button.
  const heads = {};
  function pageHead(id, eyebrow, title, searchEl, onExport) {
    const h = document.createElement('div'); h.className = 'phead';
    h.innerHTML = `<div class="ttl"><span class="eyebrow"></span><h1></h1></div>${searchEl ? '<div class="srch"></div>' : ''}<button type="button" class="palbtn" data-palette aria-keyshortcuts="Control+Shift+F" title="Command palette (Ctrl+Shift+F)">${icon(PAL_ICON)}<span class="lbl">Commands</span><kbd>Ctrl+Shift+F</kbd></button>${onExport ? `<button type="button" class="btn p1-exbtn" data-export title="Export this page in JSON, CSV, YAML, Markdown and more">${icon(EXPORT_ICON)}Export</button>` : ''}<button type="button" class="btn primary mvl-shine" data-create>Create machine</button>`;
    if (onExport) $('[data-export]', h).addEventListener('click', () => onExport());
    $('.eyebrow', h).textContent = eyebrow; $('h1', h).textContent = title;
    if (searchEl) $('.srch', h).append(searchEl);
    $('[data-create]', h).addEventListener('click', () => openCreate());
    $('[data-palette]', h).addEventListener('click', () => { if (window.MVLPalette) window.MVLPalette.open(); });
    P[id].prepend(h); heads[id] = $('h1', h);
    return h;
  }
  const setHead = (id, t) => { if (heads[id]) heads[id].textContent = t; };

  // ---------- helpers ----------
  const key = (n) => String(n).toLowerCase();
  const emptyText = (text) => (window.MVLFunny ? window.MVLFunny.html('empty', text) : esc(text));
  const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const fmtGB = (mb) => (mb ? Math.round(mb / 1024) + ' GB' : '');
  const when = (s) => { if (!s) return ''; const d = new Date(s); return isNaN(d) ? String(s) : d.toLocaleString([], { hour12: false, year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }); };
  const bytes = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n >= 1048576 ? (n / 1048576).toFixed(0) + ' MB' : (n || 0) + ' B');
  function receiptsFor(name) { return state.receipts.filter((r) => r.machine && key(r.machine.name) === key(name)); }
  function plan(m) {
    const meta = state.metas[key(m.Name)] || {};
    const power = m.Power, status = m.Status;
    const duty = Number(m.Runners) > 0;
    let pill = ['Idle', 'lime'], rg = ['var(--ok)', 1, 'OFF'];
    if (status && status !== 'ready') { pill = [String(status).replace(/^./, (c) => c.toUpperCase()), /fail|error/i.test(status) ? 'red' : 'cyan']; rg = [/fail|error/i.test(status) ? 'var(--bad)' : 'var(--busy)', /fail|error/i.test(status) ? 0.4 : 0.5, /fail|error/i.test(status) ? 'ERR' : '...']; }
    else if (power === 'running') { pill = ['Running', 'cyan']; rg = ['var(--busy)', 1, 'RUN']; }
    else if (power === 'suspended') { pill = ['Suspended', 'amber']; rg = ['var(--warn)', 0.6, 'ZZZ']; }
    else if (power === 'unavailable' || power === 'unknown') { pill = ['Unavailable', 'amber']; rg = ['var(--warn)', 0.3, '?']; }
    if (duty) pill = ['Runner on duty', 'amber'];
    return { meta, pill, ring: rg, duty };
  }
  const ownerOf = (m) => (m && m.Owner === 'you' ? 'you' : 'agent'); // a machine from before owners existed was made by an agent
  const shareOf = (m) => (m && m.SharedFolder && typeof m.SharedFolder === 'object' && m.SharedFolder.hostPath ? m.SharedFolder : null);
  const chipsFor = (m) => (m.Role === 'domain-controller' ? `<span class="chip" title="Sign in as ${esc(m.SignIn || '')}"><i class="on"></i>Domain controller · ${esc(m.Domain || '')}</span>` : '') + `<span class="chip"><i class="${ownerOf(m) === 'you' ? 'on' : ''}"></i>${esc(OWNERS[ownerOf(m)])}</span><span class="chip"><i class="${shareOf(m) ? 'on' : ''}"></i>${shareOf(m) ? 'Shared folder' : 'no shared folder'}</span>`;
  function lastLine(m) {
    const r = receiptsFor(m.Name).find((x) => x.kind !== 'install');
    if (!r) return ['No fresh build yet', ''];
    return [`${(r.entrypoints[0] && r.entrypoints.length === 1 ? r.entrypoints[0].name : 'build') || 'build'} ${r.verdict}${r.hostMinutes != null ? ' · ' + r.hostMinutes + ' min' : ''}`, r.verdict === 'passed' ? 'v-lime' : 'v-red'];
  }

  async function cli(op, params, id, label) { return api.run(op, params || {}, id, label); }

  // ---------- activity panel ----------
  const actBox = $('#activity');
  // The running operations panel docks to the top or bottom of the content, or floats; it resizes from
  // its edges (arrow keys on a focused edge too), drags by its header when floating, and remembers both.
  const actPanel = $('#actPanel');
  const actDock = window.MVLPanels.dockable(actPanel, {
    id: 'manager-activity', label: 'running operations panel', header: $('.act-head', actPanel),
    defaults: { mode: 'top', size: 320, w: 560, h: 380 }, min: { w: 320, h: 160, size: 140 },
    bottomInset: () => (narrowView() ? 80 : 0),
    place: (mode) => { const stage = $('.stage'); if (mode === 'bottom') stage.append(actPanel); else if (actPanel.nextElementSibling !== panels) stage.insertBefore(actPanel, panels); }
  });
  function narrowView() { return window.matchMedia('(max-width: 720px)').matches; }
  $('.act-head', actPanel).addEventListener('click', (e) => { const b = e.target.closest('[data-pn-dock]'); if (b) actDock.dock(b.dataset.pnDock); });
  $('#actReset').addEventListener('click', () => { actDock.reset(); toast('The running operations panel is back at the top at its default size'); });
  const actSync = () => {
    const n = actBox.children.length, live = state.jobs.size;
    actPanel.hidden = n === 0;
    actPanel.toggleAttribute('data-running', live > 0);
    $('#actCount').textContent = n ? (live ? live + ' running' : 'none running') + (n - live > 0 ? ', ' + (n - live) + ' finished' : '') : '';
  };
  new MutationObserver(actSync).observe(actBox, { childList: true });
  const opsHead = window.MVLOps.header(actPanel, actBox, $('#actCollapse'));
  let jobSeq = 0;
  if (window.MVLI18nZhHK) Object.assign(window.MVLI18nZhHK.phrases, {
    'Resume this provisioning job': '繼續呢個佈建工作',
    'Recovery unavailable': '暫時無法復原',
    'This job has no matching recovery enrollment.': '呢個工作冇相符嘅復原登記。',
    'Start the owned guest before retrying.': '請先啟動呢部已登記嘅虛擬機，再試一次。'
  });
  async function addServerRecovery(activity, name) {
    const { card, serverJob } = activity;
    if (!serverJob || !(state.machines || []).some((m) => m.Name === name && m.JobId === serverJob)) return;
    const params = { name, job: serverJob };
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const check = await cli('dc-recovery-status', params);
    if (!check.ok || !check.data?.canResume) {
      status.textContent = check.data?.reason || check.error || 'Recovery unavailable';
      card.append(status);
      return;
    }
    const resume = document.createElement('button');
    resume.type = 'button'; resume.className = 'btn sm'; resume.textContent = 'Resume this provisioning job';
    card.append(resume);
    resume.addEventListener('click', async () => {
      resume.replaceWith(status);
      const id = 'recovery-' + (++jobSeq);
      const dismiss = $('[data-close]', card), badge = $('[data-st]', card), bar = $('.bar', card);
      dismiss.hidden = true; state.jobs.set(id, activity); actSync();
      badge.textContent = 'Running'; badge.className = 'chipst cyan'; bar.className = 'bar run';
      if (activity.view) { activity.view.final = null; activity.view.follow.hidden = false; }
      let ready = false;
      try {
        const result = await cli('dc-resume', params, id, 'Resume this provisioning job');
        ready = result.ok && result.data?.jobId === serverJob && result.data.status === 'ready';
        status.textContent = ready ? 'Done' : (result.error || 'Recovery unavailable');
      } catch (error) { status.textContent = error.message; }
      finally {
        badge.textContent = ready ? 'Done' : 'Failed'; badge.className = ready ? 'chipst lime' : 'chipst red';
        bar.className = ready ? 'bar done' : 'bar fail';
        if (activity.view) window.MVLOps.settle(activity.view, ready ? 'done' : 'failed');
        dismiss.hidden = false; state.jobs.delete(id); actSync(); await refreshMachines();
      }
    }, { once: true });
  }
  function startJob(title, op, params, opts) {
    opts = opts || {};
    const id = 'j' + (++jobSeq) + '-' + Date.now().toString(36);
    const card = document.createElement('section');
    card.className = 'activity'; card.id = 'job-' + id;
    const view = window.MVLOps.mount(card, { title, op, params });
    actBox.append(card); opsHead.expand();
    const log = $('.log', card), st = $('[data-st]', card), bar = $('.bar', card), tm = $('[data-tm]', card);
    const t0 = Date.now();
    const timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); tm.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);
    const activity = { log, card, view, count: 0, op, title, params, opts, serverJob: null, hold: opts.hold || null };
    state.jobs.set(id, activity);
    $('[data-cancel]', card).addEventListener('click', () => { api.cancel(id); st.textContent = 'Cancelling'; st.className = 'chipst amber'; });
    $('[data-close]', card).addEventListener('click', () => card.remove());
    const holdKey = opts.hold || null;
    if (holdKey) state.busy.add(holdKey);
    renderAll(true); renderNow();
    return cli(op, params, id, title).then(async (r) => {
      clearInterval(timer);
      state.jobs.delete(id); actSync();
      if (holdKey) state.busy.delete(holdKey);
      $('[data-cancel]', card).hidden = true; $('[data-close]', card).hidden = false;
      const note = document.createElement('div');
      if (r.ok) { st.textContent = 'Done'; st.className = 'chipst lime'; bar.className = 'bar done'; note.textContent = '[gui] ' + (opts.okText || 'The CLI finished with exit code 0.'); }
      else if (r.cancelled) { st.textContent = 'Cancelled, incomplete'; st.className = 'chipst amber'; bar.className = 'bar fail'; note.className = 'err'; note.textContent = '[gui] ' + r.error; }
      else { st.textContent = 'Failed'; st.className = 'chipst red'; bar.className = 'bar fail'; note.className = 'err'; note.textContent = '[gui] ' + r.error; }
      log.append(note); log.scrollTop = log.scrollHeight;
      window.MVLOps.settle(view, r.ok ? 'done' : r.cancelled ? 'cancelled' : 'failed');
      card.classList.add(r.ok ? 'gl-ok' : 'gl-fail'); // a success burst or a failure shake; still with motion off
      if (r.ok && opts.autoDismiss) setTimeout(() => card.remove(), 6000);
      // Installs (create, reset+create, installer tests, hypervisor install) get the full-screen takeover;
      // everything else lands in the notification centre. Real values only.
      const installLike = ['new', 'dc', 'member', 'client', 'role', 'up', 'install', 'hv-install', 'golden-build', 'golden-follow', 'golden-download'].includes(op) || (op === 'hv' && params && params.install);
      const facts = { title, what: title, where: params && params.name ? 'Lab machine ' + params.name : 'This PC', command: r.command, code: r.code, ms: Date.now() - t0, lines: r.tail || [...log.querySelectorAll('div')].slice(-12).map((d) => d.textContent) };
      if (window.MVLNotify && !r.cancelled) {
        if (installLike && r.ok) window.MVLNotify.success(facts);
        else if (installLike) window.MVLNotify.failure(Object.assign(facts, { onRetry: op === 'dc' ? undefined : () => startJob(title, op, params, opts), onOpenLog: () => { card.scrollIntoView({ block: 'center' }); log.focus(); } }));
        else window.MVLNotify.push({ kind: r.ok ? 'success' : 'error', title: title + (r.ok ? ' finished' : ' failed'), body: r.ok ? (r.command || '') : r.error });
      }
      // Lifecycle moments play once, only after a real success (lifecycle.js); a failure keeps its shake.
      const lifecycle = r.ok && window.MVLLifecycle ? window.MVLLifecycle : null;
      if (lifecycle) await lifecycle.beforeRefresh(op, params);
      await refreshMachines();
      if (lifecycle) lifecycle.afterRefresh(op, params);
      if (!r.ok && !r.cancelled) addProblem(activity, r, card);
      if (holdKey && queue) await Promise.resolve(queue.release(holdKey, !!r.ok)).catch((e) => toast('A queued action could not start: ' + (e && e.message || e), 'error'));
      renderNow();
      if (op === 'dc' && !r.ok && !r.cancelled) await addServerRecovery(activity, params.name);
      // Wait for the follow-up refresh, so whoever awaits the job redraws from fresh state.
      if (opts.after) { try { await opts.after(r); } catch { /* a failed refresh never changes the job's result */ } }
      return r;
    });
  }
  api.onLine((p) => {
    const j = state.jobs.get(p.id); if (!j) return;
    if (j.op === 'dc' && !j.serverJob && p.stream === 'out') {
      const matched = /^\d{2}:\d{2}:\d{2} \[\.\.\] Server provisioning job ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(p.text);
      if (matched) j.serverJob = matched[1];
    }
    const div = window.MVLOps.line(j.view, p);
    const stick = j.log.scrollTop + j.log.clientHeight >= j.log.scrollHeight - 30;
    j.log.append(div); if (++j.count > 3000) { j.log.firstChild.remove(); j.count--; }
    if (stick) j.log.scrollTop = j.log.scrollHeight;
  });

  // Destructive actions use the two-key super confirmation when it is loaded, else the plain sheet.
  function superConfirm(o) { return window.MVLSuperConfirm ? window.MVLSuperConfirm.ask(Object.assign({ anchor: document.activeElement }, o)) : confirmSheet({ title: o.action + '?', body: o.affected, label: o.action, danger: true }); }

  // ---------- sheets ----------
  function openSheet(html, onMount, onClose) {
    const scrim = document.createElement('div'); scrim.className = 'scrim';
    scrim.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
    const prev = document.activeElement;
    let closed = false;
    let size = null;
    const close = () => { if (closed) return; closed = true; if (size) size.dispose(); scrim.remove(); if (prev && prev.focus) prev.focus(); if (onClose) onClose(); };
    scrim.addEventListener('mousedown', (e) => { if (e.target === scrim) close(); });
    scrim.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') close();
      if (e.key === 'Tab') { const f = [...scrim.querySelectorAll('button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null); if (!f.length) return; const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } }
    });
    document.body.append(scrim);
    // sheets resize from their right edge (drag, or arrow keys on the focused edge); double-click resets
    size = window.MVLPanels.sizable(scrim.firstElementChild, { id: 'manager-sheet', edge: 'e', centered: true, min: 360, label: 'Resize the sheet' });
    const first = scrim.querySelector('input,button'); if (first) first.focus();
    onMount(scrim.firstElementChild, close);
    return close;
  }
  function confirmSheet({ title, body, label, danger, typeName, detail }) {
    return new Promise((resolve) => {
      openSheet(`<h2>${esc(title)}</h2><p class="muted" style="margin:0">${esc(body)}</p>${detail ? `<code data-vocab-skip>${esc(detail)}</code>` : ''}${typeName ? `<label class="field">Type <b class="mono">${esc(typeName)}</b> to confirm<input data-t class="mono" autocomplete="off" spellcheck="false"></label>` : ''}<div class="row" style="justify-content:flex-end"><button type="button" class="btn" data-no>Keep it</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-yes ${typeName ? 'disabled' : ''}>${esc(label)}</button></div>`, (el, cl) => {
        const yes = $('[data-yes]', el);
        const t = $('[data-t]', el);
        if (t) t.addEventListener('input', () => { yes.disabled = t.value !== typeName; });
        yes.addEventListener('click', () => { resolve(true); cl(); });
        $('[data-no]', el).addEventListener('click', () => cl());
      }, () => resolve(false));
    });
  }

  // ---------- tabs ----------
  // Every page starts open in page order. A page the user closed stays closed (across restarts and
  // updates) until the New tab catalog or "Open every tab" reopens it; a page added by an update
  // opens once. Machine tabs are one per machine and are remembered too.
  let workspace;
  const tabsEl = $('#tabs');
  let tabStore = window.MVLTabs.store('manager', SECTIONS.map(([id]) => id));
  state.machineTabs = tabStore.extra();
  const savedActive = tabStore.active();
  state.tab = savedActive && (savedActive.startsWith('m:') ? state.machineTabs.some((n) => 'm:' + n === savedActive) : tabStore.isOpen(savedActive)) ? savedActive : (tabStore.openPages()[0] || '');
  const noTabs = mk('none');
  noTabs.innerHTML = '<div class="empty tabs-empty"><h2>Every tab is closed</h2><p>' + emptyText('Open a page from the New tab catalog, or open every tab again in page order.') + '</p><div class="row"><button type="button" class="btn primary" data-none-all>Open every tab</button><button type="button" class="btn" data-none-new>New tab</button></div></div>';
  noTabs.addEventListener('click', (e) => { if (e.target.closest('[data-none-all]')) openEveryTab(); if (e.target.closest('[data-none-new]')) openCatalog(); });
  const label = (id) => (SECTIONS.find((x) => x[0] === id) || [id, id])[1];
  function tabItems() {
    return [...tabStore.openPages().map((id) => ({ id, label: label(id), ic: ICONS[id] })), ...state.machineTabs.map((n) => ({ id: 'm:' + n, label: n.toUpperCase(), ic: ICONS.machine }))];
  }
  const narrow = window.matchMedia('(max-width: 720px)');
  function renderTabs() {
    const items = tabItems();
    if (!items.some((t) => t.id === state.tab)) state.tab = items.length ? items[0].id : '';
    tabsEl.setAttribute('aria-orientation', narrow.matches ? 'horizontal' : 'vertical');
    tabsEl.innerHTML = items.map((t) => `<button type="button" class="tab" role="tab" id="tab-${esc(t.id)}" data-tab="${esc(t.id)}" aria-controls="panel-${esc(t.id.startsWith('m:') ? 'm-' + key(t.id.slice(2)) : t.id)}" title="${esc(TAB_TITLE[t.id] || t.label)}" aria-selected="${state.tab === t.id}" ${state.tab === t.id ? 'aria-current="page"' : ''} tabindex="${state.tab === t.id ? 0 : -1}"${t.id === 'now' ? ' data-emoji-tab' : ''}>${t.ic ? icon(t.ic) : ''}<span class="lbl">${esc(t.label)}</span><span class="x" data-close-tab="${esc(t.id)}" role="button" aria-label="Close the ${esc(t.label)} tab" title="Close tab (Delete)" tabindex="-1">${window.MVLIcon.html('close')}</span></button>`).join('');
    if (workspace) {
      noTabs.hidden = !!workspace.api.panels.length;
    } else {
      for (const p of Object.values(P)) p.hidden = true;
      const active = !state.tab ? noTabs : state.tab.startsWith('m:') ? machinePanel(state.tab.slice(2)) : P[state.tab];
      if (active) { active.hidden = false; active.setAttribute('aria-labelledby', 'tab-' + state.tab); }
      for (const el of panels.querySelectorAll('[role=tabpanel]')) if (el !== active) el.hidden = true;
      noTabs.hidden = active !== noTabs;
    }
    tabStore.setActive(state.tab);
    if (p1) p1.syncTabs();
  }
  narrow.addEventListener('change', renderTabs);
  tabsEl.addEventListener('click', (e) => {
    const x = e.target.closest('[data-close-tab]');
    if (x) { e.stopPropagation(); closeTab(x.dataset.closeTab); return; }
    const t = e.target.closest('[data-tab]');
    if (t) selectTab(t.dataset.tab);
  });
  tabsEl.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-tab]'); if (!t) return;
    if (e.key === 'Delete') { e.preventDefault(); closeTab(t.dataset.tab, true); return; }
    const tabs = [...tabsEl.querySelectorAll('[data-tab]')]; const i = tabs.indexOf(t);
    // A vertical strip moves with Up and Down (Left and Right also work); the phone-width bottom bar is horizontal.
    const step = (narrow.matches ? { ArrowRight: 1, ArrowLeft: -1 } : { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 })[e.key];
    let n = null;
    if (step) n = tabs[(i + step + tabs.length) % tabs.length];
    else if (e.key === 'Home') n = tabs[0]; else if (e.key === 'End') n = tabs[tabs.length - 1];
    if (!n) return;
    e.preventDefault(); selectTab(n.dataset.tab); const f = $('#tab-' + CSS.escape(n.dataset.tab)); if (f) f.focus();
  });
  function selectTab(id) {
    if (!id) return;
    if (!id.startsWith('m:') && !tabStore.isOpen(id)) tabStore.open(id); // an explicit visit reopens a closed page
    state.tab = id; if (workspace && workspace.api.activePanel?.id !== id) workspace.open(id); renderTabs();
    const t = $('#tab-' + CSS.escape(id)); if (t && t.scrollIntoView) t.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    if (id === 'receipts') refreshReceipts(); if (id === 'media') refreshMedia();
    if (id === 'runner' && gh) gh.show();
    if (id === 'now') renderNow(true);
  }
  function closeTab(id, keepFocus) {
    if (workspace?.dock.locks.isLocked(id)) return;
    workspace?.api.getPanel(id)?.api.close();
    const items = tabItems(); const i = items.findIndex((t) => t.id === id);
    if (state.tab === id) { const n = items[i + 1] || items[i - 1]; state.tab = n ? n.id : ''; }
    if (id.startsWith('m:')) { closeMachineTab(id.slice(2)); } else { tabStore.close(id); renderTabs(); }
    if (state.tab === 'receipts') refreshReceipts(); if (state.tab === 'media') refreshMedia(); if (state.tab === 'runner' && gh) gh.show();
    const f = state.tab ? $('#tab-' + CSS.escape(state.tab)) : $('#tabNew');
    if (keepFocus && f) f.focus();
  }
  function openEveryTab() {
    tabStore.openAll();
    if (workspace) for (const [id] of SECTIONS) if (!workspace.api.getPanel(id)) workspace.open(id);
    if (!state.tab) state.tab = tabStore.openPages()[0];
    renderTabs(); toast('Every tab is open again, in page order');
  }
  function openCatalog() {
    const extra = window.MVLWorkspace.catalogExtras(P.settings, () => selectTab('settings'));
    window.MVLTabs.catalog({
      title: 'New tab',
      items: () => [
        ...SECTIONS.map(([id, l]) => ({ id, label: TAB_TITLE[id] || l, group: 'Pages', icon: ICONS[id] ? icon(ICONS[id]) : '', closed: !tabStore.isOpen(id), state: tabStore.isOpen(id) ? 'Open' : 'Closed' })),
        ...extra,
        ...(state.machines || []).map((m) => { const open = state.machineTabs.some((n) => key(n) === key(m.Name)); return { id: 'm:' + m.Name, label: m.Name, group: 'Machines', icon: icon(ICONS.machine), state: open ? 'Open' : 'No tab' }; })
      ],
      onPick: (id) => { const route = extra.find(item => item.id === id); if (route) { route.run(); return; } if (id.startsWith('m:')) openMachine(id.slice(2)); else selectTab(id); const t = $('#tab-' + CSS.escape(id)); if (t) t.focus(); },
      onOpenAll: openEveryTab
    });
  }
  $('#tabNew').addEventListener('click', openCatalog);
  $('#railCreate').addEventListener('click', () => openCreate());
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && (e.key === 't' || e.key === 'T') && !document.querySelector('.scrim, .onb')) { e.preventDefault(); openCatalog(); }
  });
  if (window.MVLContext) window.MVLContext.register('#tabs [role="tab"], #tabNew', (el) => {
    const items = [];
    const id = el.dataset && el.dataset.tab;
    if (id) items.push({ label: 'Close tab', shortcut: 'Delete', run: () => closeTab(id, true) });
    items.push({ label: 'New tab...', shortcut: 'Ctrl+T', run: openCatalog });
    if (tabStore.closedPages().length) items.push({ label: 'Open every tab', run: openEveryTab });
    return items;
  });
  if (window.MVLPalette) {
    window.MVLPalette.register({ title: 'New tab', hint: 'Every page and machine, searchable', keywords: ['catalog', 'tab', 'open'], run: () => setTimeout(openCatalog) });
    window.MVLPalette.register({ title: 'Open every tab', hint: 'Reopen closed tabs in page order', keywords: ['tabs', 'reopen'], run: openEveryTab });
  }
  function openMachine(name) {
    if (!state.machineTabs.some((n) => key(n) === key(name))) { state.machineTabs.push(name); tabStore.setExtra(state.machineTabs); }
    const n = state.machineTabs.find((x) => key(x) === key(name));
    workspace?.register(machineDestination(n));
    selectTab('m:' + n);
  }
  function closeMachineTab(name) {
    state.machineTabs = state.machineTabs.filter((n) => key(n) !== key(name));
    tabStore.setExtra(state.machineTabs);
    workspace?.api.getPanel('m:' + name)?.api.close();
    if (!workspace) {
      const el = $('#panel-m-' + CSS.escape(key(name))); if (el) el.remove();
      delete machineUI[key(name)];
    }
    if (state.tab === 'm:' + name) { const items = tabItems(); state.tab = items.length ? items[0].id : ''; }
    renderTabs();
  }

  // ---------- Machines ----------
  const machineSearch = makeSearch({ placeholder: 'Search machines', label: 'Search machines', onChange: () => renderMachines() });
  P.machines.innerHTML = '<div id="gRecov"></div><div class="mtools"><div class="row" id="gFilter"></div><span class="mnote" id="gLast" role="status"></span></div><div id="gError"></div><div class="mcards" id="gCards"></div>';
  const mHead = pageHead('machines', 'Lab machines on this PC', 'Machines', machineSearch.el, () => p1 && p1.exportMachines());
  // The summary sentence sits under the big title; the hero numbers below it are live counts.
  $('.ttl', mHead).insertAdjacentHTML('beforeend', '<p class="sub" id="gSum" role="status">Loading machines</p>');
  mHead.insertAdjacentHTML('beforeend', '<div class="hero-nums" id="gHero" role="group" aria-label="Machines at a glance"></div>');
  const heroPrev = {};
  const seenCards = new Set(); // cards already shown once enter without replaying their entrance
  function renderHero(ms) {
    const box = $('#gHero', P.machines);
    if (ms === null) { box.innerHTML = ''; return; }
    const run = ms.filter((m) => m.Power === 'running').length;
    const duty = ms.filter((m) => Number(m.Runners) > 0).length;
    const tiles = [['run', 'pc', run, 'running now'], ['idle', '', ms.length - run, 'idle'], ['duty', 'tc', duty, duty === 1 ? 'hosting a runner' : 'hosting runners'], ['all', '', ms.length, ms.length === 1 ? 'machine in total' : 'machines in total']];
    if (!box.children.length) box.innerHTML = '<div class="hmeter" role="img"><i class="run"></i><i class="idle"></i><i class="duty"></i></div>' + tiles.map(([id, c]) => `<div class="hnum ${c}" data-h="${id}"><span class="n tnum"></span><span class="l"></span></div>`).join('');
    // One segmented meter carries the same counts as the numbers beside it; the numbers stay the accessible source.
    const meter = $('.hmeter', box), total = Math.max(ms.length, 1);
    meter.setAttribute('aria-label', `${run} running, ${ms.length - run} idle, ${duty} hosting runners`);
    $('.run', meter).style.flexGrow = String(run / total); $('.idle', meter).style.flexGrow = String((ms.length - run) / total); $('.duty', meter).style.flexGrow = String(duty / total);
    meter.hidden = !ms.length;
    for (const [id, , v, l] of tiles) {
      const t = $(`[data-h="${id}"]`, box), n = $('.n', t);
      n.textContent = String(v); $('.l', t).textContent = l;
      if (heroPrev[id] !== undefined && heroPrev[id] !== v && window.MVLExpressive) window.MVLExpressive.pulse(n);
      heroPrev[id] = v;
    }
  }
  $('#gFilter', P.machines).innerHTML = '<div class="fchips" role="group" aria-label="Filter machines">' + [['all', 'All'], ['running', 'Running'], ['runner', 'Runners']].map(([id, l]) => `<button type="button" class="fchip" data-f="${id}" aria-pressed="${id === 'all'}">${l}<span class="n" data-fn="${id}" aria-hidden="true"></span></button>`).join('') + '</div>';
  // Each filter chip shows how many machines it would show; the count is read from the same list.
  function filterCounts(ms) {
    const n = { all: ms ? ms.length : '', running: ms ? ms.filter((m) => m.Power === 'running').length : '', runner: ms ? ms.filter((m) => Number(m.Runners) > 0).length : '' };
    for (const el of P.machines.querySelectorAll('[data-fn]')) { el.textContent = String(n[el.dataset.fn]); el.hidden = ms === null; }
  }
  $('#gFilter', P.machines).addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (!b) return; state.filter = b.dataset.f; for (const x of $('#gFilter', P.machines).querySelectorAll('[data-f]')) x.setAttribute('aria-pressed', String(x === b)); renderMachines(); });
  // The filter chips are always visible; the one statistic not shown in the header (the last fresh
  // build) sits at the end of the same row. The header counts carry the rest.
  // A header search that can be hidden: an icon button at the end of the field hides it, and a round
  // search button in the page header brings it back (UglyFixes board, spot 2). Pressing / shows and
  // focuses it. Hidden, a chip beside that button says whether a search is still narrowing the list.
  const hideables = {};
  function hideableSearch(id, page, search) {
    const h = window.MVLPanels.hideableSearch({ id, search });
    hideables[page] = h;
    return h;
  }

  function machineText(m) { const p = plan(m); return [m.Name, m.Project, m.Hypervisor, m.Status, m.Power, m.Network, m.IP, m.User, p.pill[0], p.meta.hypervisorVersion].join(' '); }
  // Machine summary in the navigation rail: one cell per machine, running, idle, or on runner duty.
  function updateGauge() {
    const g = $('#gauge'), ms = state.machines;
    if (ms === null) { g.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>'; g.setAttribute('aria-label', 'Machines: loading'); const gl = $('#gaugeLbl'); if (gl) gl.textContent = 'Loading'; return; }
    const kind = (m) => (Number(m.Runners) > 0 ? 'duty' : m.Power === 'running' ? 'run' : 'idle');
    const order = { run: 0, idle: 1, duty: 2 };
    const ks = ms.map(kind).sort((a, b) => order[a] - order[b]).slice(0, 12);
    const cells = ks.concat(Array(Math.max(0, 6 - ks.length)).fill(''));
    g.innerHTML = cells.map((c) => `<i class="${c}"></i>`).join('');
    const n = (k) => ms.filter((m) => kind(m) === k).length;
    g.setAttribute('aria-label', ms.length ? `Machines: ${n('run')} running, ${n('idle')} idle, ${n('duty')} hosting a runner` : 'Machines: none yet');
    // The dots get words under them: how many machines are on, so the gauge never needs guessing.
    const gl = $('#gaugeLbl'); if (gl) gl.textContent = ms.length ? `${n('run')} of ${ms.length} on` : 'No machines';
  }
  function renderRecovered() {
    const box = $('#gRecov', P.machines), list = state.recovered;
    if (!list.length) { box.innerHTML = ''; return; }
    const now = Date.now();
    const mins = (iso) => { const t = Date.parse(iso); return isNaN(t) ? '' : Math.max(0, Math.round((now - t) / 60000)) + ' min in'; };
    box.innerHTML = `<div class="recov" role="status"><div class="rhead">${icon('history')}<strong>Recovered after the manager closed unexpectedly</strong></div><ul>${list.map((r) => {
      const msg = r.alive ? `still running (pid ${r.pid}${mins(r.startedUtc) ? ', ' + mins(r.startedUtc) : ''}); its receipt appears in Receipts when it finishes. The manager cannot reattach to its live output.`
        : r.wasAlive ? 'has ended since the manager reopened. If it finished, its receipt is in Receipts.'
        : 'stopped while the manager was closed: recorded as incomplete.';
      return `<li><span class="what"><b>${esc(r.label)}</b>${r.name ? ' on ' + esc(r.name.toUpperCase()) : ''}: ${esc(msg)}</span><button type="button" class="btn sm" data-recov-receipts>Open Receipts</button><button type="button" class="btn sm" data-recov-dismiss="${r.pid}">Dismiss</button></li>`;
    }).join('')}</ul></div>`;
  }
  $('#gRecov', P.machines).addEventListener('click', async (e) => {
    const d = e.target.closest('[data-recov-dismiss]');
    if (d) { const pid = Number(d.dataset.recovDismiss); await api.dismissRecovered(pid); state.recovered = state.recovered.filter((r) => r.pid !== pid); renderRecovered(); return; }
    if (e.target.closest('[data-recov-receipts]')) selectTab('receipts');
  });
  async function loadRecovered(first) {
    let found = []; try { found = await api.recovered(); } catch { return; }
    const prev = new Map(state.recovered.map((r) => [r.pid, r]));
    const next = found.map((r) => { const o = prev.get(r.pid); return { ...r, wasAlive: first ? r.alive : !!(o && (o.alive || o.wasAlive)) }; });
    // a dismissed entry is gone from disk, so only entries still on disk remain; ones that ended keep their marker until dismissed
    if (JSON.stringify(next) !== JSON.stringify(state.recovered)) { state.recovered = next; renderRecovered(); }
  }
  // The machines the current filter chip and search show; the cards, bulk selection and exports share it.
  function visibleMachines() {
    let list = (state.machines || []).filter((m) => state.filter === 'all' || (state.filter === 'running' && m.Power === 'running') || (state.filter === 'runner' && Number(m.Runners) > 0));
    if (machineSearch.invalid()) return [];
    if (machineSearch.active()) list = list.filter((m) => machineSearch.test(machineText(m)));
    return list;
  }
  function renderMachines() { renderMachineCards(); if (p1) p1.afterRender(); }
  function renderMachineCards() {
    const ms = state.machines;
    updateGauge(); renderRecovered();
    const sum = $('#gSum', P.machines);
    if (ms === null) sum.textContent = 'Loading machines';
    else { const run = ms.filter((m) => m.Power === 'running').length; sum.textContent = !ms.length ? 'No machines yet' : `${ms.length - run} idle${run ? `, ${run} running` : ''}`; }
    renderHero(ms); filterCounts(ms);
    const lastEl = $('#gLast', P.machines), cards = $('#gCards', P.machines), err = $('#gError', P.machines);
    err.innerHTML = state.loadError ? `<div class="errbox" role="alert">${esc(state.loadError)}</div>` : '';
    if (ms === null) { lastEl.textContent = ''; cards.innerHTML = '<div class="empty" data-glyph="load"><h2>Loading machines</h2><p>' + emptyText('Asking the CLI for every lab machine...') + '</p></div>'; return; }
    const last = state.receipts.find((x) => x.kind !== 'install' && x.verdict);
    lastEl.innerHTML = last ? '<span>Last fresh build</span>: <span>' + esc(last.verdict) + '</span>' : '';
    lastEl.className = 'mnote' + (last ? (last.verdict === 'passed' ? ' ok' : ' bad') : '');
    if (machineSearch.invalid()) { cards.innerHTML = '<div class="errbox">That regex pattern is not valid, so nothing was filtered.</div>'; return; }
    const list = visibleMachines();
    if (machineSearch.active()) machineSearch.setStatus(list.length + ' of ' + ms.length + ' machines');
    if (!ms.length) { cards.innerHTML = '<div class="empty" data-glyph="machine"><h2>No machines yet</h2><p>' + emptyText('Create a fresh Windows 11 machine. It installs unattended from official media and takes about 13 minutes.') + '</p><p><button type="button" class="btn primary" data-act="create">+ Create your first machine</button></p></div>'; return; }
    if (!list.length) { cards.innerHTML = '<div class="empty" data-glyph="search"><h2>No machine matches</h2><p>' + emptyText('Try fewer words, or switch search mode.') + '</p></div>'; return; }
    const seen = new Set(seenCards);
    // Domain controllers hold their sub machines as a tree; everything else stays a flat list.
    const cardFor = (m, role) => {
      const p = plan(m), meta = p.meta, busy = state.busy.has(key(m.Name)); const [ll, lc] = lastLine(m);
      const spec = [meta.memoryMB ? fmtGB(meta.memoryMB) : '', meta.cpus ? meta.cpus + ' vCPU' : ''].filter(Boolean).join(', ');
      const hv = [isLinux(m) ? (meta.osLabel || OS_LABEL[m.OS] || m.OS) : '', hvLabel(m.Hypervisor), meta.hypervisorVersion ? String(meta.hypervisorVersion).split(' ')[0] : '', meta.secureBoot ? 'Secure Boot' : ''].filter(Boolean).join(' · ');
      const ready = m.Status === 'ready'; const on = m.Power === 'running';
      const os = p.duty ? 'duty' : isLinux(m) ? 'linux' : 'windows'; const osv = p.duty ? '' : osVariant(m, role);
      const nm = esc(m.Name);
      const ip = on && m.IP ? `<span class="ip mono">${esc(m.IP)}</span><button type="button" class="iconbtn" data-act="copy" data-n="${nm}" aria-label="Copy the IP address of ${nm}" title="Copy the IP address">${icon(COPY_ICON)}</button>` : `<span class="ip off">${on ? 'Waiting for an address' : /^(unavailable|unknown)$/.test(String(m.Power)) ? 'State unknown: the hypervisor did not answer' : 'Off, no address'}</span>`;
      const net = m.Network ? `<span class="tag">${esc(m.Network === 'hostonly' ? 'Host-only' : m.Network === 'nat' ? 'NAT' : m.Network.replace(/^./, (c) => c.toUpperCase()))}</span>` : '';
      const rdp = on && m.IP ? `<span class="split mc-main"><button type="button" class="btn primary sm" data-act="rdp" data-n="${nm}">${icon(isLinux(m) ? 'terminal' : RDP_ICON)}${isLinux(m) ? 'SSH' : 'Remote Desktop'}</button><button type="button" class="btn primary sm" data-act="more" data-n="${nm}" aria-haspopup="menu" aria-label="More actions for ${nm}" title="More actions">${icon(CHEV_ICON)}</button></span>` : '';
      // One action bar: every secondary action is the same text button; the single filled action
      // (Remote Desktop or SSH when running, Start when off) sits at the end.
      const power = busy && ready ? `<button type="button" class="btn sm mc-main mc-queue" data-act="queue-power" data-n="${nm}" title="Runs after ${esc(busyTitle(m.Name))}">${icon('hourglass_empty')}${on ? 'Queue stop' : 'Queue start'}</button>` : `<button type="button" class="${on ? 'btn t' : 'btn primary sm mc-main'}" data-act="power" data-n="${nm}" ${!ready ? 'disabled' : ''}>${icon(on ? 'stop' : 'play_arrow')}${on ? 'Stop' : 'Start'}</button>`;
      const site = role === 'child' && m.Joined && !m.ConfigMgrClient && (state.machines || []).some((d) => key(d.Name) === key(m.Parent) && (d.Roles || []).includes('configmgr'));
      const treeActs = site ? `<button type="button" class="btn t" data-act="client" data-n="${nm}" ${!ready || busy ? 'disabled' : ''}>Install client</button>` : role === 'parent' ? `<button type="button" class="btn t" data-act="member" data-n="${nm}" ${!ready ? 'disabled' : ''}>Add sub machine</button><button type="button" class="btn t" data-act="users" data-n="${nm}" ${!ready ? 'disabled' : ''}>Users</button><button type="button" class="btn t" data-act="roles" data-n="${nm}" ${!ready ? 'disabled' : ''}>Roles</button>` : '';
      const roleChips = role === 'parent' ? (m.Roles || []).map((r) => `<span class="chip"><i class="on"></i>${r === 'configmgr' ? 'Configuration Manager' : r === 'exchange' ? 'Exchange Server' : esc(r)}</span>`).join('') : '';
      const kidChips = role === 'child' ? `<span class="chip"><i class="${m.Joined ? 'on' : ''}"></i>${m.Joined ? 'Joined ' + esc(m.Domain || '') : 'Not joined yet'}</span><span class="chip"><i class="${m.ConfigMgrClient ? 'on' : ''}"></i>${m.ConfigMgrClient ? 'Configuration Manager client' : 'No Configuration Manager client'}</span>` : '';
      // Card states (design/canvases/10-soft-glass, MachineCards): the badge carries the system, the pill says the state in words.
      const failed = /fail|error/i.test(m.Status || '');
      const creating = !failed && !ready && !busy;
      const kind = failed ? 'fail' : busy ? 'busy' : creating ? 'creating' : p.duty ? 'duty' : on ? 'run' : 'off';
      const sub = [isLinux(m) ? (meta.osLabel || OS_LABEL[m.OS] || m.OS) : m.Role === 'domain-controller' ? 'Domain controller' : 'Windows 11', hvLabel(m.Hypervisor), m.Role === 'domain-controller' ? m.Domain : m.Project].filter(Boolean).join(' · ');
      const job = busy ? [...state.jobs.entries()].find(([, j]) => j.hold === key(m.Name)) : null;
      const working = busy ? `<div class="mc-busy" role="status"><span>Working on it. The running operations panel has the live output.</span><div class="bar run"><i></i></div>${job ? `<button type="button" class="btn light sm" data-act="cancel" data-job="${esc(job[0])}" data-n="${nm}">Cancel</button>` : ''}</div>` : creating ? `<div class="mc-busy" role="status"><span>Being created. Its live output is in the window that started it.</span><div class="bar run"><i></i></div></div>` : '';
      const failBox = failed ? `<div class="mc-fail" role="status">${icon('error')}<span>This machine stopped before it was ready. Open it for its details; Scrap removes it.</span></div>` : '';
      return `<article class="mcard is-${kind}${role ? ' mt-' + role : ''}" aria-label="${nm}"${seen.has(key(m.Name)) ? ' data-seen' : ''}><div class="mc-top">${p1 ? p1.cardCheck(m.Name) : ''}<span class="osb ${os} ${osv}" aria-hidden="true">${icon(OS_ICON[osv] || OS_ICON[os])}<i class="osb-dot${busy || creating ? ' busy' : failed ? ' bad' : on ? ' on' : ''}"></i></span><div class="mc-id"><button type="button" class="mname" data-act="open" data-n="${nm}" title="Open ${nm}">${nm}</button><span class="mc-sub"><span class="small" title="${esc(sub)}">${esc(sub)}</span></span></div><span class="pill ${p.pill[1]}">${on || busy ? '<i class="dot" aria-hidden="true"></i>' : ''}${esc(p.pill[0])}</span></div>
<div class="ipbox">${ip}${net}</div>
${working}${queuedBox(m.Name)}${failBox}
<div class="mc-facts"><span class="mc-last ${lc}">${esc(ll)}</span>${spec ? `<span class="spec">${esc(spec)}</span>` : ''}${hv && (meta.hypervisorVersion || meta.secureBoot) ? `<span class="mc-hv">${esc(hv)}</span>` : ''}</div>
<div class="chips" aria-label="Owner and shared folder">${chipsFor(m)}${roleChips}${kidChips}</div>
<div class="mc-acts"><button type="button" class="btn t" data-act="open" data-n="${nm}">${icon('open_in_new')}Open</button>${on ? power : ''}${busy && ready ? `<button type="button" class="btn t" data-act="queue-reset" data-n="${nm}" title="Runs after ${esc(busyTitle(m.Name))}">${icon('hourglass_empty')}Queue reset</button>` : `<button type="button" class="btn t" data-act="reset" data-n="${nm}" ${!ready ? 'disabled' : ''}>${icon('restart_alt')}Reset</button>`}${shareOf(m) ? `<button type="button" class="btn t" data-act="share" data-n="${nm}">Shared folder</button>` : ''}${isLinux(m) ? '' : `<button type="button" class="btn t" data-act="fresh" data-n="${nm}">${icon('rocket_launch')}Fresh build</button>`}${treeActs}<span class="grow"></span><span class="mc-end">${on ? rdp : power}<button type="button" class="iconbtn mc-more" data-act="more" data-n="${nm}" aria-haspopup="menu" aria-label="More options for ${nm}" title="More options">${icon(MORE_ICON)}</button></span></div></article>`;
    };
    const dcs = list.filter((m) => m.Role === 'domain-controller');
    const kidsOf = (dc) => (state.machines || []).filter((k) => k.Parent && key(k.Parent) === key(dc.Name) && list.includes(k));
    const inTree = new Set(dcs.flatMap((dc) => kidsOf(dc).map((k) => key(k.Name))));
    const trees = dcs.map((dc) => {
      const kids = kidsOf(dc); const nm = esc(dc.Name);
      return `<section class="mtree" aria-label="Domain ${esc(dc.Domain || dc.Name)}">${cardFor(dc, 'parent')}<div class="mtree-kids" role="group" aria-label="Machines joined to ${esc(dc.Domain || dc.Name)}">${kids.map((k) => cardFor(k, 'child')).join('')}<button type="button" class="mtree-add" data-act="member" data-n="${nm}" ${dc.Status !== 'ready' ? 'disabled' : ''}><span aria-hidden="true">+</span> Add sub machine to ${esc(dc.Domain || dc.Name)}</button></div></section>`;
    });
    cards.innerHTML = trees.join('') + list.filter((m) => m.Role !== 'domain-controller' && !inTree.has(key(m.Name))).map((m) => cardFor(m, '')).join('');
    for (const m of list) seenCards.add(key(m.Name));
  }
  P.machines.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const n = b.dataset.n;
    if (b.dataset.act === 'create') return openCreate();
    if (b.dataset.act === 'open') {
      // Container transform: the card grows into the machine's tab.
      const card = b.closest('.mcard'); const from = card && card.getBoundingClientRect();
      openMachine(n);
      if (from && window.MVLExpressive) window.MVLExpressive.containerTransform(from, machinePanel(n));
      return;
    }
    if (b.dataset.act === 'more') { const card = b.closest('.mcard'); const r = b.getBoundingClientRect(); if (card && window.MVLContext) window.MVLContext.open(card, r.left, r.bottom + 4); return; }
    if (b.dataset.act === 'copy') { const m = (state.machines || []).find((x) => key(x.Name) === key(n)); if (m && m.IP) { api.copy(m.IP).then(() => toast('Copied ' + m.IP)); } return; }
    if (b.dataset.act === 'cancel') { const j = state.jobs.get(b.dataset.job); const c = j && j.card.querySelector('[data-cancel]'); if (c) { c.click(); toast('Cancelling ' + n); } return; }
    if (b.dataset.act === 'member' || b.dataset.act === 'users' || b.dataset.act === 'roles') {
      if (!window.MVLDomainLab) { toast('The domain tools did not load.'); return; }
      const ctx = { api, openSheet, startJob, esc, toast, superConfirm, machines: () => state.machines };
      if (b.dataset.act === 'roles') return window.MVLDomainLab.openRoles(ctx, n);
      return b.dataset.act === 'member' ? window.MVLDomainLab.openMember(ctx, n) : window.MVLDomainLab.openUsers(ctx, n);
    }
    if (b.dataset.act === 'client') { startJob(`Install the Configuration Manager client on ${n} (about 20 minutes)`, 'client', { name: n }, { okText: `${n} is managed by Configuration Manager, with Software Center.` }); return; }
    if (b.dataset.act === 'queue-power' || b.dataset.act === 'queue-reset') return queueAction(b.dataset.act.slice(6), n);
    if (b.dataset.act === 'open-now') return selectTab('now');
    if (b.dataset.act === 'unqueue') { if (queue && queue.cancel(b.dataset.q)) toast('Removed from the queue'); return; }
    if (b.dataset.act === 'fresh') { openMachine(n); const el = machineUI[key(n)]; if (el) el.repo.focus(); return; }
    return machineAction(b.dataset.act, n);
  });


  // ---------- Queue it instead of making you wait ----------
  // A machine busy with one job keeps its Start, Stop and Reset: they become Queue buttons that name the
  // job they wait for. Risky actions are confirmed when they are queued; the queued job starts by itself.
  const busyJob = (name) => [...state.jobs.values()].find((j) => j.hold === key(name));
  const busyTitle = (name) => { const j = busyJob(name); return j ? j.title : 'the job running on ' + name; };
  const QUEUE_RUN = {
    start: (name) => startJob(`Start ${name}`, 'start', { name }, { hold: key(name) }),
    stop: (name) => startJob(`Stop ${name}`, 'stop', { name }, { hold: key(name) }),
    reset: (name) => startJob(`Reset ${name}`, 'reset', { name }, { hold: key(name) })
  };
  if (window.MVLQueue) {
    queue = window.MVLQueue.create({ storageKey: 'mvl.manager.queue', resolve: (a) => (a && QUEUE_RUN[a.op] && NAME_RE.test(a.name) ? () => QUEUE_RUN[a.op](a.name) : null) });
    queue.onChange(() => { renderMachines(); renderNow(); });
  }
  function queuedBox(name) {
    if (!queue) return '';
    const items = queue.forHold(key(name)); if (!items.length) return '';
    return items.map((q, i) => `<div class="mc-queued${q.state === 'paused' ? ' paused' : ''}" role="status"><span><strong>${q.state === 'paused' ? 'Paused' : 'Queued'}:</strong> ${esc(q.title)} ${q.state === 'paused' ? '· ' + esc(q.reason) : 'runs after ' + esc(q.blockerTitle) + ' · ' + window.MVLQueue.ordinal(i + 1)}</span><button type="button" class="btn light sm" data-act="open-now" data-n="${esc(name)}">See the queue</button><button type="button" class="btn light sm" data-act="unqueue" data-q="${esc(q.id)}" data-n="${esc(name)}">Cancel</button></div>`).join('');
  }
  async function queueAction(act, name) {
    const m = (state.machines || []).find((x) => key(x.Name) === key(name)); if (!m || !queue) return;
    const blocker = busyJob(name);
    const blockerTitle = blocker ? blocker.title : 'the job running on ' + name;
    let op = act;
    if (act === 'power') op = m.Power === 'running' ? 'stop' : 'start';
    // Confirmation is asked now, at queue time, so the queued action never stops to ask later.
    if (op === 'stop' && !(await superConfirm({ action: `Queue: stop ${name}`, affected: `After ${blockerTitle} ends, ${name} is asked to shut down; after 5 minutes it is powered off. Anything not saved inside it is lost.` }))) return;
    if (op === 'reset' && !(await superConfirm({ action: `Queue: reset ${name} to its clean baseline`, affected: `After ${blockerTitle} ends, everything done inside ${name} since the clean baseline is discarded. This cannot be undone.` }))) return;
    const title = `${op === 'start' ? 'Start' : op === 'stop' ? 'Stop' : 'Reset'} ${name}`;
    const blockerAction = blocker && QUEUE_RUN[blocker.op] ? { op: blocker.op, name } : null;
    try {
      queue.add({ title, hold: key(name), blockerTitle, action: { op, name }, blocker: blockerAction });
      toast(`${title} is queued. It runs after ${blockerTitle}.`);
    } catch (e) { toast(String(e && e.message || e), 'error'); }
  }

  // ---------- 🐤: what the app is doing right now ----------
  state.problems = [];
  const problemRetry = new Map();
  function addProblem(activity, r, card) {
    const v = activity.view || {};
    const failed = (v.steps || []).find((x) => x.state === 'bad') || (v.steps || []).filter((x) => x.state === 'run').pop();
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const lines = (r.tail && r.tail.length ? r.tail : [...activity.log.querySelectorAll('div')].slice(-6).map((d) => d.textContent)).slice(-6).map((x) => String(x).slice(0, 300));
    state.problems.unshift({ id, title: activity.title + ' failed', step: failed ? (v.total ? failed.n + '. ' : '') + failed.name : '', error: String(r.error || '').slice(0, 400), when: new Date().toLocaleString([], { hour12: false, month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }), lines, cardId: card.id });
    if (activity.op !== 'dc') problemRetry.set(id, () => startJob(activity.title, activity.op, activity.params, activity.opts));
    while (state.problems.length > 10) problemRetry.delete(state.problems.pop().id);
  }
  pageHead('now', 'What the app is doing right now', '🐤', null, null);
  P.now.insertAdjacentHTML('beforeend', '<div id="nowBody"></div>');
  let nowLast = '';
  function nowData() {
    const clock = window.MVLNow.clock;
    const jobs = [...state.jobs.entries()].map(([id, j]) => {
      const v = j.view || {};
      return { id, title: j.title, where: (j.card.querySelector('[data-sub]') || {}).textContent || '',
        steps: (v.steps || []).map((x) => ({ name: (v.total ? x.n + '. ' : '') + x.name, state: x.state, at: clock(x.start != null ? x.start : x.end) })) };
    });
    const problems = state.problems.map((p) => Object.assign({}, p, { canRetry: problemRetry.has(p.id), hasLog: !!document.getElementById(p.cardId) }));
    return { jobs, queue: queue ? queue.list() : [], problems };
  }
  function renderNow(force) {
    if (!nowReady || !window.MVLNow) return;
    const body = $('#nowBody', P.now);
    const html = window.MVLNow.html(nowData());
    if (force || html !== nowLast) {
      const open = [...body.querySelectorAll('details.now-help')].map((d) => d.open);
      body.innerHTML = html; nowLast = html;
      body.querySelectorAll('details.now-help').forEach((d, i) => { d.open = !!open[i]; });
    }
    for (const [id, j] of state.jobs) { const el = body.querySelector(`[data-now-job="${CSS.escape(id)}"] .now-el`); const tm = j.card.querySelector('[data-tm]'); if (el && tm) el.textContent = tm.textContent; }
  }
  setInterval(() => { if (!document.hidden && state.tab === 'now') renderNow(); }, 1000);
  const showCard = (card) => { if (!card) return; opsHead.expand(); card.scrollIntoView({ block: 'center' }); const log = card.querySelector('.log'); if (log) log.focus(); };
  P.now.addEventListener('click', (e) => {
    const b = e.target.closest('[data-now]'); if (!b) return;
    const id = b.dataset.id, what = b.dataset.now;
    if (what === 'log') { const j = state.jobs.get(id); if (j) showCard(j.card); return; }
    if (what === 'stop') { const j = state.jobs.get(id); const c = j && j.card.querySelector('[data-cancel]'); if (c) c.click(); return; }
    if (what === 'run' && queue) { const r = queue.runNow(id); if (r && r.catch) r.catch((err) => toast(String(err && err.message || err), 'error')); return; }
    if (what === 'retry' && queue) { const r = queue.retry(id); if (r && r.catch) r.catch((err) => toast(String(err && err.message || err), 'error')); return; }
    if (what === 'cancel' && queue) { queue.cancel(id); toast('Removed from the queue'); return; }
    if (what === 'again') { const f = problemRetry.get(id); if (f) { state.problems = state.problems.filter((p) => p.id !== id); problemRetry.delete(id); f(); renderNow(); } return; }
    if (what === 'plog') { const p = state.problems.find((x) => x.id === id); if (p) showCard(document.getElementById(p.cardId)); return; }
    if (what === 'forget') { state.problems = state.problems.filter((p) => p.id !== id); problemRetry.delete(id); renderNow(); }
  });
  nowReady = true;
  renderNow(true);
  if (window.MVLPalette) window.MVLPalette.register({ title: '🐤 What the app is doing right now', hint: 'Running jobs, the queue, problems and quick help', keywords: ['now', 'running', 'queue', 'problems', 'help', 'status'], run: () => selectTab('now') });

  function isLinux(m) { return !!(m && m.OS && m.OS !== 'windows'); }
  async function machineAction(act, name) {
    const m = (state.machines || []).find((x) => key(x.Name) === key(name)); if (!m) return;
    if ((act === 'power' || act === 'reset') && state.busy.has(key(name))) return queueAction(act, name);
    if (act === 'power') {
      if (m.Power === 'running') { if (!(await superConfirm({ action: `Stop ${name}`, affected: `${name} is asked to shut down; after 5 minutes it is powered off. Anything not saved inside it is lost.` }))) return; return startJob(`Stop ${name}`, 'stop', { name }, { hold: key(name) }); }
      return startJob(`Start ${name}`, 'start', { name }, { hold: key(name) });
    }
    if (act === 'reset') {
      if (!(await superConfirm({ action: `Reset ${name} to its clean baseline`, affected: `Everything done inside ${name} since the clean baseline is discarded: files, installed programs and settings in the guest. This cannot be undone.` }))) return;
      return startJob(`Reset ${name}`, 'reset', { name }, { hold: key(name) });
    }
    if (act === 'share') {
      const r = await api.openShare(name);
      if (r.ok) toast('Opened the shared folder for ' + name); else toast('Shared folder: ' + r.error, 'error');
      return;
    }
    if (act === 'rdp' && isLinux(m)) {
      const r = await cli('ssh', { name });
      if (r.ok) toast('SSH is opening for ' + name); else toast('SSH: ' + r.error, 'error');
      return;
    }
    if (act === 'rdp') {
      const r = await cli('rdp', { name });
      if (r.ok) toast('Remote Desktop is opening for ' + name); else toast('Remote Desktop: ' + r.error, 'error');
    }
  }

  // ---------- Create a machine ----------
  // Windows Server 2025 promoted to a domain controller, through the guided wizard in dc-wizard.js.
  function openDc() {
    if (!window.MVLDcWizard) { toast('The domain controller wizard did not load.'); return; }
    window.MVLDcWizard.open({ api, openSheet, startJob, esc, toast, machines: () => state.machines,
      onReady: (name, netbios) => toast(`${name} is ready. Sign in as ${netbios}\\Administrator.`) });
  }
  function openCreate(preset, onStarted) {
    // The sheet grows out of the button that opened it, or out of the page's Create machine FAB.
    const act = document.activeElement;
    const origin = act && act.matches && act.matches('[data-create], #railCreate') ? act : $('.page:not([hidden]) .phead [data-create]');
    const hvUse = state.hv && state.hv.ok ? state.hv.data : null;
    const vboxOk = !!(state.vbox && state.vbox.ok);
    const form = { hv: 'auto', size: 'm', net: (state.settings && state.settings.defaultNet) || 'nat', who: 'you', tools: true, share: true, os: 'windows' };
    if (preset && preset.who === 'agent') { form.who = 'agent'; form.tools = false; form.share = false; }
    if (preset && preset.os === 'windows') form.os = 'windows';
    openSheet(`<span class="eyebrow">New lab machine</span><h2>Create a machine</h2>
<div class="row cs-names"><label class="field grow">Name<input data-f="name" class="mono" value="proof-1" autocomplete="off" spellcheck="false"><span class="small" data-hint-name></span></label><label class="field grow">Project<input data-f="project" value="general" autocomplete="off"><span class="small">Shown on the machine's card and in its receipts.</span></label></div>
<fieldset class="who"><legend>System</legend><div class="seg" role="group" aria-label="System"><button type="button" data-os="windows" aria-pressed="true">Windows 11</button><button type="button" data-os="ubuntu" aria-pressed="false">Ubuntu 24.04</button><button type="button" data-os="ubuntu-desktop" aria-pressed="false">Ubuntu Desktop 24.04</button><button type="button" data-os="debian" aria-pressed="false">Debian 13</button><button type="button" data-os="dc" aria-pressed="false">Domain controller</button></div><span class="small cs-info" data-osnote></span></fieldset>
<fieldset class="who"><legend>Who uses it</legend><div class="seg" role="group" aria-label="Who uses it"><button type="button" data-who="you" aria-pressed="true">You</button><button type="button" data-who="agent" aria-pressed="false">Claude</button></div><span class="small" data-whonote></span></fieldset>
<div class="chips cs-switches"><button type="button" class="sw" role="switch" data-sw="tools" aria-checked="true" data-winonly><span class="trk"><span class="knob"></span></span><span>Preinstall tools and Codex (Git, Chocolatey, GitHub CLI, Codex desktop and CLI)</span></button><button type="button" class="sw" role="switch" data-sw="share" aria-checked="true"><span class="trk"><span class="knob"></span></span><span>Share a folder with this PC and open it here</span></button></div>
<div data-hv-picker><div class="eyebrow" style="margin-bottom:6px">Hypervisor</div><div class="seg" role="group" aria-label="Hypervisor"><button type="button" data-hv="auto" aria-pressed="true">Auto</button><button type="button" data-hv="vmware" aria-pressed="false">VMware</button><button type="button" data-hv="virtualbox" aria-pressed="false" ${vboxOk ? '' : 'disabled'} title="${esc(vboxOk ? '' : (state.vbox && state.vbox.error) || 'VirtualBox is not usable here')}">VirtualBox</button></div>${vboxOk ? '' : `<p class="small" style="margin:6px 0 0">VirtualBox is unavailable: ${esc((state.vbox && state.vbox.error) || 'not usable here')}</p>`}</div>
<div><div class="eyebrow" style="margin-bottom:6px">Size</div><div class="seg" role="group" aria-label="Size">${SIZES.map((s) => `<button type="button" data-size="${s.id}" aria-pressed="${s.id === 'm'}">${s.label}</button>`).join('')}</div></div>
<div><div class="eyebrow" style="margin-bottom:6px">Network</div><div class="seg" role="group" aria-label="Network">${NETS.map(([id, l]) => `<button type="button" data-net="${id}" aria-pressed="${id === form.net}">${l}</button>`).join('')}</div><p class="small" style="margin:6px 0 0" data-nethelp></p></div>
<div class="warn" data-lanwarn hidden>On your LAN with the default password: anyone on the LAN can sign in to this guest. Choose a password below, or stay on NAT.</div>
<div class="row"><label class="field grow">Guest user<input data-f="user" class="mono" value="mvlbuilder" autocomplete="off"></label><label class="field grow">Guest password (optional)<input data-f="pw" type="password" autocomplete="new-password" placeholder="empty = default password"></label></div>
<label class="row" style="gap:8px"><input type="checkbox" data-f="rand"> Make a random password (saved encrypted for this PC)</label>
<label class="row" style="gap:8px" data-winonly><input type="checkbox" data-f="tpm"> Require a TPM</label>
<div class="errbox" data-err hidden></div>
<div class="row cs-foot"><button type="button" class="btn light" data-no>Cancel</button><button type="button" class="btn primary mvl-shine" data-go>Create</button></div><button type="button" class="iconbtn cs-x" data-x aria-label="Close" title="Close (Escape)">${icon('close')}</button>`, (el, close) => {
      const f = (n) => $(`[data-f="${n}"]`, el);
      const sync = () => {
        for (const b of el.querySelectorAll('[data-hv]')) b.setAttribute('aria-pressed', String(b.dataset.hv === form.hv));
        for (const b of el.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', String(b.dataset.size === form.size));
        for (const b of el.querySelectorAll('[data-net]')) b.setAttribute('aria-pressed', String(b.dataset.net === form.net));
        for (const b of el.querySelectorAll('[data-who]')) b.setAttribute('aria-pressed', String(b.dataset.who === form.who));
        for (const b of el.querySelectorAll('[data-os]')) b.setAttribute('aria-pressed', String(b.dataset.os === form.os));
        const desktop = form.os === 'ubuntu-desktop';
        el.querySelector('[data-hv-picker]').hidden = form.os !== 'windows' && !desktop;
        const linux = form.os !== 'windows';
        for (const w of el.querySelectorAll('[data-winonly]')) w.hidden = linux;
        $('[data-osnote]', el).textContent = desktop ? 'Installs Ubuntu Desktop. After provisioning, start the machine and sign in through the hypervisor console.' : linux ? 'Official cloud image with Docker and the Codex CLI, ready in a few minutes. VMware only; open it with mvl ssh.' : 'Unattended Windows 11 Enterprise Evaluation, about 13 minutes.';
        $('[data-go]', el).textContent = desktop ? 'Create Ubuntu Desktop' : linux ? 'Create · a few minutes' : 'Create · about 13 min';
        for (const b of el.querySelectorAll('[data-sw]')) b.setAttribute('aria-checked', String(!!form[b.dataset.sw]));
        $('[data-whonote]', el).textContent = WHO_NOTE[form.who];
        $('[data-nethelp]', el).textContent = NET_HELP[form.net];
        const def = !f('pw').value && !f('rand').checked;
        $('[data-lanwarn]', el).hidden = !(form.net === 'bridged' && def);
        const ok = NAME_RE.test(f('name').value); $('[data-hint-name]', el).textContent = ok ? '' : 'Letters, digits, dash and underscore; up to 40.';
        if (state.machines && state.machines.some((x) => key(x.Name) === key(f('name').value))) $('[data-hint-name]', el).textContent = 'A machine with this name already exists.';
      };
      el.addEventListener('click', (e) => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.os === 'dc') { close(); setTimeout(openDc); return; }
        if (t.dataset.os) { form.os = t.dataset.os; if (form.os !== 'windows') { form.hv = form.os === 'ubuntu-desktop' ? 'auto' : 'vmware'; if (/^mvlbuilder$/.test(f('user').value) === false) f('user').value = f('user').value.toLowerCase(); } sync(); return; }
        if (t.dataset.who) { form.who = t.dataset.who; form.tools = form.who === 'you'; form.share = form.who === 'you'; sync(); return; }
        if (t.dataset.sw) { form[t.dataset.sw] = !form[t.dataset.sw]; sync(); return; }
        if (t.dataset.hv && !t.disabled) form.hv = t.dataset.hv; if (t.dataset.size) form.size = t.dataset.size; if (t.dataset.net) form.net = t.dataset.net; sync();
      });
      el.addEventListener('input', sync);
      $('[data-no]', el).addEventListener('click', close);
      $('[data-x]', el).addEventListener('click', close);
      $('[data-go]', el).addEventListener('click', () => {
        const name = f('name').value.trim(); const err = $('[data-err]', el);
        const bad = !NAME_RE.test(name) ? 'The name needs letters, digits, dash or underscore.' : (state.machines || []).some((x) => key(x.Name) === key(name)) ? 'A machine with this name already exists.' : '';
        if (bad) { err.hidden = false; err.textContent = bad; return; }
        const size = SIZES.find((s) => s.id === form.size);
        const pw = f('pw').value;
        const params = { name, project: f('project').value.trim() || 'general', hv: form.hv, mem: size.mem, cpus: size.cpus, net: form.net, user: f('user').value.trim() || 'mvlbuilder', for: form.who, os: form.os, tools: form.os === 'windows' ? form.tools : undefined, share: form.share, requireTpm: form.os === 'windows' && f('tpm').checked, randomPassword: f('rand').checked, secret: f('rand').checked ? '' : pw };
        // The applied personal wording follows into a Windows machine made for you, so its Setup app uses the same words.
        const wording = form.who === 'you' && form.os === 'windows' && window.MVLVocab && window.MVLVocab.forGuest ? window.MVLVocab.forGuest() : null;
        if (wording) params.wording = wording;
        f('pw').value = ''; close();
        const job = startJob(`Create ${name} (unattended install, about 13 minutes)`, 'new', params, { okText: 'The lab machine is ready at a clean baseline.' });
        if (onStarted) onStarted(name, job);
        params.secret = '';
      });
      sync(); void hvUse;
      el.classList.add('create-sheet');
      if (window.MVLExpressive && origin) window.MVLExpressive.morph(origin, el);
    });
  }

  // ---------- Machine detail ----------
  const machineUI = {};
  function machinePanel(name) {
    const id = 'm-' + key(name);
    let el = machineUI[key(name)]?.el || $('#panel-' + CSS.escape(id));
    if (!el) { el = document.createElement('section'); el.id = 'panel-' + id; el.className = 'page'; el.setAttribute('role', 'tabpanel'); panels.append(el); buildMachine(el, name); }
    return el;
  }
  function buildMachine(el, name) {
    // MachineDetail (design/canvases/10-soft-glass): a header with the state and the one filled action,
    // a jump bar to each section, the address and facts side by side, then the work sections.
    el.innerHTML = `<div class="mhead"><button type="button" class="iconbtn tonal" data-back aria-label="Back to Machines">${icon('arrow_back')}</button><span class="osb" data-osb aria-hidden="true"></span><div class="mh-id"><span class="eyebrow">Lab machine</span><h1 class="mname" data-mname></h1><span class="small" data-msub></span></div><div class="mh-state"><span class="pill" data-pill></span><span class="chips" data-chips></span></div>
<div class="mh-acts"><button type="button" class="btn primary" data-d="power">Start</button><button type="button" class="btn" data-d="share" hidden>${icon('folder_open')}Shared folder</button><button type="button" class="btn" data-d="reset">${icon('restart_alt')}Reset to baseline</button><button type="button" class="btn" data-d="shot">${icon('screenshot_monitor')}Screenshot</button><button type="button" class="btn" data-d="export">${icon('download')}Export details</button><button type="button" class="btn danger" data-d="scrap">${icon('delete')}Scrap</button></div></div>
<nav class="mjump" aria-label="Sections of this machine">${[['connect', 'Connect'], ['details', 'Details'], ['live', 'Live'], ['network', 'Network'], ['builds', 'Fresh builds'], ['runners', 'Runners']].map(([id, l], i) => `<button type="button" data-jump="${id}"${i === 0 ? ' aria-current="true"' : ''}>${l}</button>`).join('')}</nav>
<div class="cols mcols">
<section class="card hero-ip" aria-label="Connect" data-sec="connect"><span class="eyebrow">Connect</span><div class="ipline"><span class="ipbig" data-ip>no address</span><button type="button" class="btn sm" data-d="copy" aria-label="Copy the IP address">${icon('content_copy')}Copy</button><button type="button" class="btn sm" data-d="ip">${icon('refresh')}Refresh</button></div>
<div class="row"><button type="button" class="btn big" data-d="rdp">Remote Desktop</button><span class="small" data-rdphint style="max-width:260px"></span></div>
<div class="inset"><span class="small">Guest sign-in</span><div class="row"><span class="mono" data-user></span><span class="mono muted">&bull;&bull;&bull;&bull;</span><span class="pill amber" data-defpw hidden>default password</span></div><span class="small">The password is stored encrypted for this PC and is never shown here.</span><div class="row"><label class="field grow">New guest password<input data-f="newpw" type="password" autocomplete="new-password" placeholder="at least 4 characters"></label><button type="button" class="btn" data-d="passwd">Change password</button></div><div class="errbox" data-pwerr hidden></div><span class="small">Changing it resets to the clean baseline, sets the password and retakes the baseline with it.</span></div></section>
<section class="card mfacts" aria-label="Details" data-sec="details"><span class="eyebrow">Details</span><dl class="kv" data-kv></dl></section>
<section class="card mlive" aria-label="Live" data-sec="live"><span class="eyebrow">Live</span><div class="mlive-off">${icon('monitoring', { size: 'xl' })}<p><strong>Live processor and memory use is not available.</strong> The command line does not report guest load yet, so no chart is drawn rather than an invented one.</p></div></section>
<section class="card" aria-label="Network" data-sec="network"><span class="eyebrow">Network</span><div class="seg" role="group" aria-label="Network mode">${NETS.map(([n, l]) => `<button type="button" data-net="${n}" aria-pressed="false">${l}</button>`).join('')}</div><p class="muted" style="margin:0;font-size:14px;line-height:21px" data-nethelp></p><div class="warn" data-lanwarn hidden>On your LAN with the default password: anyone on the LAN can sign in to this guest. Change the password, or stay on NAT.</div><div class="warn" data-fallback hidden></div><div class="note">Fallback: a bridged machine with no address after 3 minutes switches itself to NAT, and the machine list says so. The mode can only change while the machine is off.</div></section>
<section class="card" aria-label="Fresh builds" data-sec="builds"><span class="eyebrow">Fresh builds</span>
<label class="field">repository<input data-f="repo" class="mono" placeholder="owner/name" autocomplete="off" spellcheck="false"></label>
<div class="row"><label class="field grow">Ref (optional commit or branch)<input data-f="ref" class="mono" autocomplete="off" spellcheck="false"></label></div>
<div class="row"><div class="seg sm" role="group" aria-label="Entrypoints">${[['build', 'build.bat /s'], ['build-installer', 'build-installer.bat /s'], ['build,build-installer', 'both']].map(([v, l], i) => `<button type="button" data-entry="${v}" aria-pressed="${i === 0}">${l}</button>`).join('')}</div><label class="row" style="gap:6px;font-size:13px"><input type="checkbox" data-f="noreset"> keep current state (no reset)</label><button type="button" class="btn cyan" style="margin-left:auto" data-d="build">${icon('rocket_launch')}Run fresh build</button></div>
<div class="errbox" data-builderr hidden></div><div class="runlist" data-runs></div></section>
<section class="card" aria-label="self-hosted runners" data-sec="runners"><span class="eyebrow">self-hosted runners</span><p class="muted" style="margin:0;font-size:14px">Private repositories only. Paste the registration token; it goes to the CLI on standard input and never touches a file.</p>
<label class="field">Private repository<input data-f="ghrepo" class="mono" placeholder="owner/name" autocomplete="off" spellcheck="false"></label><label class="field">Labels (optional, comma separated)<input data-f="ghlabels" class="mono" autocomplete="off"></label><label class="field">Registration token<input data-f="ghtoken" type="password" class="mono" placeholder="kept in memory only" autocomplete="off"></label>
<div class="errbox" data-gherr hidden></div><div class="row"><button type="button" class="btn amber" data-d="hire">${icon('directions_run')}Host a self-hosted runner</button></div><div class="runlist" data-gh></div></section>
<section class="card" aria-label="Screenshot" data-shotcard hidden><span class="eyebrow">Screenshot</span><p class="small" data-shotinfo></p><img class="shotimg" alt="Screenshot of the guest screen" data-shotimg></section>
</div>`;
    // The jump bar scrolls to a section and moves focus there; it never hides any section.
    $('.mjump', el).addEventListener('click', (e) => {
      const j = e.target.closest('[data-jump]'); if (!j) return;
      const sec = $(`[data-sec="${j.dataset.jump}"]`, el); if (!sec) return;
      for (const b of el.querySelectorAll('[data-jump]')) { if (b === j) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
      sec.tabIndex = -1; sec.scrollIntoView({ block: 'start', behavior: document.documentElement.dataset.motion === 'off' ? 'auto' : 'smooth' }); sec.focus({ preventScroll: true });
    });
    const ui = { el, repo: $('[data-f=repo]', el), net: null, entry: 'build' };
    machineUI[key(name)] = ui;
    $('[data-mname]', el).textContent = name;
    el.addEventListener('click', async (e) => {
      const m = (state.machines || []).find((x) => key(x.Name) === key(name));
      const entry = e.target.closest('[data-entry]'); if (entry) { ui.entry = entry.dataset.entry; for (const b of el.querySelectorAll('[data-entry]')) b.setAttribute('aria-pressed', String(b === entry)); return; }
      const net = e.target.closest('[data-net]'); if (net && !net.disabled && m) {
        const r = await cli('net', { name, mode: net.dataset.net }); if (r.ok) toast(`Network set to ${net.dataset.net}`); else toast('Network: ' + r.error, 'error'); await refreshMachines(); return;
      }
      if (e.target.closest('[data-back]')) return closeMachineTab(name);
      const d = e.target.closest('[data-d]'); if (!d || !m) return;
      const act = d.dataset.d;
      if (act === 'power') return machineAction('power', name);
      if (act === 'reset') return machineAction('reset', name);
      if (act === 'rdp') return machineAction('rdp', name);
      if (act === 'share') return machineAction('share', name);
      if (act === 'export') { if (p1) p1.exportMachine(name); return; }
      if (act === 'copy') { if (m.IP) { await api.copy(m.IP); toast('Copied ' + m.IP); } return; }
      if (act === 'ip') { const r = await cli('ip', { name }); if (r.ok && r.data && r.data.ip) { m.IP = r.data.ip; updateMachine(name); } else toast('IP: ' + (r.error || 'no address'), 'error'); return; }
      if (act === 'shot') {
        d.disabled = true; d.textContent = 'Capturing…';
        const r = await api.shot(name); d.disabled = false; d.textContent = 'Screenshot';
        const card = $('[data-shotcard]', el); card.hidden = false;
        if (r.ok) { $('[data-shotimg]', el).src = r.dataUrl; $('[data-shotinfo]', el).textContent = `Saved ${r.file} (${bytes(r.bytes)})`; $('[data-shotimg]', el).hidden = false; }
        else { $('[data-shotimg]', el).hidden = true; $('[data-shotinfo]', el).textContent = 'screenshot failed: ' + r.error; }
        return;
      }
      if (act === 'scrap') {
        if (!(await superConfirm({ action: `Destroy ${name}`, affected: `${name} is destroyed for good: its virtual machine, disk, snapshots, saved guest credential and self-hosted runner registrations. The shared folder on this PC is kept. This cannot be undone.` }))) return;
        return startJob(`Destroy ${name}`, 'rm', { name }, { hold: key(name), after: (r) => { if (r.ok) closeMachineTab(name); } });
      }
      if (act === 'build') {
        const repo = ui.repo.value.trim(), err = $('[data-builderr]', el);
        if (!REPO_RE.test(repo)) { err.hidden = false; err.textContent = 'Enter the repository as owner/name.'; return; }
        err.hidden = true;
        const noReset = $('[data-f=noreset]', el).checked;
        // A fresh build resets the machine to its clean baseline first, unless that is turned off.
        if (!noReset && !(await superConfirm({ action: `Reset ${name} and build ${repo}`, affected: `A fresh build first resets ${name} to its clean baseline: files, installed programs and settings in the guest since then are discarded. This cannot be undone.` }))) return;
        return startJob(`Fresh build ${repo} on ${name}`, 'build', { name, repo, ref: $('[data-f=ref]', el).value.trim(), entry: ui.entry, noReset: $('[data-f=noreset]', el).checked }, { hold: key(name), okText: 'The fresh build passed; the receipt is in Receipts.', after: refreshReceipts });
      }
      if (act === 'passwd') {
        const pwEl = $('[data-f=newpw]', el), err = $('[data-pwerr]', el);
        if (!pwEl.value || pwEl.value.length < 4) { err.hidden = false; err.textContent = 'Use at least 4 characters.'; return; }
        if ((m.Runners || 0) > 0) { err.hidden = false; err.textContent = 'Remove the self-hosted runner first: changing the password retakes the baseline.'; return; }
        err.hidden = true;
        // Changing the password retakes the clean baseline, which replaces the old one for good.
        if (!(await superConfirm({ action: `Change the guest password on ${name}`, affected: `The clean baseline of ${name} is retaken with the new password; the old baseline is replaced and cannot be restored.` }))) return;
        const params = { name, secret: pwEl.value };
        pwEl.value = '';
        const p = startJob(`Change the guest password on ${name}`, 'passwd', params, { hold: key(name), okText: 'Guest password changed; the baseline was retaken with it.' });
        params.secret = '';
        return p;
      }
      if (act === 'hire') {
        const repo = $('[data-f=ghrepo]', el).value.trim(), labels = $('[data-f=ghlabels]', el).value.trim(), tokenEl = $('[data-f=ghtoken]', el), err = $('[data-gherr]', el);
        if (!REPO_RE.test(repo)) { err.hidden = false; err.textContent = 'Enter the private repository as owner/name.'; return; }
        if (!tokenEl.value) { err.hidden = false; err.textContent = 'Paste the registration token first.'; return; }
        err.hidden = true;
        const params = { name, repo, labels, secret: tokenEl.value };
        tokenEl.value = '';
        const p = startJob(`Hire a self-hosted runner on ${name} for ${repo}`, 'runner-add', params, { hold: key(name), okText: 'The self-hosted runner is registered.' });
        params.secret = '';
        return p;
      }
      const rm = e.target.closest('[data-ghrm]');
      if (rm) return startJob(`Remove self-hosted runner ${rm.dataset.ghrm} from ${name}`, 'runner-rm', { name, repo: rm.dataset.ghrm }, { hold: key(name) });
    });
    updateMachine(name);
  }
  function updateMachine(name) {
    const ui = machineUI[key(name)]; if (!ui) return;
    const el = ui.el;
    const m = (state.machines || []).find((x) => key(x.Name) === key(name));
    if (!m) { $('[data-ip]', el).textContent = state.machines === null ? 'loading…' : 'not found'; return; }
    const p = plan(m), meta = p.meta, busy = state.busy.has(key(name)), on = m.Power === 'running', ready = m.Status === 'ready';
    const pill = $('[data-pill]', el); pill.textContent = (on ? '● ' : '') + p.pill[0]; pill.className = 'pill ' + p.pill[1];
    $('[data-chips]', el).innerHTML = chipsFor(m);
    const os = p.duty ? 'duty' : isLinux(m) ? 'linux' : 'windows';
    const osv = p.duty ? '' : osVariant(m); const osb = $('[data-osb]', el); osb.className = ('osb ' + os + ' ' + osv).trim(); osb.innerHTML = icon(OS_ICON[osv] || OS_ICON[os]);
    $('[data-msub]', el).textContent = [m.Project, isLinux(m) ? (meta.osLabel || OS_LABEL[m.OS] || m.OS) : 'Windows', [hvLabel(m.Hypervisor), meta.hypervisorVersion ? String(meta.hypervisorVersion).split(' ')[0] : ''].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    $('[data-d=share]', el).hidden = !shareOf(m);
    $('[data-ip]', el).textContent = on && m.IP ? m.IP : (on ? 'waiting for an address…' : 'off, no address');
    el.classList.toggle('is-run', on && !!m.IP); el.classList.toggle('is-off', !on);
    const pw = $('[data-d=power]', el); pw.innerHTML = busy && ready ? icon('hourglass_empty') + (on ? 'Queue stop' : 'Queue start') : icon(on ? 'stop' : 'play_arrow') + (on ? 'Stop' : 'Start'); pw.disabled = !ready;
    pw.title = busy && ready ? 'Runs after ' + busyTitle(name) : '';
    const rsb = $('[data-d=reset]', el); rsb.disabled = !ready; rsb.innerHTML = icon(busy && ready ? 'hourglass_empty' : 'restart_alt') + (busy && ready ? 'Queue reset to baseline' : 'Reset to baseline'); rsb.title = busy && ready ? 'Runs after ' + busyTitle(name) : ''; $('[data-d=shot]', el).disabled = !on; $('[data-d=scrap]', el).disabled = busy;
    $('[data-d=rdp]', el).disabled = !(on && m.IP); $('[data-d=copy]', el).disabled = !(on && m.IP); $('[data-d=ip]', el).disabled = !on;
    $('[data-d="rdp"]', el).innerHTML = icon(isLinux(m) ? 'terminal' : 'desktop_windows') + (isLinux(m) ? 'SSH' : 'Remote Desktop');
    $('[data-rdphint]', el).textContent = isLinux(m) ? (on && m.IP ? 'Opens an SSH session with the key made for this machine.' : 'Start the machine to get an address.') : on && m.IP ? 'Opens Remote Desktop signed in with the credential saved for this address.' : 'Start the machine to get an address.';
    $('[data-user]', el).textContent = m.User || meta.userName || '';
    const dp = $('[data-defpw]', el); dp.hidden = meta.defaultPassword !== true; if (meta.defaultPassword === null || meta.defaultPassword === undefined) dp.hidden = true;
    for (const b of el.querySelectorAll('[data-net]')) { b.setAttribute('aria-pressed', String(b.dataset.net === m.Network)); b.disabled = on || busy; b.title = on ? 'Stop the machine to change the network mode' : ''; }
    $('[data-nethelp]', el).textContent = NET_HELP[m.Network] || '';
    $('[data-lanwarn]', el).hidden = !(m.Network === 'bridged' && meta.defaultPassword === true);
    const fb = $('[data-fallback]', el); if (meta.networkFallback) { fb.hidden = false; fb.textContent = `This machine fell back from ${meta.networkFallback.from} to ${meta.networkFallback.to}: ${meta.networkFallback.reason}.`; } else fb.hidden = true;
    const runs = receiptsFor(name);
    const rl = $('[data-runs]', el);
    rl.innerHTML = runs.length ? runs.slice(0, 6).map(runRow).join('') : '<div class="small">No fresh build run on this machine yet.</div>';
    const gh = $('[data-gh]', el); const rs = meta.runners || [];
    gh.innerHTML = rs.length ? rs.map((r) => `<div class="run"><span class="dot amber"></span><span class="what">${esc(r.repo || 'registered')}${r.labels ? ' · ' + esc(r.labels) : ''}</span>${r.repo ? `<button type="button" class="btn sm danger" data-ghrm="${esc(r.repo)}">Remove</button>` : ''}</div>`).join('') : '<div class="small">No self-hosted runner is registered on this machine.</div>';
    const kv = [['State', p.pill[0] + ' · ' + (m.Status || '')], ['Project', m.Project], ['Hypervisor', [hvLabel(m.Hypervisor), meta.hypervisorVersion].filter(Boolean).join(' ')], ['Size', [meta.memoryMB ? fmtGB(meta.memoryMB) : '', meta.cpus ? meta.cpus + ' vCPU' : '', meta.diskGB ? meta.diskGB + ' GB disk' : ''].filter(Boolean).join(' · ')], ['Owner', OWNERS[ownerOf(m)]], ['Shared folder', shareOf(m) ? shareOf(m).hostPath + (shareOf(m).guestPath ? ' (guest: ' + shareOf(m).guestPath + ')' : '') : 'none'], ['Baseline', m.Baseline], ['Created', when(m.Created)]].filter(([, v]) => v);
    $('[data-kv]', el).innerHTML = kv.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }
  function runRow(r) {
    const c = r.verdict === 'passed' ? 'lime' : 'red';
    const what = r.kind === 'install' ? `install ${r.repository || ''}` : `${(r.repository || '') + '@' + String(r.commit || '').slice(0, 7)} · ${r.entrypoints.map((e) => e.name).filter(Boolean).join('+') || 'build'}`;
    return `<div class="run"><span class="dot ${c}"></span><span class="what">${esc(what)}</span><span class="verdict v-${c}">${esc(r.verdict || '')}${r.hostMinutes != null ? ' · ' + esc(r.hostMinutes) + ' min' : ''}</span></div>`;
  }

  // ---------- Receipts ----------
  const recSearch = makeSearch({ placeholder: 'Search receipts', label: 'Search receipts', onChange: () => renderReceipts() });
  // UglyFixes board, spot 3: the toolbar names what it is and carries the real count, not an empty bar.
  P.receipts.innerHTML = `<div class="row rbar" role="group" aria-labelledby="rCount">${icon('receipt_long', { cls: 'rb-ic' })}<span class="rb-title"><b id="rCount" role="status">Reading receipts</b><span class="small" id="rInfo"></span></span><button type="button" class="btn sm rb-folder" id="rFolder" title="Open the runs folder">${icon('folder_open')}Runs folder</button><button type="button" class="iconbtn" id="rRefresh" aria-label="Refresh receipts" title="Refresh receipts">${icon('refresh')}</button></div><div class="runlist" id="rList"></div>`;
  let receiptsRead = false;
  const recHide = hideableSearch('receipts-search', 'receipts', recSearch);
  recHide.mount(pageHead('receipts', 'Receipts', 'No receipts yet', recHide.el, () => p1 && p1.exportReceipts()));
  const receiptText = (r) => [r.runId, r.repository, r.commit, r.verdict, r.machine && r.machine.name, r.machine && r.machine.project].join(' ');
  $('#rFolder', P.receipts).addEventListener('click', () => api.openFolder('runs'));
  $('#rRefresh', P.receipts).addEventListener('click', refreshReceipts);
  function renderReceipts() { renderReceiptCards(); if (p1) p1.afterReceipts(); }
  function renderReceiptCards() {
    const list = $('#rList', P.receipts), info = $('#rInfo', P.receipts);
    setHead('receipts', state.receipts.length ? `${state.receipts.length} receipt${state.receipts.length === 1 ? '' : 's'}` : 'No receipts yet');
    const n = state.receipts.length;
    $('#rCount', P.receipts).textContent = !receiptsRead ? 'Reading receipts' : recSearch.active() && !recSearch.invalid() ? `${state.receipts.filter((r) => recSearch.test(receiptText(r))).length} of ${n} receipts` : n === 1 ? '1 receipt' : `${n} receipts`;
    info.textContent = state.receiptsDir ? `Stored in ${state.receiptsDir}` : '';
    if (recSearch.invalid()) { list.innerHTML = '<div class="errbox">That regex pattern is not valid, so nothing was filtered.</div>'; return; }
    let rs = state.receipts;
    if (recSearch.active()) { rs = rs.filter((r) => recSearch.test(receiptText(r))); recSearch.setStatus(rs.length + ' of ' + state.receipts.length + ' receipts'); }
    if (!state.receipts.length) { list.innerHTML = '<div class="empty" data-glyph="receipt"><h2>No receipts yet</h2><p>' + emptyText('A receipt is written for every fresh-host build, bound to the exact commit. Run a fresh build from a machine.') + '</p></div>'; return; }
    if (!rs.length) { list.innerHTML = '<div class="empty" data-glyph="search"><h2>No receipt matches</h2></div>'; return; }
    list.innerHTML = rs.map((r) => {
      const c = r.verdict === 'passed' ? 'lime' : 'red';
      const sf = r.dependencies ? `dependencies acquired: ${r.dependencies.folders || 0} new folders (${r.dependencies.megabytes || 0} MB), ${r.dependencies.tools} tools on PATH, ${r.dependencies.programs} programs, ${r.dependencies.choco} Chocolatey packages` : '';
      return `<article class="card rcard is-${c === 'lime' ? 'ok' : 'bad'}"><div class="rc-top"><span class="dot ${c}" aria-hidden="true"></span><strong class="mono">${esc(r.repository || '')}@${esc(String(r.commit || '').slice(0, 10))}</strong><span class="grow"></span><span class="small">${esc(when(r.finishedUtc))}</span><span class="pill ${c === 'lime' ? 'lime' : 'red'}">${esc(r.verdict || '')}</span></div>
<dl class="kv"><dt>Machine</dt><dd>${r.machine ? `<span class="mname">${esc(r.machine.name)}</span> ${esc([r.machine.hypervisor, r.machine.memoryMB ? fmtGB(r.machine.memoryMB) : '', r.machine.cpus ? r.machine.cpus + ' vCPU' : '', r.machine.network].filter(Boolean).join(' · '))}` : 'unknown'}</dd><dt>Run time</dt><dd>${esc(r.hostMinutes != null ? r.hostMinutes + ' min' : 'unknown')}</dd><dt>Entrypoints</dt><dd>${r.entrypoints.map((e) => esc((e.name || 'entry') + ': ' + (e.result || '?'))).join(' · ') || 'none recorded'}</dd>${sf ? `<dt>Acquired</dt><dd>${esc(sf.replace('dependencies acquired: ', ''))}</dd>` : ''}<dt>Run id</dt><dd class="mono">${esc(r.runId)}</dd></dl></article>`;
    }).join('');
  }
  async function refreshReceipts() { const r = await api.receipts(); receiptsRead = true; state.receipts = r.receipts || []; state.receiptsDir = r.dir; renderReceipts(); renderMachines(); for (const n of state.machineTabs) updateMachine(n); }

  // ---------- Media ----------
  // Cards are drawn by media-view.js (OperationsMedia board); the behaviour stays here.
  const MV = window.MVLMediaView;
  P.media.classList.add('media-grid');
  P.media.innerHTML = MV.markup();
  pageHead('media', 'Media', 'Media and golden images', null, () => p1 && p1.exportMedia());
  function renderMedia() { MV.evaluation(P.media, state.media); }
  async function refreshMedia() { state.media = await api.mediaInfo(); renderMedia(); }
  $('#mCheck', P.media).addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Check the evaluation media?', body: 'This runs mvl media. If the media is not on disk yet it is downloaded from Microsoft, which is several GB.', label: 'Run media check' }))) return;
    startJob('Check the evaluation media', 'media', {}, { okText: 'The media is present and verified.', after: refreshMedia });
  });
  $('#mFolder', P.media).addEventListener('click', () => api.openFolder('media'));
  const serverMedia = $('[data-media="server"]', P.media);
  MV.server(P.media, 'idle');
  $('#serverMakeDc', serverMedia).addEventListener('click', openDc);

  // Golden images: built on GitHub's free public runners, published only as ciphertext that this PC's
  // own key opens. Everything goes through the GitHub CLI; the private key never leaves this PC.
  const golden = P.media;
  const goldenHash = $('#goldenCheckHashes', golden);
  goldenHash.checked = localStorage.getItem('mvl.golden.checkHashes') !== 'off';
  const hashNote = () => { $('#goldenHashNote', golden).textContent = goldenHash.checked ? 'Every downloaded part is checked against its published SHA-256.' : 'Download hashes are not checked. Each part is still authenticated when it is decrypted, so a changed part is still refused.'; };
  goldenHash.addEventListener('change', () => { localStorage.setItem('mvl.golden.checkHashes', goldenHash.checked ? 'on' : 'off'); hashNote(); });
  hashNote();
  const goldenFollowing = new Set();
  async function refreshGolden() {
    const r = await cli('golden-status', {});
    const st = $('#goldenStatus', golden);
    const setup = r.ok && r.data && r.data.setup;
    const registered = !!(setup && typeof setup.repo === 'string' && REPO_RE.test(setup.repo));
    const ready = registered && setup.builderProtocol === 2 && setup.guestSetup === 'per-run';
    st.replaceChildren();
    if (registered) {
      const name = document.createElement('code'); name.dataset.vocabSkip = ''; name.textContent = setup.repo;
      st.append(name, ' ');
      $('#goldenRepo', golden).value = setup.repo.split('/')[1];
    }
    const message = document.createElement('span');
    message.textContent = !r.ok ? 'Builder status unavailable. Refresh builder status to retry.' : !registered ?
      'Register a repository with Set up golden image builds.' : ready ?
      'Builder protocol 2 is ready. Guest setup runs separately for each build.' :
      'Refresh the registered repository with Set up golden image builds before starting another build.';
    st.append(message);
    MV.golden(P.media, { ok: !!r.ok, registered, ready, setup: registered ? setup : null });
    for (const id of ['#goldenBuild', '#goldenBuildCm', '#goldenBuildEx']) $(id, golden).disabled = !ready;
    for (const id of ['#goldenDownload', '#goldenDownloadCm', '#goldenDownloadEx']) $(id, golden).disabled = !registered;
    if (!registered) return;
    // A build keeps running on GitHub while this app is closed or the PC restarts. When the app finds
    // one it is not following yet (it opened again, or the follow stopped), it picks it back up.
    const builds = setup.builds || {};
    for (const kind of Object.keys(builds)) {
      if (!/^(test|configmgr|exchange)$/.test(kind) || goldenFollowing.has(kind)) continue;
      goldenFollowing.add(kind);
      const label = kind === 'configmgr' ? 'the Configuration Manager' : kind === 'exchange' ? 'the Exchange' : 'the test';
      startJob(`Follow ${label} golden image build on GitHub (picked up again)`, 'golden-follow', { kind }, {
        okText: `The ${kind === 'configmgr' ? 'Configuration Manager' : kind === 'exchange' ? 'Exchange' : 'test'} golden image build finished on GitHub.`,
        after: () => { goldenFollowing.delete(kind); refreshGolden(); }
      });
    }
  }
  for (const id of ['#goldenBuild','#goldenBuildCm','#goldenBuildEx','#goldenDownload','#goldenDownloadCm','#goldenDownloadEx']) $(id,golden).disabled = true;
  $('#goldenRefresh', golden).addEventListener('click', () => { refreshGolden(); REPORTS.forEach(([kind]) => refreshReport(kind)); });
  $('#goldenSetup', golden).addEventListener('click', async () => {
    const repo = $('#goldenRepo', golden).value.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(repo)) { toast('The repository name may hold letters, digits, dots, hyphens and underscores.', 'error'); return; }
    if (!(await confirmSheet({ title: 'Set up golden image builds?', body: "The GitHub CLI creates or refreshes this public builder repository with protocol 2 and this PC's public encryption key.", detail: repo, label: 'Set up' }))) return;
    const params = { repo };
    startJob('Set up golden image builds', 'golden-setup', params, { okText: 'Golden image builds are set up.', after: refreshGolden });
  });
  $('#goldenBuild', golden).addEventListener('click', () => {
    startJob('Build a test golden image on GitHub', 'golden-build', { kind: 'test' }, { okText: 'The test golden image was built and published as ciphertext.' });
  });
  $('#goldenDownload', golden).addEventListener('click', () => {
    startJob('Download and check the test golden image', 'golden-download', { kind: 'test', skipHashes: !goldenHash.checked }, { okText: 'The test golden image decrypted on this PC and matched byte for byte.' });
  });
  $('#goldenBuildCm', golden).addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Build the Configuration Manager image?', body: 'GitHub\'s runner downloads Windows Server 2025 (evaluation), SQL Server 2022 Developer, the Windows ADK and Configuration Manager from Microsoft, installs them using a temporary credential generated for this build, generalizes the result and publishes it encrypted to this PC\'s key. It takes two to four hours and can be left running.', label: 'Build' }))) return;
    goldenFollowing.add('configmgr');
    startJob('Build the Configuration Manager golden image on GitHub (2 to 4 hours)', 'golden-build', { kind: 'configmgr' }, { okText: 'The Configuration Manager golden image was built and published as ciphertext.', after: () => { goldenFollowing.delete('configmgr'); refreshGolden(); } });
  });
  $('#goldenDownloadCm', golden).addEventListener('click', () => {
    startJob('Download the Configuration Manager golden image', 'golden-download', { kind: 'configmgr', skipHashes: !goldenHash.checked }, { okText: 'The Configuration Manager golden image is on this PC and matches its build.' });
  });
  $('#goldenBuildEx', golden).addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Build the Exchange image?', body: 'GitHub\'s runner downloads Windows Server 2025 (evaluation) and Exchange Server from Microsoft, installs Windows with a temporary credential generated for this build, applies updates and prepares Exchange, generalizes the result and publishes it encrypted to this PC\'s key. It takes two to four hours and can be left running.', label: 'Build' }))) return;
    goldenFollowing.add('exchange');
    startJob('Build the Exchange golden image on GitHub (2 to 4 hours)', 'golden-build', { kind: 'exchange' }, { okText: 'The Exchange golden image was built and published as ciphertext.', after: () => { goldenFollowing.delete('exchange'); refreshGolden(); } });
  });
  $('#goldenDownloadEx', golden).addEventListener('click', () => {
    startJob('Download the Exchange golden image', 'golden-download', { kind: 'exchange', skipHashes: !goldenHash.checked }, { okText: 'The Exchange golden image is on this PC and matches its build.' });
  });
  // ---- build reports ----
  const REPORTS = [['configmgr', 'Configuration Manager'], ['exchange', 'Exchange Server'], ['test', 'Test image']];
  const reportBox = $('#goldenReports', golden);
  reportBox.innerHTML = REPORTS.map(([k, n]) => `<div class="card mg-rep" data-rep="${k}"><strong>${n}</strong><p class="small" role="status" data-state style="margin:0">Checking…</p><div class="row" data-link hidden><code data-url style="overflow-wrap:anywhere"></code><button type="button" class="btn primary" data-go="open">Open on this PC</button><button type="button" class="btn" data-go="copy">Copy this PC’s loopback link</button></div><div class="row" data-acts><button type="button" class="btn" data-go="stop" hidden>Stop</button><button type="button" class="btn cyan" data-go="host">Host on this PC only</button><button type="button" class="btn" data-go="desktop">Open the desktop report</button><button type="button" class="btn" data-go="get">Download the newest report</button></div></div>`).join('');
  async function refreshReport(kind) {
    const el = reportBox.querySelector(`[data-rep="${kind}"]`); const r = await cli('golden-report', { kind, what: 'status' });
    const d = (r.ok && r.data) || {};
    const safeUrl = typeof d.url === 'string' && /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/$/.exec(d.url);
    const local = !!(d.running && safeUrl && Number(safeUrl[1]) <= 65535);
    const state = $('[data-state]', el);
    state.replaceChildren();
    if (/^\d{1,20}$/.test(String(d.runId || ''))) { const run = document.createElement('code'); run.textContent = String(d.runId); state.append(run, ' '); }
    const message = document.createElement('span');
    message.textContent = !r.ok ? 'Could not read the report state.' : local ? 'Hosted on loopback on this PC.' :
      d.running ? 'The reported address is not a supported loopback address.' : d.downloaded ? 'Downloaded on this PC.' : 'Not downloaded yet.';
    state.append(message);
    $('[data-go="stop"]', el).hidden = !d.running;
    $('[data-link]', el).hidden = !local; $('[data-url]', el).textContent = local ? d.url : ''; $('[data-go="host"]', el).hidden = !!d.running;

  }
  reportBox.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    const el = b.closest('[data-rep]'), kind = el.dataset.rep, name = REPORTS.find((x) => x[0] === kind)[1], what = b.dataset.go, url = $('[data-url]', el).textContent;
    if ((what === 'open' || what === 'copy') && !url) return;
    if (what === 'open') { if (!(await api.openReport(url))) toast('The link could not be opened.', 'error'); return; }
    if (what === 'copy') { await api.copy(url); toast('Link copied'); return; }
    const label = { host: 'Host the report of ', stop: 'Stop the report of ', desktop: 'Open the desktop report of ', get: 'Download the report of ' }[what] + name;
    b.disabled = true;
    await startJob(label, 'golden-report', { kind, what }, { okText: { host: 'The report is hosted on loopback on this PC.', stop: 'The report is stopped.', desktop: 'The desktop report is open.', get: 'The report is on this PC.' }[what], after: () => refreshReport(kind) });
    b.disabled = false;
  });
  REPORTS.forEach(([k]) => refreshReport(k));
  async function wording(clear) {
    const result = await api.reportWording(clear, window.MVLI18n?.mode() || 'en');
    if (result.cancelled) return;
    if (!result.ok) { toast(result.unavailable ? 'Update the manager to use the local report wording backend.' : 'Could not update the local report wording.', 'error'); return; }
    toast(clear ? 'Original wording will be used the next time the private desktop report opens.' :
      'Local wording will be used the next time the private desktop report opens.', 'success');
  }
  $('#goldenWordsClear', golden).onclick = () => wording(true);
  $('#goldenWords', golden).onclick = () => wording(false);
  $('#goldenOpenFiles', golden).addEventListener('click', async () => {
    const picked = await api.pickFolder(); if (!picked) return;
    const r = await api.goldenFolder(picked);
    if (!r || !r.kind) { toast((r && r.error) || 'That folder does not hold a downloaded golden image.', 'error'); return; }
    startJob(`Open the downloaded ${r.kind} image`, 'golden-open', { kind: r.kind, from: picked }, { okText: 'The image is on this PC and matches its build.', after: refreshGolden });
  });
  MV.golden(P.media, null);
  MV.watch(P.media, actBox, renderMedia);
  refreshGolden();
  const serverMediaButton = $('#serverMediaChoose', serverMedia);
  serverMediaButton.addEventListener('click', async () => {
    const status = $('#serverMediaStatus', serverMedia);
    const editions = $('#serverMediaEditions', serverMedia);
    serverMediaButton.disabled = true;
    editions.replaceChildren();
    status.textContent = 'Choose a local ISO to inspect.';
    MV.server(P.media, 'busy');
    try {
      const result = await api.selectServerMedia();
      if (result.cancelled) { status.textContent = 'Media selection canceled.'; MV.server(P.media, { cancelled: true }); return; }
      if (!result.ok || !result.data?.editions?.length) {
        status.textContent = result.error || 'Media inspection returned no supported editions.';
        MV.server(P.media, { error: true });
        return;
      }
      const media = result.data;
      editions.innerHTML = media.editions.map((edition) =>
        `<div class="mg-file"><span class="mg-fn">${esc(edition.name)}</span><span class="mg-fh">${esc(edition.installation)} · Image ${esc(edition.index)}</span></div>`
      ).join('');
      status.textContent = `Verified ${media.path.split('\\').pop()}. SHA-256 ${media.sha256}`;
      MV.server(P.media, { ok: true, path: media.path, sha256: media.sha256 });
    } catch (error) {
      status.textContent = error.message || 'Server media inspection could not start.';
      MV.server(P.media, { error: true });
    } finally {
      serverMediaButton.disabled = false;
    }
  });

  // ---------- Build and Docs ----------
  P.build.innerHTML = '<div id="bayRoot"></div>';
  pageHead('build', 'Build', 'Fresh-host builds');
  MvlBuildPanel.mount($('#bayRoot', P.build), window.mvlBuild);
  P.docs.innerHTML = '<div id="docRoot"></div>';
  pageHead('docs', 'Docs', 'Read the docs');
  MvlDocsReader.mount($('#docRoot', P.docs), window.mvlDocs);

  // ---------- Settings ----------
  P.settings.innerHTML = `<div class="cols"><section class="card" data-sec-icon="folder_managed"><span class="eyebrow">State</span><label class="field">State root (machines, runs, media)<input id="sRoot" class="mono" autocomplete="off" spellcheck="false" data-path-kind="folder"></label><p class="small" id="sResolved"></p><div class="row"><button type="button" class="btn tonal sm" id="sBrowse">Browse…</button><button type="button" class="btn primary sm" id="sApply">Apply state root</button><button type="button" class="btn sm" id="sFolder">Open it</button></div><p class="small">Leave it empty to use MVL_HOME or %LOCALAPPDATA%\\MaterialVmLabs. Applying reloads the machine list.</p><div class="errbox" id="sErr" hidden></div></section>
<section class="card" data-sec-icon="add_box"><span class="eyebrow">New machines</span><div class="seg" role="group" aria-label="Default network" id="sNet">${NETS.map(([n, l]) => `<button type="button" data-n="${n}" aria-pressed="false">${l}</button>`).join('')}</div><p class="small">The network mode the Create sheet starts with. Bridged exposes the guest on your LAN.</p></section>
<section class="card" data-sec-icon="palette"><span class="eyebrow">Appearance</span><div id="sAppearance"></div></section>
<section class="card" id="sLang" data-sec-icon="translate"></section>
<section class="card" id="sPersonal" data-sec-icon="person"><span class="eyebrow">Personal</span></section>
<section class="card" id="sVocab" data-sec-icon="dictionary"></section>
<section class="card" id="sMotionEditor" data-sec-icon="animation"></section>
<section class="card" data-sec-icon="notifications"><span class="eyebrow">Notifications and sounds</span><div id="sNotify"></div></section>
<section class="card" id="sFunny" data-sec-icon="mood"></section><section class="card" data-sec-icon="bakery_dining"><span class="eyebrow">Dim sum</span><div id="sDimsum"></div></section><section class="card" id="sNarrator" data-sec-icon="record_voice_over"></section>
<section class="card" data-sec-icon="checklist"><span class="eyebrow">Setup</span><p class="small" id="sSetupState"></p><div class="row"><button type="button" class="btn sm" id="sSetup">Run setup again</button></div></section>
<section class="card" data-sec-icon="tab"><span class="eyebrow">Tabs and panels</span><p class="small">Closed tabs stay closed until you reopen them from New tab or Open every tab. The running operations panel remembers where you put it.</p><div class="row"><button type="button" class="btn sm" id="sTabsAll">Open every tab</button><button type="button" class="btn sm" id="sTabsNew">New tab</button><button type="button" class="btn sm" id="sTabsBulk">Close tabs in bulk</button><button type="button" class="btn sm" id="sPanelReset">Reset the running operations panel</button></div></section>
<section class="card" data-sec-icon="history"><span class="eyebrow">History and exports</span><p class="small">Every settings change is kept on this device with undo, redo and restore. Export your settings in JSON, YAML, TOML and more, and import them again.</p><div class="row"><button type="button" class="btn sm" id="sHistory">Settings history</button><button type="button" class="btn sm" id="sExport">Export settings</button></div></section>
<section class="card" data-sec-icon="info"><span class="eyebrow">About</span><dl class="kv" id="sAbout"></dl><div class="row"><button type="button" class="btn sm" id="sChangelog">Changelog</button></div></section></div>`;
  pageHead('settings', 'Settings', 'Settings', null, () => window.MVLHistory && window.MVLHistory.exportSettings());
  // SettingsGlass: a section index beside the cards. Each entry scrolls to its card and moves focus
  // there; every card stays on the page, so search, the palette and guidance still find them.
  // UglyFixes board, spots 1 and 6: every entry has an icon; the section in view is a tonal pill with
  // a filled icon that follows the scroll position (aria-current); arrow keys, Home and End move
  // between entries; a card with nothing in it (a module that is not loaded) is not shown at all.
  const setCols = $('.cols', P.settings), setLayout = document.createElement('div'), setIndex = document.createElement('nav');
  setLayout.className = 'set-layout'; setIndex.className = 'set-index'; setIndex.setAttribute('aria-label', 'Settings sections');
  setCols.classList.add('set-cards'); setCols.before(setLayout); setLayout.append(setIndex, setCols);
  let setIndexTimer = 0, setSpyLock = 0, setCurrent = '';
  const setSections = () => [...setCols.querySelectorAll(':scope > section, :scope > .gd-wrap > section')];
  // Hides only cards this code found empty, and shows them again once something is put in them.
  function hideEmptyCards() {
    for (const sec of setSections()) {
      const empty = !sec.children.length && !sec.textContent.trim();
      if (empty && !sec.hidden) { sec.hidden = true; sec.dataset.emptyHidden = ''; }
      else if (!empty && sec.dataset.emptyHidden != null) { sec.hidden = false; delete sec.dataset.emptyHidden; }
    }
  }
  function renderSetIndex() {
    hideEmptyCards();
    const secs = setSections().filter((x) => !x.hidden);
    const items = secs.map((sec, i) => {
      const h = sec.querySelector('h2, h3, .eyebrow, legend'); const t = (h && h.textContent.trim()) || sec.getAttribute('aria-label');
      if (!sec.dataset.setIdx) sec.dataset.setIdx = 'n' + i + Math.random().toString(36).slice(2, 5);
      if (!sec.dataset.secIcon && sec.classList.contains('data-locations')) sec.dataset.secIcon = 'storage';
      return t ? [sec.dataset.setIdx, t, /^[a-z0-9_]+$/.test(sec.dataset.secIcon || '') ? sec.dataset.secIcon : 'tune'] : null;
    }).filter(Boolean);
    const sig = JSON.stringify(items); if (setIndex.dataset.sig === sig) return; setIndex.dataset.sig = sig;
    const hadFocus = setIndex.contains(document.activeElement) ? document.activeElement.dataset.setJump : '';
    setIndex.innerHTML = items.map(([id, t, ic]) => `<button type="button" data-set-jump="${esc(id)}">${icon(ic)}<span class="si-t">${esc(t)}</span></button>`).join('');
    if (!items.some(([id]) => id === setCurrent)) setCurrent = items.length ? items[0][0] : '';
    markSetCurrent(false);
    if (hadFocus) setIndex.querySelector(`[data-set-jump="${CSS.escape(hadFocus)}"]`)?.focus();
    observeSetSections();
  }
  function markSetCurrent(reveal) {
    let cur = null;
    for (const x of setIndex.querySelectorAll('[data-set-jump]')) {
      if (x.dataset.setJump === setCurrent) { x.setAttribute('aria-current', 'true'); cur = x; } else x.removeAttribute('aria-current');
    }
    // In the phone layout the index is a sideways strip: keep the current entry in view without moving the page.
    if (reveal && cur && setIndex.scrollWidth > setIndex.clientWidth + 1) {
      const left = cur.offsetLeft - (setIndex.clientWidth - cur.offsetWidth) / 2;
      setIndex.scrollTo({ left: Math.max(0, left), behavior: document.documentElement.dataset.motion === 'off' ? 'auto' : 'smooth' });
    }
  }
  // Scroll-spy: the current section is the first visible one whose top has passed the upper third of
  // the window, or the first one showing when none has.
  let setSpy = null;
  const setSeen = new Map();
  function observeSetSections() {
    if (typeof IntersectionObserver === 'undefined') return;
    if (!setSpy) setSpy = new IntersectionObserver((entries) => {
      for (const en of entries) setSeen.set(en.target, en.isIntersecting);
      if (Date.now() < setSpyLock) return;
      const vis = setSections().filter((x) => !x.hidden && setSeen.get(x));
      if (!vis.length) return;
      const id = vis[0].dataset.setIdx;
      if (id && id !== setCurrent) { setCurrent = id; markSetCurrent(true); }
    }, { rootMargin: '-15% 0px -55% 0px', threshold: 0 });
    setSpy.disconnect(); setSeen.clear();
    for (const sec of setSections()) if (!sec.hidden) setSpy.observe(sec);
  }
  new MutationObserver(() => { clearTimeout(setIndexTimer); setIndexTimer = setTimeout(renderSetIndex, 120); }).observe(setCols, { childList: true, subtree: true, characterData: true });
  setIndex.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set-jump]'); if (!b) return;
    const sec = setCols.querySelector(`[data-set-idx="${CSS.escape(b.dataset.setJump)}"]`); if (!sec) return;
    const still = document.documentElement.dataset.motion === 'off' || document.documentElement.dataset.reduceMotion === 'true';
    setCurrent = b.dataset.setJump; markSetCurrent(true); setSpyLock = Date.now() + (still ? 150 : 900);
    sec.tabIndex = -1; sec.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }); sec.focus({ preventScroll: true });
  });
  setIndex.addEventListener('keydown', (e) => {
    const all = [...setIndex.querySelectorAll('[data-set-jump]')]; const i = all.indexOf(document.activeElement);
    if (i < 0) return;
    const next = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
    if (next == null) return;
    e.preventDefault(); all[(next + all.length) % all.length].focus();
  });
  setTimeout(renderSetIndex, 0);
  function renderSettings() {
    const s = state.settings; if (!s) return;
    $('#sRoot', P.settings).value = s.stateRoot || '';
    $('#sRoot', P.settings).placeholder = s.resolvedRoot || '';
    $('#sResolved', P.settings).textContent = 'Currently using ' + s.resolvedRoot;
    for (const b of $('#sNet', P.settings).querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.n === s.defaultNet));
    $('#sAbout', P.settings).innerHTML = [['CLI source', s.repo || 'none'], ['Fonts', 'Roboto Flex and Roboto Mono (SIL OFL), bundled'], ['Network use', 'none by the app; the CLI fetches media and dependencies only when you ask']].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  }
  async function saveSettings(patch) {
    state.settings = await api.setSettings(patch); state.settings.repo = (await api.settings()).repo; renderSettings();
    window.MVL.setTheme(state.settings.theme || 'system'); window.MVL.setReduceMotion(!!state.settings.reduceMotion);
    if (window.MVLHistory) window.MVLHistory.check();
  }
  $('#sApply', P.settings).addEventListener('click', async () => {
    const v = $('#sRoot', P.settings).value.trim(), err = $('#sErr', P.settings);
    if (/[<>|"*?]/.test(v) || v.length > 400) { err.hidden = false; err.textContent = 'That path has characters a Windows folder cannot contain.'; return; }
    err.hidden = true; await saveSettings({ stateRoot: v }); toast('State root applied'); reloadAll();
  });
  $('#sFolder', P.settings).addEventListener('click', () => api.openFolder('root'));
  // Browse fills the box only; Apply state root still checks the folder and applies it.
  $('#sBrowse', P.settings).addEventListener('click', async () => {
    const inp = $('#sRoot', P.settings);
    const picked = await window.MVLPickFolder({ title: 'Choose the state root folder', defaultPath: inp.value.trim() || inp.placeholder || '' });
    if (picked) { inp.value = picked; inp.focus(); }
  });
  $('#sNet', P.settings).addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) saveSettings({ defaultNet: b.dataset.n }); });
  if (window.MVLDataLocations) $('#sAppearance', P.settings).closest('section').after(window.MVLDataLocations.control());
  $('#sAppearance', P.settings).append(window.MVL.appearanceControls((p) => { if ('theme' in p || 'reduceMotion' in p) saveSettings(p); }));
  $('#sVocab', P.settings).append(window.MVLVocab.control());
  if (window.MVLI18n) $('#sLang', P.settings).append(window.MVLI18n.control());
  // Personalization controls load with the Tools files, so they mount once those have arrived.
  (function mountPersonal(tries) {
    const P1 = window.MVLPersonal;
    if (!P1) { if (tries < 40) setTimeout(() => mountPersonal(tries + 1), 150); return; }
    const box = $('#sPersonal', P.settings);
    for (const k of ['school', 'displayName', 'adhd', 'schedule', 'appearance', 'color', 'logo']) { const m = P1[k]; if (m && m.control) { try { box.append(m.control()); } catch (e) { /* a control that fails to build never blocks Settings */ } } }
  })(0);
  if (window.MVLMotion) $('#sMotionEditor', P.settings).append(window.MVLMotion.editor());
  if (window.MVLNotify) $('#sNotify', P.settings).append(window.MVLNotify.control());
  if (window.MVLFunny) $('#sFunny', P.settings).append(window.MVLFunny.control());
  if (window.MVLDimsum) $('#sDimsum', P.settings).append(window.MVLDimsum.control());
  if (window.MVLNarrator) $('#sNarrator', P.settings).append(window.MVLNarrator.control());

  // ---------- self-hosted runners: the hosting assist (renderer/manager/runner.js) ----------
  gh = window.MVLRunner.create({ state, $, esc, makeSearch, toast, api, key, panel: P.runner, openCreate, confirmSheet, startJob, refreshMachines });
  const runHide = hideableSearch('runners-search', 'runner', gh.dutySearch);
  runHide.mount(pageHead('runner', 'Runners', 'Host a self-hosted runner for a private repository', runHide.el));

  // Context menu items for a machine card: the same actions as its buttons, with their shortcuts.
  if (window.MVLContext) window.MVLContext.register('.mcard', (card) => {
    const btn = (re) => [...card.querySelectorAll('button')].find((b) => re.test(b.textContent) && !b.disabled);
    // The first three are the menu's quick buttons (MenusNotify and QuickActions boards).
    return [[/^Open$/, 'Open the machine', 'Enter', 'open_in_new', 'Open'], [/Remote Desktop/, 'Remote Desktop', 'Ctrl+R', 'desktop_windows', 'RDP'], [/^Start$/, 'Start', 'Ctrl+Shift+S', 'play_arrow', 'Start'], [/^Stop$/, 'Stop', 'Ctrl+Shift+S', 'stop_circle', 'Stop'], [/^Reset$/, 'Reset to baseline', 'Ctrl+Shift+R', 'restart_alt'], [/Fresh build/, 'Fresh build', 'Ctrl+B', 'rocket_launch']]
      .map(([re, label, shortcut, icon, short]) => { const b = btn(re); return b ? { label, shortcut, icon, quick: !!short, short, run: () => b.click() } : null; }).filter(Boolean);
  });
  document.addEventListener('keydown', (e) => {
    const card = document.activeElement && document.activeElement.closest && document.activeElement.closest('.mcard'); if (!card || !e.ctrlKey) return;
    const click = (re) => { const b = [...card.querySelectorAll('button')].find((x) => re.test(x.textContent) && !x.disabled); if (b) { e.preventDefault(); b.click(); } };
    if (!e.shiftKey && (e.key === 'r' || e.key === 'R')) click(/Remote Desktop/);
    else if (e.shiftKey && (e.key === 'S' || e.key === 's')) click(/^(Start|Stop)$/);
    else if (e.shiftKey && (e.key === 'R' || e.key === 'r')) click(/^Reset$/);
    else if (!e.shiftKey && (e.key === 'b' || e.key === 'B')) click(/Fresh build/);
  });

  // ---------- exports, bulk actions and settings history ----------
  if (window.MVLManagerP1) {
    p1 = window.MVLManagerP1.create({
      state, P, esc, key, plan, shareOf, ownerOf, OWNERS, REPO_RE, isLinux, receiptsFor, receiptText, visibleMachines, startJob, closeMachineTab, closeTab, openMachine, selectTab, tabItems, saveSettings, reloadAll,
      machineSearch: () => machineSearch, recSearch: () => recSearch, refreshReceipts: () => refreshReceipts()
    });
    $('#sTabsBulk', P.settings).addEventListener('click', p1.closeTabsDialog);
  } else $('#sTabsBulk', P.settings).hidden = true;
  $('#sHistory', P.settings).addEventListener('click', () => { if (window.MVLHistory) window.MVLHistory.open(); else toast('The settings history is not loaded in this build.', 'error'); });
  $('#sExport', P.settings).addEventListener('click', () => { if (window.MVLHistory) window.MVLHistory.exportSettings(); else toast('Settings export is not loaded in this build.', 'error'); });
  $('#sChangelog', P.settings).addEventListener('click', () => { if (window.MVLChangelog) window.MVLChangelog.open(); else toast('The changelog viewer is not loaded in this build.', 'error'); });

  // ---------- first-run setup ----------
  // Every step runs the same real call the rest of the manager uses and shows what it returned.
  const hvName = (d) => (d && (d.kind === 'vmware' ? 'VMware' : d.kind === 'virtualbox' ? 'VirtualBox' : d.kind)) || 'hypervisor';
  const setup = window.MVLOnboarding.create({
    id: 'manager', app: 'Material VM Labs', subtitle: 'First-run setup', finishLabel: 'Open the workspace',
    skipHint: (st) => `Skipped. You can do this later from ${st.id === 'media' ? 'Media' : 'Machines, Create machine'}.`,
    steps: [
      { id: 'welcome', label: 'Welcome', note: 'What it does', info: true, title: 'Throwaway machines for honest proof',
        intro: 'Material VM Labs creates clean Windows 11, Ubuntu and Debian machines on this PC, so you can prove a repository builds and installs on a fresh host, test installers, and host self-hosted runners for private repositories.',
        render(body) { body.innerHTML = '<div class="onb-tiles"><div class="onb-tile"><span class="onb-ticon t1">' + window.MVLIcon.html('computer', { fill: true }) + '</span><strong>Machines</strong><span class="small">Unattended install to a clean baseline, Remote Desktop or SSH ready.</span></div><div class="onb-tile"><span class="onb-ticon t2">' + window.MVLIcon.html('verified', { fill: true }) + '</span><strong>Fresh builds</strong><span class="small">One exact commit, entrypoints run silently, a receipt bound to it.</span></div><div class="onb-tile"><span class="onb-ticon t3">' + window.MVLIcon.html('directions_run', { fill: true }) + '</span><strong>Runners</strong><span class="small">Self-hosted runners for private repositories only.</span></div></div><p class="small" style="margin:0">A few minutes. Optional steps can be skipped and done later. Close this at any time with Save and finish later; it picks up where you stopped.</p>'; } },
      { id: 'hv', label: 'Hypervisor', note: 'Required check', title: 'Check the hypervisor',
        intro: 'VMware Workstation is used first. VirtualBox is the fallback, and the one used for a required TPM.',
        render(body, ctx) {
          body.innerHTML = '<div class="onb-rows" data-rows></div><div class="row"><button type="button" class="btn" data-check>Check this PC</button></div>';
          const rows = $('[data-rows]', body), btn = $('[data-check]', body);
          const draw = () => {
            const d = ctx.data;
            if (!d.a) { rows.innerHTML = '<div><span class="small">Not checked yet. Checking asks vmrun and VBoxManage on this PC.</span></div>'; return; }
            const line = (r, what) => `<div><span class="pill ${r.ok ? 'lime' : 'red'}">${r.ok ? 'Found' : 'Not usable'}</span><span class="grow"><strong>${esc(what)}</strong><br><span class="small">${esc(r.ok ? (r.data && r.data.reason) || 'Answers normally.' : r.error || 'No answer')}</span></span></div>`;
            rows.innerHTML = line(d.a, d.a.ok ? `${hvName(d.a.data)} ${String((d.a.data && d.a.data.version) || '').split(' ')[0]}` : 'Default hypervisor') + line(d.b, d.b.ok ? `VirtualBox ${String((d.b.data && d.b.data.version) || '').split(' ')[0]}` : 'VirtualBox');
          };
          const run = async () => {
            btn.disabled = true; btn.textContent = 'Checking...'; ctx.setResult('run', 'Asking vmrun and VBoxManage on this PC...');
            rows.innerHTML = '<div><span class="pill cyan">Checking</span><span class="grow small">Asking vmrun and VBoxManage...</span></div>';
            let a, b;
            try { [a, b] = await loadHv(); } catch (e) { a = { ok: false, error: e.message || String(e) }; b = { ok: false, error: 'not checked' }; }
            ctx.data.a = { ok: !!a.ok, data: a.data || null, error: a.error || '' }; ctx.data.b = { ok: !!b.ok, data: b.data || null, error: b.error || '' }; ctx.save();
            if (!btn.isConnected) { ctx.setResult(a.ok ? 'ok' : 'fail', a.ok ? `${hvName(a.data)} answers. New machines use it.` : 'No usable hypervisor: ' + (a.error || 'unknown')); return; }
            btn.disabled = false; btn.textContent = 'Check again'; draw();
            ctx.setResult(a.ok ? 'ok' : 'fail', a.ok ? `${hvName(a.data)} ${String((a.data && a.data.version) || '').split(' ')[0]} answers. New machines use it.` : 'No usable hypervisor: ' + (a.error || 'unknown') + '. Install VMware Workstation or VirtualBox, then check again. You can continue, but machines cannot be created until this passes.');
          };
          btn.addEventListener('click', run);
          draw();
          if (ctx.data.a) btn.textContent = 'Check again';
          if (!ctx.result || ctx.result.status === 'stale') run();
        } },
      { id: 'root', label: 'State folder', note: 'Where machines live', title: 'Choose the state folder',
        intro: 'Machines, run receipts and media are kept here. Leave it empty to use MVL_HOME or the default folder in your local app data.',
        render(body, ctx) {
          const s = state.settings || {};
          body.innerHTML = `<label class="field">State root (machines, runs, media)<input data-root class="mono" autocomplete="off" spellcheck="false" data-path-kind="folder"></label><div class="row"><button type="button" class="btn tonal sm" data-browse>Browse…</button></div><p class="small" data-now></p><div class="errbox" data-err hidden></div>`;
          const inp = $('[data-root]', body);
          inp.value = ctx.data.value != null ? ctx.data.value : (s.stateRoot || ''); inp.placeholder = s.resolvedRoot || '';
          $('[data-now]', body).textContent = 'Currently using ' + (s.resolvedRoot || 'the default folder') + '. Next applies your choice.';
          inp.addEventListener('input', () => { ctx.data.value = inp.value; ctx.save(); });
          $('[data-browse]', body).addEventListener('click', async () => { const picked = await window.MVLPickFolder({ title: 'Choose the state root folder', defaultPath: inp.value.trim() || s.resolvedRoot || '' }); if (picked) { inp.value = picked; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); } });
          ctx.el = body;
        },
        async onNext(ctx) {
          const body = ctx.el; const inp = body && $('[data-root]', body); const err = body && $('[data-err]', body);
          const v = inp ? inp.value.trim() : String(ctx.data.value || '').trim();
          if (/[<>|"*?]/.test(v) || v.length > 400) { if (err) { err.hidden = false; err.textContent = 'That path has characters a Windows folder cannot contain.'; } ctx.setResult('fail', 'Not applied: that path has characters a Windows folder cannot contain.'); return false; }
          if (err) err.hidden = true;
          const changed = v !== ((state.settings && state.settings.stateRoot) || '');
          if (changed) { await saveSettings({ stateRoot: v }); reloadAll(); }
          ctx.setResult('ok', (changed ? 'Applied. Using ' : 'Kept. Using ') + ((state.settings && state.settings.resolvedRoot) || v || 'the default folder'));
          return true;
        } },
      { id: 'net', label: 'Network', note: 'Default for new machines', title: 'Choose the default network',
        intro: 'The network mode the Create sheet starts with. You can still pick another one for each machine.',
        render(body, ctx) {
          const cur = ctx.data.net || (state.settings && state.settings.defaultNet) || 'nat';
          ctx.data.net = cur;
          body.innerHTML = `<div class="seg" role="group" aria-label="Default network">${NETS.map(([n, l]) => `<button type="button" data-n="${n}" aria-pressed="${n === cur}">${l}</button>`).join('')}</div><p class="small" data-help style="margin:0"></p>`;
          const help = () => { $('[data-help]', body).textContent = NET_HELP[ctx.data.net] + (ctx.data.net === 'bridged' ? ' Bridged exposes the guest on your LAN.' : ''); };
          body.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (!b) return; ctx.data.net = b.dataset.n; ctx.save(); for (const x of body.querySelectorAll('[data-n]')) x.setAttribute('aria-pressed', String(x === b)); help(); });
          help();
        },
        async onNext(ctx) {
          const want = ctx.data.net || 'nat';
          await saveSettings({ defaultNet: want });
          const got = state.settings && state.settings.defaultNet;
          if (got !== want) { ctx.setResult('fail', `The setting did not save: the manager still reports ${got || 'nothing'}.`); return false; }
          ctx.setResult('ok', `Saved. New machines start on ${(NETS.find((x) => x[0] === got) || [got, got])[1]}.`);
          return true;
        } },
      { id: 'media', label: 'Windows media', optional: true, title: 'Get the Windows media',
        async precheck(ctx) {
          if (!state.media) await refreshMedia();
          const n = ((state.media && state.media.receipts) || []).length;
          if (n && (!ctx.result || !['ok', 'run'].includes(ctx.result.status))) ctx.setResult('ok', `Already verified: ${n} file${n === 1 ? '' : 's'} in ${state.media.dir || 'the media folder'}.`);
        },
        intro: 'The official Windows 11 Enterprise evaluation ISO from Microsoft, several GB, checked with SHA-256. Optional now: the first Windows machine downloads it anyway.',
        render(body, ctx) {
          body.innerHTML = '<div class="onb-rows" data-have></div><div class="row"><button type="button" class="btn cyan" data-go>Download and verify now</button></div><p class="small" style="margin:0">This runs mvl media. If the media is already on disk it is only verified. The live output appears in the running operations panel.</p>';
          const have = $('[data-have]', body), btn = $('[data-go]', body);
          const draw = () => {
            const m = state.media;
            if (!m) { have.innerHTML = '<div><span class="small">Reading the media folder...</span></div>'; return; }
            const n = (m.receipts || []).length, f = (m.files || []).length;
            have.innerHTML = `<div><span class="pill ${n ? 'lime' : 'amber'}">${n ? 'Verified before' : 'None yet'}</span><span class="grow small">${n ? esc(n + ' verified file' + (n === 1 ? '' : 's') + ' in ' + (m.dir || 'the media folder')) : esc('No verified media in ' + (m.dir || 'the media folder') + (f ? ' (' + f + ' file' + (f === 1 ? '' : 's') + ' present, not verified)' : ''))}</span></div>`;
            // Media verified on an earlier run already satisfies this step; say so in the review.
            const cur = ctx.result;
            if (n && (!cur || !['ok', 'run'].includes(cur.status))) ctx.setResult('ok', `Already verified: ${n} file${n === 1 ? '' : 's'} in ${m.dir || 'the media folder'}.`);
          };
          if (!state.media) refreshMedia().then(() => { if (have.isConnected) draw(); });
          draw();
          const r = ctx.result; if (r && r.status === 'run') btn.disabled = true; if (r && (r.status === 'fail' || r.status === 'stale')) btn.textContent = 'Try again';
          btn.addEventListener('click', () => {
            btn.disabled = true;
            ctx.setResult('run', 'Checking the media. The live output is in the running operations panel; you can keep going.');
            startJob('Check the evaluation media', 'media', {}, { okText: 'The media is present and verified.', after: refreshMedia }).then((res) => {
              ctx.setResult(res.ok ? 'ok' : 'fail', res.ok ? 'The media is present and verified.' : (res.cancelled ? 'Cancelled before it finished. ' : 'The media check failed: ') + (res.error || 'no detail'));
              if (btn.isConnected) { btn.disabled = false; btn.textContent = res.ok ? 'Check again' : 'Try again'; draw(); }
            });
          });
        } },
      { id: 'machine', label: 'First machine', optional: true, title: 'Create your first machine',
        async precheck(ctx) {
          if (state.machines === null) await refreshMachines();
          const n = (state.machines || []).length;
          if (n && (!ctx.result || !['ok', 'run'].includes(ctx.result.status))) ctx.setResult('ok', `You already have ${n} machine${n === 1 ? '' : 's'}.`);
        },
        intro: 'The Create sheet asks for a name, the system, who uses it and its size. A Windows 11 machine takes about 13 minutes; you can keep working while it installs.',
        render(body, ctx) {
          const n = (state.machines || []).length;
          body.innerHTML = `<p class="small" style="margin:0" data-have></p><div class="row"><button type="button" class="btn primary" data-go>Open the Create sheet</button></div>`;
          $('[data-have]', body).textContent = state.machines === null ? 'Reading the machine list...' : n ? `You already have ${n} machine${n === 1 ? '' : 's'}. Another one is optional.` : 'You have no machines yet.';
          const btn = $('[data-go]', body);
          if (ctx.result && ctx.result.status === 'run') btn.disabled = true;
          // Machines that already exist satisfy this step; the review says how many.
          if (n && (!ctx.result || !['ok', 'run'].includes(ctx.result.status))) ctx.setResult('ok', `You already have ${n} machine${n === 1 ? '' : 's'}.`);
          btn.addEventListener('click', () => openCreate(null, (name, job) => {
            btn.disabled = true;
            ctx.setResult('run', `Creating ${name}. Follow it in the running operations panel; you can finish setup meanwhile.`);
            job.then((r) => { ctx.setResult(r.ok ? 'ok' : 'fail', r.ok ? `${name} is ready at a clean baseline.` : (r.cancelled ? `Creating ${name} was cancelled.` : `Creating ${name} failed: ${r.error || 'no detail'}`)); if (btn.isConnected) { btn.disabled = false; btn.textContent = r.ok ? 'Create another' : 'Try again'; } });
          }));
        } }
    ],
    onFinish: () => { setupState(); selectTab('machines'); const h = heads.machines; if (h) { h.tabIndex = -1; h.focus(); } },
    onLater: () => { setupState(); const t = $('#tab-' + CSS.escape(state.tab)); if (t) t.focus(); }
  });
  const setupState = () => { const el = $('#sSetupState', P.settings); if (el) el.textContent = setup.isDone() ? 'First-run setup is complete. Run it again to recheck the hypervisor, the state folder, the network, the media or to create a machine.' : 'First-run setup is not finished. It continues where you stopped.'; };
  $('#sSetup', P.settings).addEventListener('click', () => { setup.start(true); });
  $('#sTabsAll', P.settings).addEventListener('click', openEveryTab);
  $('#sTabsNew', P.settings).addEventListener('click', openCatalog);
  $('#sPanelReset', P.settings).addEventListener('click', () => { actDock.reset(); toast('The running operations panel is back at the top at its default size'); });
  if (window.MVLPalette) window.MVLPalette.register({ title: 'Create a domain controller', hint: 'Windows Server 2025, guided, about an hour', keywords: ['active directory', 'domain', 'server', 'ad', 'dc'], run: () => setTimeout(openDc) });
  if (window.MVLPalette) window.MVLPalette.register({ title: 'Run setup again', hint: 'First-run setup', keywords: ['onboarding', 'wizard', 'setup'], run: () => setup.start(true) });
  // The notification centre side sheet resizes from its left edge; it re-renders, so the edge is re-added.
  new MutationObserver(() => {
    const d = document.getElementById('notifyCentre');
    if (!d || d.dataset.sized) return;
    d.dataset.sized = '1';
    const sz = window.MVLPanels.sizable(d, { id: 'manager-notify', edge: 'w', min: 320, label: 'Resize the notifications sheet' });
    new MutationObserver(() => sz.reattach()).observe(d, { childList: true });
  }).observe(document.body, { childList: true });

  // ---------- loading ----------
  function renderAll(soft) { renderMachines(); for (const n of state.machineTabs) updateMachine(n); if (gh) gh.update(); if (!soft) renderTabs(); if (workspace) workspace.refreshIcons(); }
  async function refreshMachines() {
    const r = await cli('ls', {});
    if (r.ok) {
      state.machines = arr(r.data); state.loadError = '';
      // a machine tab whose machine no longer exists closes; one tab per machine stays the rule
      const keep = state.machineTabs.filter((n) => state.machines.some((m) => key(m.Name) === key(n)));
      if (keep.length !== state.machineTabs.length) { for (const n of state.machineTabs.filter((x) => !keep.includes(x))) closeMachineTab(n); }
    }
    else { if (state.machines === null) state.machines = []; state.loadError = 'Could not read the machine list: ' + r.error; }
    state.metas = await api.metas();
    renderAll(true);
    if (r.ok && window.MVLDomainLab) window.MVLDomainLab.continueRoles({ machines: () => state.machines, startJob });
  }
  async function loadHv() {
    const [a, b] = await Promise.all([cli('hv', {}), cli('hv', { hv: 'virtualbox' })]);
    state.hv = a; state.vbox = b;
    const chip = $('#hvchip');
    if (a.ok && a.data) chip.textContent = `${a.data.kind === 'vmware' ? 'VMware' : a.data.kind === 'virtualbox' ? 'VirtualBox' : a.data.kind} ${String(a.data.version || '').split(' ')[0]}` + (b.ok ? '' : ' · VirtualBox unusable');
    else chip.textContent = /^No usable hypervisor/i.test(a.error || '') ? a.error : 'No usable hypervisor: ' + (a.error || 'unknown');
    chip.title = (a.ok && a.data && a.data.reason) || a.error || '';
    return [a, b];
  }
  function reloadAll() { state.machines = null; renderMachines(); loadHv(); refreshMachines(); refreshReceipts(); refreshMedia(); }

  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable) return;
    if (state.tab === 'machines') { e.preventDefault(); machineSearch.input.focus(); }
    else if (hideables[state.tab]) { e.preventDefault(); hideables[state.tab].show(true); }
  });
  setInterval(() => { if (!document.hidden && state.jobs.size === 0 && (state.tab === 'machines' || state.tab === 'runner' || state.tab.startsWith('m:'))) refreshMachines(); if (!document.hidden && state.recovered.length) loadRecovered(false); }, 30000);

  // A machine tab carries the machine's system badge icon, as its card does.
  function machineIcon(name) {
    const m = (state.machines || []).find((x) => key(x.Name) === key(name));
    if (!m) return ICONS.machine;
    const p = plan(m), os = p.duty ? 'duty' : isLinux(m) ? 'linux' : 'windows', osv = p.duty ? '' : osVariant(m);
    return OS_ICON[osv] || OS_ICON[os] || ICONS.machine;
  }
  function machineDestination(name) {
    return { id: 'm:' + name, title: name, category: 'Machines', icon: () => machineIcon(name), create() {
      const panel = machinePanel(name); panel.hidden = false; return panel;
    } };
  }
  async function dockManager() {
    if (!window.MVLWorkspace || workspace) return;
    const identity = 'manager:' + (state.settings.repo || 'bundled').toLowerCase();
    tabStore = window.MVLTabs.store(identity, SECTIONS.map(([id]) => id), 'manager');
    state.machineTabs = tabStore.extra(); state.tab = tabStore.active() || tabStore.openPages()[0] || '';
    const destinations = SECTIONS.map(([id, title]) => ({ id, title, icon: ICONS[id], category: 'Pages',
      create() { P[id].hidden = false; return P[id]; } }));
    for (const name of state.machineTabs) destinations.push(machineDestination(name));
    const portable = await window.MVLDataLocations?.workspace('manager', identity, SECTIONS.map(([id]) => id));
    const host = document.createElement('div'); panels.before(host);
    workspace = window.MVLWorkspace.mount(host, {
      identity, destinations, initial: portable?.initial?.active || state.tab, initialOpen: portable?.initial ? [...portable.initial.open, ...state.machineTabs.map(n => 'm:' + n)] : tabItems().map(t => t.id), catalog: openCatalog, newTabKey: 'app',
      onActivate(id) { if (workspace) { state.tab = id; renderTabs(); } },
      onOpenChange(ids) {
        if (!workspace) return;
        for (const [id] of SECTIONS) {
          if (ids.includes(id) && !tabStore.isOpen(id)) tabStore.open(id);
          if (!ids.includes(id) && tabStore.isOpen(id)) tabStore.close(id);
        }
        state.machineTabs = ids.filter(id => id.startsWith('m:')).map(id => id.slice(2));
        tabStore.setExtra(state.machineTabs); state.tab = workspace.api.activePanel?.id || ''; renderTabs();
      }
    });
    portable?.watch(workspace.api);
    for (const panel of Object.values(P)) if (panel.parentElement === panels) panel.hidden = true;
    state.tab = workspace.api.activePanel?.id || ''; renderTabs();
  }
  (async function init() {
    state.settings = await api.settings();
    window.MVL.applyTheme(state.settings.theme, state.settings.reduceMotion);
    renderSettings(); renderTabs(); renderMachines(); renderReceipts(); renderMedia(); await dockManager();
    loadHv(); refreshMachines(); refreshReceipts(); refreshMedia(); loadRecovered(true);
    setup.startIfNeeded(); setupState();
    window.__mvlReady = true;
  })();
})();
