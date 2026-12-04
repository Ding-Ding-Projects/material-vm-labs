'use strict';
(function () {
  MVL.initTheme();
  const root = document.getElementById('reader');
  const rail = document.getElementById('rail');
  let workspace;
  const panes = new Map();
  const pageIds = new WeakMap(); // reading pane element -> article id
  function navigate(href) {
    const match = /^#\/doc\/([^?]+)(?:\?a=(.*))?$/.exec(href);
    const id = match && decodeURIComponent(match[1]);
    if (workspace && id && workspace.open(id)) {
      if (match[2]) requestAnimationFrame(() => panes.get(id)?.go(href, true));
      return;
    }
    workspace?.open('library');
    reader.go(href, true);
  }
  const reader = MvlDocsReader.mount(root, window.mvlDocs, { rail, navigate });
  reader.loaded().then(data => {
    if (!window.MVLWorkspace || !data.docs.length) return;
    const host = document.createElement('div'); root.before(host); root.remove();
    const sharedData = { load: () => data, openExternal: window.mvlDocs.openExternal };
    const destinations = [{ id: 'library', title: 'Start here', icon: 'home', create: () => root }];
    for (const doc of data.docs) destinations.push({
      id: doc.id, title: doc.title, category: doc.category, icon: MvlDocsReader.categoryIcon(doc.categoryKey),
      create() {
        const page = document.createElement('section'); page.className = 'reading-pane';
        const pane = MvlDocsReader.mount(page, sharedData, { articleId: doc.id, navigate });
        panes.set(doc.id, pane); pageIds.set(page, doc.id);
        return page;
      }
    });
    workspace = window.MVLWorkspace.mount(host, { identity: 'docs:bundled', initial: 'library', destinations, newTabKey: 'own' });
  });
  const esc = MVL.esc;

  // First-run setup: pick the task to start with; finishing opens that article.
  const setup = window.MVLOnboarding.create({
    id: 'docs', app: 'Material VM Labs Docs', subtitle: 'First-run setup', finishLabel: 'Open the documentation',
    skipHint: () => 'Skipped. The documentation opens on Start here.',
    steps: [
      { id: 'welcome', label: 'Welcome', note: 'What is here', info: true, title: 'Everything is bundled offline',
        intro: 'These docs ship inside the app, so they match this version and work without a network. Search covers every article, with plain text or a regex.',
        render(body) { body.innerHTML = '<div class="onb-tiles"><div class="onb-tile"><span class="onb-ticon t1">' + window.MVLIcon.html('task_alt', { fill: true }) + '</span><strong>Tasks</strong><span class="small">Step-by-step guides grouped by what you want to do.</span></div><div class="onb-tile"><span class="onb-ticon t2">' + window.MVLIcon.html('search', { fill: true }) + '</span><strong>Search</strong><span class="small">Press / to search every article. The regex button builds a pattern.</span></div><div class="onb-tile"><span class="onb-ticon t3">' + window.MVLIcon.html('keyboard_command_key', { fill: true }) + '</span><strong>Commands</strong><span class="small">Ctrl+Shift+F opens the command palette.</span></div></div>'; } },
      { id: 'task', label: 'Starting task', optional: true, title: 'Pick a starting task',
        intro: 'Choose the article you want open first. You can change it any time from the navigation rail.',
        render(body, ctx) {
          body.innerHTML = '<div class="onb-pick" role="radiogroup" aria-label="Starting task" data-list><p class="small">Loading the bundled documentation...</p></div><div class="errbox" data-err hidden></div><div class="row" data-retryrow hidden><button type="button" class="btn" data-retry>Try again</button></div>';
          const list = body.querySelector('[data-list]'), err = body.querySelector('[data-err]');
          const draw = (d) => {
            if (!list.isConnected) return;
            if (!d.docs.length) {
              list.innerHTML = '';
              err.hidden = false; err.textContent = d.error ? 'Could not load the bundled documentation: ' + d.error : 'No documentation is bundled in this build.';
              body.querySelector('[data-retryrow]').hidden = false;
              ctx.setResult('fail', err.textContent);
              return;
            }
            err.hidden = true; body.querySelector('[data-retryrow]').hidden = true;
            const docs = d.docs.filter((x) => x.categoryKey !== '_root');
            let group = null, h = '';
            for (const x of docs) {
              if (x.category !== group) { group = x.category; h += `<div class="onb-group">${esc(group)}</div>`; }
              h += `<button type="button" role="radio" data-id="${esc(x.id)}" aria-checked="${ctx.data.id === x.id}" tabindex="-1"><span>${esc(x.title)}</span><span class="small">${esc(x.summary || '')}</span></button>`;
            }
            list.innerHTML = h;
            const radios = [...list.querySelectorAll('[role=radio]')];
            (radios.find((r) => r.getAttribute('aria-checked') === 'true') || radios[0]).tabIndex = 0;
          };
          const pick = (b) => {
            for (const r of list.querySelectorAll('[role=radio]')) { r.setAttribute('aria-checked', String(r === b)); r.tabIndex = r === b ? 0 : -1; }
            ctx.data.id = b.dataset.id; ctx.data.title = b.querySelector('span').textContent; ctx.save();
            ctx.setResult('ok', 'Starts on ' + ctx.data.title + '.');
          };
          list.addEventListener('click', (e) => { const b = e.target.closest('[role=radio]'); if (b) pick(b); });
          list.addEventListener('keydown', (e) => {
            const rs = [...list.querySelectorAll('[role=radio]')]; const i = rs.indexOf(document.activeElement); if (i < 0) return;
            const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
            if (d) { e.preventDefault(); const n = rs[(i + d + rs.length) % rs.length]; pick(n); n.focus(); }
            if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); pick(rs[i]); }
          });
          body.querySelector('[data-retry]').addEventListener('click', () => { list.innerHTML = '<p class="small">Loading the bundled documentation...</p>'; reader.reload().then(draw); });
          reader.loaded().then(draw);
        } }
    ],
    onFinish: (results, data) => {
      const id = data.task && data.task.id;
      if (results.task && results.task.status === 'ok' && id) reader.go('#/doc/' + encodeURIComponent(id));
      else reader.go('#/');
    }
  });

  // Settings carries "Run setup again".
  document.getElementById('settingsBtn').addEventListener('click', () => {
    MVL.settingsDialog();
    const dlg = document.getElementById('settingsDialog');
    if (dlg && !dlg.querySelector('[data-setup-again]')) {
      const sec = document.createElement('section');
      sec.className = 'dlg-sec';
      sec.innerHTML = '<h3>Setup</h3><p class="small">Pick a different starting task, or read the welcome again.</p><button type="button" class="btn sm" data-setup-again>Run setup again</button>';
      sec.querySelector('[data-setup-again]').addEventListener('click', () => { dlg.close(); setup.start(true); });
      const closeRow = dlg.querySelector('[data-close]');
      const at = closeRow && closeRow.closest('.row, div');
      if (at && at.parentElement === dlg) dlg.insertBefore(sec, at); else dlg.append(sec);
      // History, exports and the changelog (shared/tools/manager-p1-*.js), when this build loads them.
      if (window.MVLHistory || window.MVLChangelog) {
        const more = document.createElement('section');
        more.className = 'dlg-sec';
        more.innerHTML = '<h3>History, exports and changelog</h3><p class="small">Every settings change is kept on this device with undo, redo and restore. Export your settings, or read what changed in each version.</p><div class="row"><button type="button" class="btn sm" data-p1="history">Settings history</button><button type="button" class="btn sm" data-p1="export">Export settings</button><button type="button" class="btn sm" data-p1="changelog">Changelog</button></div>';
        for (const b of more.querySelectorAll('[data-p1]')) b.hidden = b.dataset.p1 === 'changelog' ? !window.MVLChangelog : !window.MVLHistory;
        more.addEventListener('click', (e) => {
          const b = e.target.closest('[data-p1]'); if (!b) return;
          dlg.close(); // the sheets open above the page, so the modal settings dialog steps aside first
          if (b.dataset.p1 === 'export') window.MVLHistory.exportSettings();
          else if (b.dataset.p1 === 'history') window.MVLHistory.open(); else window.MVLChangelog.open();
        });
        dlg.insertBefore(more, sec);
      }
    }
  });
  // ---------- Article source in an external editor ----------
  // The main process checks the id against the bundled articles and finds the file in the source
  // checkout (src/docs/article-source.js); the page never sends a path.
  let allDocs = [];
  reader.loaded().then((d) => { allDocs = (d && d.docs) || []; });
  function articleIdFor(el) {
    const page = el.closest('.reading-pane');
    if (page && pageIds.has(page)) return pageIds.get(page);
    const crumbs = el.closest('.reader')?.querySelector('.rmain .crumbs');
    if (!crumbs) return null;
    const cat = crumbs.querySelector('a[href^="#/cat/"]');
    const key = cat ? decodeURIComponent(cat.getAttribute('href').slice(6)) : null;
    const title = crumbs.textContent.split(' / ').pop().trim();
    const d = allDocs.find((x) => x.title === title && (!key || x.categoryKey === key));
    return d ? d.id : null;
  }
  const editorReport = (r) => (window.MVLEditor ? window.MVLEditor.report(r) : MVL.toast(r.ok ? 'Opened.' : 'Could not open it: ' + (r.error || 'no detail'), r.ok ? 'success' : 'error'));
  async function openSource(el, editorKey) {
    if (!window.mvlEditor || !window.mvlDocs.source) { MVL.toast('External editors are unavailable in this window: the editor channel is not connected.', 'error'); return; }
    const id = articleIdFor(el);
    if (!id) { MVL.toast('Open an article first, then open its source.', 'info'); return; }
    const src = await window.mvlDocs.source(id);
    if (!src || !src.ok) { MVL.toast('Could not find the source: ' + ((src && src.error) || 'no detail'), 'error'); return; }
    editorReport(await window.mvlEditor.open(src.path, editorKey));
  }
  if (window.mvlEditor && window.mvlDocs.source) {
    (window.MVLEditorTargets = window.MVLEditorTargets || []).push({
      id: 'article-sources', label: 'Article sources', summary: 'The Markdown file of every bundled article, from the source checkout this app finds or unpacks. Finding it may unpack the embedded source the first time.', empty: 'No articles are bundled in this build.',
      list: async () => (await reader.loaded()).docs.map((d) => ({ label: d.id, resolve: () => window.mvlDocs.source(d.id) }))
    });
    if (window.MVLContext) window.MVLContext.register('.reader .article', (el) => [
      { label: 'Open the article source in VS Code', shortcut: '', run: () => openSource(el, 'vscode') },
      { label: 'Open the article source in your editor', shortcut: '', run: () => openSource(el, null) }
    ]);
    // A button beside Copy as Markdown and Export, on every article the reader draws.
    const addButtons = () => {
      for (const acts of document.querySelectorAll('.reader .p1-art-acts:not([data-reach-src])')) {
        acts.dataset.reachSrc = '';
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'btn sm'; b.textContent = 'Open the source in VS Code';
        b.addEventListener('click', () => openSource(b, 'vscode'));
        acts.append(b);
      }
    };
    new MutationObserver(addButtons).observe(document.body, { childList: true, subtree: true });
    addButtons();
  }

  // A pointer at the Language setting, with its quick add beside it (guidance-forms.js).
  {
    const p = document.createElement('p');
    p.className = 'small reach-pointer'; p.dataset.reachPointer = 'language';
    p.textContent = 'The articles are written in English. The app\'s own buttons and messages can show in Hong Kong Cantonese.';
    root.append(p);
  }

  if (window.MVLPalette) window.MVLPalette.register({ title: 'Run setup again', hint: 'First-run setup', keywords: ['onboarding', 'wizard', 'setup'], run: () => setup.start(true) });
  setup.startIfNeeded();
})();
