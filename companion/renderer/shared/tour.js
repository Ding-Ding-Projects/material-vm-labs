'use strict';
// "Take a tour": a guided walk through the real controls of the manager, the build app and the
// documentation app. A small coach card sits beside the live element it explains, with a highlight
// ring on that element, "Step N of M", Back, Skip this step, Next and a close button.
//
// - Offered once after first-run setup completes, never forced, and always reachable again from
//   Settings and the command palette (Ctrl+Shift+F). There is no separate Help surface in these apps.
// - Every page of the manager has its own short tour, as well as the overall workspace tour.
// - A step whose element is not on screen says so: when the app can show it (for example by
//   switching to its tab) the card offers "Show it"; otherwise the step is skipped and the skip is
//   announced, never pointed at nothing.
// - Progress is remembered per tour in localStorage, so a closed tour resumes where it stopped.
// - Keyboard: Esc closes, Left and Right arrows move, Enter on the card goes to the next step.
//   Focus moves to the card and returns to whatever started the tour.
// - Motion: the spotlight glides between steps; with motion off or reduced it moves instantly.
//
// The pure parts (tour catalogue, step resolution, keyboard map, placement, progress store) are
// exported for node --test; the browser part installs itself only when a document exists.
(function () {
  // ---------- tour catalogue ----------
  // target: CSS selectors tried in order; the first one that is visible is used.
  // page: the manager tab the tour belongs to; the tour switches to it first.
  const S = (id, target, title, text) => ({ id, target: [].concat(target), title, text });
  const PAGES = [
    ['machines', 'machines', 'Machines'], ['runners', 'runner', 'Runners'], ['receipts', 'receipts', 'Receipts'],
    ['media', 'media', 'Media'], ['build', 'build', 'Build'], ['docs', 'docs', 'Docs'], ['settings', 'settings', 'Settings']
  ];
  const TOURS = {
    manager: [
      { id: 'overview', name: 'The workspace', steps: [
        S('create', ['#railCreate', '[role=tabpanel]:not([hidden]) [data-create]'], 'Create a machine', 'Start here. The sheet asks for a name, the system, who uses it and its size.'),
        S('tabs', '#tabs', 'Pages and tabs', 'Every page opens as a tab. Arrow keys move between tabs and Delete closes one.'),
        S('newtab', '#tabNew', 'New tab', 'Lists every page and machine, including tabs you closed, so you can open them again.'),
        S('arrange', '.ws-arrange', 'Arrange tabs', 'Split, size, name and move tab groups, plus every tab command. Arrow keys move through the menu.'),
        S('palette', '[role=tabpanel]:not([hidden]) .palbtn', 'Command palette', 'Ctrl+Shift+F searches every page, control, setting and command, including Take a tour.'),
        S('hv', '#hvchip', 'Hypervisor', 'Shows which hypervisor answered on this PC. New machines use it.'),
        S('pagetours', '#tab-settings', 'A tour for every page', 'Each page has its own short tour. Start one from Settings or the command palette.')
      ] },
      { id: 'machines', page: 'machines', name: 'Machines', steps: [
        S('glance', '#gHero', 'Machines at a glance', 'Running, idle and runner machines, counted from the real machine list.'),
        S('search', '#panel-machines .srch', 'Search machines', 'Filter by name, system or project. The regex button builds a pattern step by step. Press / to jump here.'),
        S('filter', '#gFilter', 'Filters', 'Show every machine, only running ones, or the ones hosting runners.'),
        S('card', '#gCards .mcard', 'A machine card', 'Each card shows the power state, address and project. Open a card for its own tab with every action.'),
        S('create', '#panel-machines [data-create]', 'Create machine', 'Opens the Create sheet. A Windows 11 machine takes about 13 minutes.')
      ] },
      { id: 'runners', page: 'runner', name: 'Runners', steps: [
        S('signin', ['#ghChip', '#ghRecheck'], 'GitHub sign-in', 'Shows whether the GitHub CLI is signed in. Hosting a runner needs it.'),
        S('assist', '#ghAssist', 'Add a runner', 'Four steps: a private repository, a machine, a name and labels, then host it.'),
        S('duty', ['#ghDuty', '#ghDutyH'], 'Runners on duty', 'Every self-hosted runner this app registered.'),
        S('live', '#ghLive', 'Check live state', 'Asks GitHub again for the real state of each runner.')
      ] },
      { id: 'receipts', page: 'receipts', name: 'Receipts', steps: [
        S('search', '#panel-receipts .srch', 'Search receipts', 'Filter receipts by repository, commit or result.'),
        S('list', '#rList', 'Receipts', 'Each fresh-host build leaves a receipt bound to one exact commit, with its result and log.'),
        S('folder', '#rFolder', 'Runs folder', 'Opens the folder where receipts and logs are kept.'),
        S('refresh', '#rRefresh', 'Refresh', 'Reads the runs folder again.')
      ] },
      { id: 'media', page: 'media', name: 'Media', steps: [
        S('list', '#mList', 'Evaluation media', 'The Windows media on this PC and whether its SHA-256 check passed.'),
        S('check', '#mCheck', 'Check media', 'Verifies the media, or downloads the official evaluation media when it is missing.'),
        S('server', '#serverMediaChoose', 'Server installation media', 'Inspect a Windows Server 2025 ISO you already have to see its editions.'),
        S('golden', '#goldenSetup', 'Golden images', 'Builds prepared images on a repository you register, and checks every downloaded part.')
      ] },
      { id: 'build', page: 'build', name: 'Build', steps: [
        S('go', '#panel-build [data-go]', 'Start a build', 'Runs the real build script on this checkout. The output streams live.'),
        S('cancel', '#panel-build [data-cancel]', 'Cancel', 'Stops the running build.'),
        S('folder', '#panel-build [data-folder]', 'Output folder', 'Opens the dist folder with the files the build made.')
      ] },
      { id: 'docs', page: 'docs', name: 'Docs', steps: [
        S('search', '#panel-docs .search', 'Search the documentation', 'Searches every bundled article. The regex button builds a pattern step by step.'),
        S('tasks', ['#panel-docs .tasks', '#panel-docs .cardlink'], 'Start with a task', 'Common tasks link straight to the article that explains them.')
      ] },
      { id: 'settings', page: 'settings', name: 'Settings', steps: [
        S('root', '#sRoot', 'State folder', 'Where machines, receipts and media are kept on this PC.'),
        S('net', '#sNet', 'Default network', 'The network mode the Create sheet starts with.'),
        S('appearance', '#sAppearance', 'Appearance', 'Theme and motion. With motion off, every move is instant.'),
        S('setup', ['#panel-settings section:has(#sSetup)', '#sSetup'], 'Setup and tours', 'Run first-run setup again, or take any tour again.')
      ] }
    ],
    build: [
      { id: 'main', name: 'Build', steps: [
        S('actions', '#rail .cells', 'Pick an action', 'Build, Build and run, or Installer. Each runs the real script on this checkout.'),
        S('go', '[data-go]', 'Start a build', 'Runs the real build script on this checkout. The output streams live.'),
        S('cancel', '[data-cancel]', 'Cancel', 'Stops the running build.'),
        S('views', '#bayRoot .dv-tabs-container', 'Actions, phases and output', 'Tabs for the action, the phase list and the live output. Arrange tabs puts them side by side.'),
        S('arrange', '#bayRoot .ws-arrange', 'Arrange tabs', 'Split, size, name and move tab groups, plus every tab command. Arrow keys move through the menu.'),
        S('gauge', '#rail .gauge', 'Phase gauge', 'Fills as the build reports each phase.'),
        S('settings', '#settingsBtn', 'Settings', 'Appearance, language, setup again and this tour.')
      ] }
    ],
    docs: [
      { id: 'main', name: 'Documentation', steps: [
        S('search', '#reader .search', 'Search the documentation', 'Searches every bundled article. The regex button builds a pattern step by step.'),
        Object.assign(S('tasks', ['#reader .tasks', '#reader .cardlink'], 'Start with a task', 'Common tasks link straight to the article that explains them.'), { reveal: '.rail .mark' }),
        S('home', '.rail .mark', 'Start here', 'Returns to the documentation home from any article.'),
        S('progress', '.rail .gauge', 'Reading progress', 'Fills as you read during this session.'),
        S('tools', '.rail .tools-rail', 'Tools', 'Converters and checkers that work offline.'),
        S('settings', '#settingsBtn', 'Settings', 'Appearance, language, setup again and this tour.')
      ] }
    ]
  };

  function tours(app) { return TOURS[app] || []; }
  function find(app, id) { return tours(app).find((t) => t.id === id) || null; }

  // ---------- step resolution ----------
  // state(i) is 'ok' (on screen), 'reveal' (not on screen, but the app can show it) or 'missing'.
  // Moving from `from` in direction `dir` (+1 or -1) lands on the next step that is ok or revealable;
  // missing steps in between are reported as skipped. index -1 means the tour ran past its end
  // (forward) or there is nothing earlier to go back to (backward).
  function resolve(count, from, dir, state) {
    const skipped = [];
    for (let i = from; i >= 0 && i < count; i += dir) {
      const s = state(i);
      if (s === 'ok' || s === 'reveal') return { index: i, state: s, skipped };
      skipped.push(i);
    }
    return { index: -1, state: null, skipped: dir > 0 ? skipped : [] };
  }

  // ---------- keyboard map ----------
  // onControl: the key arrived on a button, link or field, which keeps its own Enter and Space.
  function keyAction(key, onControl) {
    if (key === 'Escape' || key === 'Esc') return 'close';
    if (key === 'ArrowRight') return 'next';
    if (key === 'ArrowLeft') return 'back';
    if (key === 'Enter' && !onControl) return 'next';
    return null;
  }

  // ---------- placement ----------
  // t: target rectangle, c: card size, vw/vh: viewport. Prefers right, then below, above, left.
  // Narrow windows (under 600 px) dock the card full width below or above the target.
  function place(t, c, vw, vh, gap, m) {
    gap = gap == null ? 16 : gap; m = m == null ? 12 : m;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
    if (!t) return { x: clamp((vw - c.w) / 2, m, vw - c.w - m), y: clamp((vh - c.h) / 2, m, vh - c.h - m), side: 'centre' };
    if (vw < 600) {
      const x = m;
      if (t.bottom + gap + c.h <= vh - m) return { x, y: t.bottom + gap, side: 'below' };
      if (t.top - gap - c.h >= m) return { x, y: t.top - gap - c.h, side: 'above' };
      return { x, y: vh - c.h - m, side: 'bottom' };
    }
    if (t.right + gap + c.w <= vw - m) return { x: t.right + gap, y: clamp(t.top, m, vh - c.h - m), side: 'right' };
    if (t.bottom + gap + c.h <= vh - m) return { x: clamp(t.left, m, vw - c.w - m), y: t.bottom + gap, side: 'below' };
    if (t.top - gap - c.h >= m) return { x: clamp(t.left, m, vw - c.w - m), y: t.top - gap - c.h, side: 'above' };
    if (t.left - gap - c.w >= m) return { x: t.left - gap - c.w, y: clamp(t.top, m, vh - c.h - m), side: 'left' };
    return { x: vw - c.w - m, y: vh - c.h - m, side: 'corner' };
  }

  // ---------- progress ----------
  // One record per app: { v: 1, offered, tours: { id: { step, done, skipped: [stepId], at } } }.
  function progress(storage, app) {
    const key = 'mvl.tour.' + app;
    const read = () => {
      try { const v = JSON.parse(storage.getItem(key) || 'null'); if (v && v.v === 1 && v.tours && typeof v.tours === 'object') return v; } catch { /* unreadable: start fresh */ }
      return { v: 1, offered: false, tours: {} };
    };
    let st = read();
    const save = () => { try { storage.setItem(key, JSON.stringify(st)); } catch { /* storage unavailable: progress lasts for this session */ } };
    return {
      key,
      get(id) { const r = st.tours[id]; return r ? { step: r.step | 0, done: !!r.done, skipped: (r.skipped || []).slice() } : { step: 0, done: false, skipped: [] }; },
      // The step to open when this tour starts: where it stopped, or the beginning once it was finished.
      resumeAt(id, count) { const r = this.get(id); return r.done || r.step >= count ? 0 : Math.max(0, r.step); },
      set(id, patch) {
        const cur = st.tours[id] || { step: 0, done: false, skipped: [] };
        st.tours[id] = Object.assign({}, cur, patch, { at: new Date().toISOString() });
        save();
      },
      skip(id, stepId) { const r = this.get(id); if (!r.skipped.includes(stepId)) r.skipped.push(stepId); this.set(id, { skipped: r.skipped }); },
      offered() { return !!st.offered; },
      markOffered() { st.offered = true; save(); },
      reload() { st = read(); }
    };
  }

  const core = { TOURS, PAGES, tours, find, resolve, keyAction, place, progress };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
  if (typeof document === 'undefined') return;

  // =====================================================================================
  // Browser part
  // =====================================================================================
  const script = document.currentScript;
  const APP = (script && script.dataset.app) || 'manager';
  const prog = progress(window.localStorage, APP);
  const X = window.MVLIcon.html('close');
  const $ = (s, r) => (r || document).querySelector(s);
  const still = () => {
    const r = document.documentElement;
    return r.dataset.motion === 'off' || r.dataset.reduceMotion === 'true' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches && r.dataset.reduceMotion !== 'false');
  };
  const onboardingDone = () => { try { const v = JSON.parse(localStorage.getItem('mvl.onboarding.' + APP) || 'null'); return !!(v && v.done); } catch { return false; } };
  const pageName = (page) => (PAGES.find((p) => p[1] === page) || [0, 0, page])[2];

  function visible(el) {
    if (!el || !el.isConnected || el.closest('[hidden], .tour-layer')) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  }
  function locate(step) {
    for (const sel of step.target) {
      let list = [];
      try { list = [...document.querySelectorAll(sel)]; } catch { /* a bad selector finds nothing */ }
      const el = list.find(visible);
      if (el) return el;
    }
    return null;
  }

  // The manager's pages switch through their rail tab; a closed page reopens from New tab.
  function currentPage() { const t = $('#tabs [data-tab][aria-selected="true"]'); return t ? t.dataset.tab : ''; }
  function revealFor(tour, step) {
    // Each step offers its Show it action once per run; if the element still does not appear, the
    // step is skipped and the skip is announced.
    if (cur && cur.tried && cur.tried.has(tour.id + ':' + step.id)) return null;
    if (step.reveal) { const el = $(step.reveal); return el && visible(el) ? { label: 'Show it', why: 'This part is not on screen right now.', run: () => el.click() } : null; }
    if (!tour.page || APP !== 'manager') return null;
    const tab = $('#tab-' + CSS.escape(tour.page));
    if (tab && currentPage() !== tour.page) return { label: 'Show it', why: `This is on the ${pageName(tour.page)} page, which is not showing.`, run: () => tab.click() };
    if (!tab && $('#tabNew')) return { label: 'Open New tab', why: `The ${pageName(tour.page)} page is closed. New tab lists it so you can open it again.`, run: () => $('#tabNew').click() };
    return null;
  }
  function stateOf(tour, i) {
    const step = tour.steps[i];
    if (locate(step)) return 'ok';
    return revealFor(tour, step) ? 'reveal' : 'missing';
  }
  const frames = (n) => new Promise((res) => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });

  // ---------- layer ----------
  let layer = null, cur = null, offerEl = null, closedEl = null, raf = 0;
  function build() {
    layer = document.createElement('div');
    layer.className = 'tour-layer';
    layer.innerHTML = `<div class="tour-spot" aria-hidden="true" hidden></div>
<div class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tourTitle" aria-describedby="tourText tourMiss" tabindex="-1">
<div class="tour-top"><span class="tour-step" id="tourStep"></span><span class="tour-name" id="tourName"></span><button type="button" class="tour-x" data-tour="close" aria-label="Close the tour" title="Close the tour (Esc)">${X}</button></div>
<h2 id="tourTitle" tabindex="-1"></h2><p id="tourText"></p><div class="tour-miss" hidden><p id="tourMiss"></p><button type="button" class="btn sm tour-reveal" data-tour="reveal">Show it</button></div>
<div class="tour-dots" aria-hidden="true"></div>
<div class="tour-acts"><button type="button" class="btn tour-back" data-tour="back">Back</button><button type="button" class="btn tour-skip" data-tour="skip">Skip this step</button><span class="tour-grow"></span><button type="button" class="btn primary tour-next" data-tour="next">Next</button></div>
</div>
<div class="tour-live" role="status" aria-live="polite"></div>`;
    layer.addEventListener('click', (e) => { const b = e.target.closest('[data-tour]'); if (b) act(b.dataset.tour); });
    layer.addEventListener('keydown', (e) => {
      const onControl = !!e.target.closest('button, a[href], input, select, textarea');
      const a = keyAction(e.key, onControl);
      if (!a || e.altKey || e.ctrlKey || e.metaKey) return;
      if (a === 'back' && $('[data-tour=back]', layer).disabled) return;
      e.preventDefault(); e.stopPropagation(); act(a);
    });
    document.body.append(layer);
    window.addEventListener('resize', schedule);
    document.addEventListener('scroll', schedule, true);
  }
  function teardown() {
    window.removeEventListener('resize', schedule);
    document.removeEventListener('scroll', schedule, true);
    if (layer) layer.remove();
    layer = null;
  }
  // Each sentence goes in its own span so the language switch can translate every part.
  function say(parts) {
    const l = layer && $('.tour-live', layer); if (!l) return;
    l.textContent = '';
    const token = (say.n = (say.n || 0) + 1);
    setTimeout(() => { if (!l.isConnected || token !== say.n) return; for (const p of parts.filter(Boolean)) { const s = document.createElement('span'); s.textContent = p + ' '; l.append(s); } }, 30);
  }
  function schedule() { if (!cur || raf) return; raf = requestAnimationFrame(() => { raf = 0; position(); }); }

  function position() {
    if (!cur || !layer) return;
    const card = $('.tour-card', layer), spot = $('.tour-spot', layer);
    const el = cur.state === 'ok' ? locate(cur.tour.steps[cur.i]) : null;
    const vw = document.documentElement.clientWidth, vh = window.innerHeight;
    let r = null;
    if (el) {
      const b = el.getBoundingClientRect(), pad = 6;
      r = { left: b.left - pad, top: b.top - pad, right: b.right + pad, bottom: b.bottom + pad };
      // Clip the ring to the window so a tall element still shows a sensible frame.
      r.left = Math.max(4, r.left); r.top = Math.max(4, r.top); r.right = Math.min(vw - 4, r.right); r.bottom = Math.min(vh - 4, r.bottom);
      const rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12;
      Object.assign(spot.style, { left: r.left + 'px', top: r.top + 'px', width: Math.max(8, r.right - r.left) + 'px', height: Math.max(8, r.bottom - r.top) + 'px', borderRadius: Math.min(40, rad + pad) + 'px' });
      spot.hidden = false;
    } else spot.hidden = true;
    const w = Math.min(380, vw - 24);
    card.style.width = (vw < 600 ? vw - 24 : w) + 'px';
    const p = place(r, { w: card.offsetWidth, h: card.offsetHeight }, vw, vh);
    card.style.left = Math.round(p.x) + 'px'; card.style.top = Math.round(p.y) + 'px';
    card.dataset.side = p.side;
  }

  function render(skippedNote) {
    const { tour, i } = cur, step = tour.steps[i], m = tour.steps.length;
    const card = $('.tour-card', layer);
    $('#tourStep', layer).textContent = `Step ${i + 1} of ${m}`;
    $('#tourName', layer).textContent = APP === 'manager' ? (tour.id === 'overview' ? 'Workspace tour' : `${tour.name} page tour`) : `${tour.name} tour`;
    card.setAttribute('aria-label', 'Take a tour: ' + tour.name);
    $('#tourTitle', layer).textContent = step.title;
    $('#tourText', layer).textContent = step.text;
    const miss = $('.tour-miss', layer);
    cur.reveal = cur.state === 'reveal' ? revealFor(tour, step) : null;
    miss.hidden = !cur.reveal;
    $('#tourMiss', layer).textContent = cur.reveal ? cur.reveal.why : '';
    if (cur.reveal) $('[data-tour=reveal]', layer).textContent = cur.reveal.label;
    $('.tour-dots', layer).innerHTML = tour.steps.map((_, k) => `<i class="${k === i ? 'on' : k < i ? 'past' : ''}"></i>`).join('');
    const back = resolve(m, i - 1, -1, (k) => stateOf(tour, k));
    $('[data-tour=back]', layer).disabled = back.index < 0;
    const last = resolve(m, i + 1, 1, (k) => stateOf(tour, k)).index < 0;
    $('[data-tour=next]', layer).textContent = last ? 'Finish' : 'Next';
    $('[data-tour=skip]', layer).hidden = last;
    card.classList.toggle('tour-centre', cur.state !== 'ok');
    position();
    prog.set(tour.id, { step: i, done: false });
    say([...(skippedNote || []), `Step ${i + 1} of ${m}`, step.title, step.text, cur.reveal && cur.reveal.why]);
    $('#tourTitle', layer).focus({ preventScroll: true });
  }

  function skipNote(tour, list) {
    if (!list.length) return '';
    const names = list.map((k) => tour.steps[k].title).join(', ');
    return list.length === 1 ? `Skipped ${names}: it is not on screen right now.` : `Skipped ${names}: they are not on screen right now.`;
  }

  async function go(from, dir, note) {
    const tour = cur.tour;
    const r = resolve(tour.steps.length, from, dir, (k) => stateOf(tour, k));
    for (const k of r.skipped) prog.skip(tour.id, tour.steps[k].id);
    if (r.index < 0) { if (dir > 0) return finish(skipNote(tour, r.skipped)); return; }
    cur.i = r.index; cur.state = r.state;
    if (r.state === 'ok') { const el = locate(tour.steps[r.index]); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', inline: 'nearest' }); }
    render([note, skipNote(tour, r.skipped)].filter(Boolean));
  }

  async function act(a) {
    if (!cur) return;
    const tour = cur.tour, step = tour.steps[cur.i];
    if (a === 'close') return close();
    if (a === 'back') return go(cur.i - 1, -1);
    if (a === 'next') { prog.set(tour.id, { step: cur.i + 1 }); return go(cur.i + 1, 1); }
    if (a === 'skip') { prog.skip(tour.id, step.id); prog.set(tour.id, { step: cur.i + 1 }); return go(cur.i + 1, 1, `Skipped ${step.title}.`); }
    if (a === 'reveal' && cur.reveal) {
      cur.tried.add(tour.id + ':' + step.id);
      cur.reveal.run(); await frames(3);
      if (!cur) return;
      // The Show it action may open a page or a list; the step is shown if its element appeared.
      return go(cur.i, 1);
    }
  }

  async function start(id, opts) {
    opts = opts || {};
    const tour = find(APP, id) || tours(APP)[0];
    if (!tour) return false;
    hideOffer(); hideClosed();
    if (!prog.offered()) prog.markOffered(); // a tour taken from anywhere answers the offer
    const trigger = opts.trigger || document.activeElement;
    if (cur) { cur.tour = tour; } else { cur = { tour, i: 0, state: null, trigger, tried: new Set() }; build(); }
    cur.tour = tour;
    if (tour.page && APP === 'manager' && currentPage() !== tour.page) { const tab = $('#tab-' + CSS.escape(tour.page)); if (tab) { tab.click(); await frames(3); } }
    if (!cur) return false;
    const at = opts.restart ? 0 : prog.resumeAt(tour.id, tour.steps.length);
    await go(at, 1, at > 0 ? `Resuming at step ${at + 1}.` : '');
    return true;
  }
  function restoreFocus() {
    const t = cur && cur.trigger;
    if (t && t.isConnected && t !== document.body && visible(t)) t.focus();
  }
  function close() {
    if (!cur) return;
    prog.set(cur.tour.id, { step: cur.i, done: false });
    restoreFocus(); cur = null; teardown();
    showClosed('The tour is closed. Take it again from Settings or Ctrl+Shift+F. It continues where you stopped.');
  }
  function finish(note) {
    if (!cur) return;
    const tour = cur.tour;
    prog.set(tour.id, { step: 0, done: true });
    restoreFocus(); cur = null; teardown();
    const msg = 'Tour finished. Every page has its own tour in Settings and Ctrl+Shift+F.';
    const toast = window.MVL && window.MVL.toast;
    if (toast) { if (note) toast(note); toast(msg); } else showClosed(note || msg);
  }

  // ---------- offer and closed notes ----------
  function chip(cls, text, buttons) {
    const el = document.createElement('div');
    el.className = 'tour-chip ' + cls;
    el.setAttribute('role', 'status');
    el.innerHTML = '<span class="tour-chip-text"></span>' + buttons;
    el.firstChild.textContent = text;
    document.body.append(el);
    return el;
  }
  function hideOffer() { if (offerEl) { offerEl.remove(); offerEl = null; } }
  function hideClosed() { if (closedEl) { clearTimeout(closedEl._t); closedEl.remove(); closedEl = null; } }
  function showClosed(text) {
    hideClosed();
    closedEl = chip('tour-closed', text, '<button type="button" class="btn primary sm" data-again>Take a tour</button><button type="button" class="tour-x" data-dismiss aria-label="Dismiss" title="Dismiss">' + X + '</button>');
    closedEl.querySelector('[data-again]').addEventListener('click', () => start(currentTourId()));
    closedEl.querySelector('[data-dismiss]').addEventListener('click', hideClosed);
    const arm = () => { clearTimeout(closedEl && closedEl._t); if (closedEl) closedEl._t = setTimeout(() => { if (closedEl && !closedEl.matches(':hover, :focus-within')) hideClosed(); else arm(); }, 10000); };
    arm();
  }
  // Offered once after first-run setup completes. Ignoring it keeps the offer for the next start.
  function offer() {
    if (cur || offerEl || prog.offered() || document.querySelector('.onb')) return false;
    offerEl = chip('tour-offer', 'New here? A short tour points at the real controls, one at a time.', '<button type="button" class="btn sm" data-later>Not now</button><button type="button" class="btn primary sm" data-take>Take a tour</button>');
    offerEl.querySelector('[data-take]').addEventListener('click', () => { prog.markOffered(); start(APP === 'manager' ? 'overview' : 'main', { trigger: null }); });
    offerEl.querySelector('[data-later]').addEventListener('click', () => {
      prog.markOffered(); hideOffer();
      if (window.MVL && window.MVL.toast) window.MVL.toast('You can take the tour any time from Settings or Ctrl+Shift+F.');
    });
    return true;
  }

  function currentTourId() {
    if (APP !== 'manager') return 'main';
    const page = currentPage();
    const t = tours(APP).find((x) => x.page === page);
    return t ? t.id : 'overview';
  }

  // ---------- Settings entries ----------
  function tourButtons(onPick) {
    const box = document.createElement('div');
    box.className = 'tour-settings';
    box.dataset.tourSettings = '';
    const list = tours(APP);
    box.innerHTML = '<p class="small">A short guided walk that points at the real controls. It remembers where you stopped.</p><div class="row"><button type="button" class="btn sm" data-tour-start="' + list[0].id + '">Take a tour</button></div>'
      + (list.length > 1 ? '<div class="tour-pages" role="group" aria-label="Page tours">' + list.slice(1).map((t) => `<button type="button" class="btn sm" data-tour-start="${t.id}" aria-label="Tour the ${t.name} page">${t.name}</button>`).join('') + '</div>' : '');
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-tour-start]'); if (b) onPick(b.dataset.tourStart, b); });
    return box;
  }
  function ensureSettings() {
    // Manager: the Setup card on the Settings page.
    const setupBtn = document.getElementById('sSetup');
    if (setupBtn && !setupBtn.closest('section, .card').querySelector('[data-tour-settings]')) {
      const row = setupBtn.closest('.row') || setupBtn;
      row.after(tourButtons((id, b) => start(id, { trigger: b, restart: true })));
    }
    // Build and docs apps: the Setup section of the Settings dialog.
    const again = document.querySelector('#settingsDialog [data-setup-again]');
    if (again && !again.parentElement.querySelector('[data-tour-settings]')) {
      again.after(tourButtons((id) => {
        const dlg = document.getElementById('settingsDialog');
        if (dlg && dlg.open) dlg.close();
        start(id, { trigger: document.getElementById('settingsBtn'), restart: true });
      }));
    }
  }
  let ensureQueued = false;
  new MutationObserver(() => {
    if (ensureQueued) return;
    ensureQueued = true;
    requestAnimationFrame(() => { ensureQueued = false; ensureSettings(); });
  }).observe(document.body, { childList: true, subtree: true });

  // ---------- command palette ----------
  if (window.MVLPalette) {
    const P = window.MVLPalette;
    P.register({ id: 'tour-start', title: 'Take a tour', hint: APP === 'manager' ? 'The whole workspace' : 'A guided walk through this app', keywords: ['tour', 'guide', 'help', 'walkthrough', 'coach', 'onboarding'], run: () => setTimeout(() => start(tours(APP)[0].id)) });
    if (APP === 'manager') {
      P.register({ id: 'tour-page', title: 'Take a tour of this page', hint: 'The page you are on', keywords: ['tour', 'guide', 'help', 'page'], run: () => setTimeout(() => start(currentTourId())) });
      for (const t of tours(APP).slice(1)) P.register({ id: 'tour-' + t.id, title: 'Take a tour: ' + t.name, hint: 'Page tour', keywords: ['tour', 'guide', 'help', t.id], run: () => setTimeout(() => start(t.id)) });
    }
  }

  // ---------- first offer ----------
  function maybeOffer(tries) {
    if (onboardingDone() && !prog.offered()) { if (!offer() && tries > 0 && document.querySelector('.onb')) setTimeout(() => maybeOffer(tries - 1), 2000); }
  }
  const boot = () => { ensureSettings(); setTimeout(() => maybeOffer(5), 1200); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  window.MVLTour = {
    start, offer, close: () => close(), list: () => tours(APP).map((t) => ({ id: t.id, name: t.name, steps: t.steps.length, progress: prog.get(t.id) })),
    active: () => (cur ? { id: cur.tour.id, step: cur.i, state: cur.state } : null), core
  };
})();
