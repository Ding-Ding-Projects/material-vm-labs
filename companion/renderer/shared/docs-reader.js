'use strict';
// documentation site reader. All content comes from the build-time docs.json; nothing here is hard-coded documentation.
// Used by the standalone Docs exe and by the Docs tab of the manager. Routing is internal state, never location.hash.
(function () {
  const { esc, makeSearch } = window.MVL;
  // One icon per documentation category, on the rail and on each article's workspace tab.
  const CAT_ICON = { 'getting-started': 'rocket_launch', building: 'construction', runners: 'directions_run', reference: 'menu_book', features: 'widgets', extensions: 'extension', wiki: 'description' };
  const COLORS = ['var(--md-sys-color-primary)', 'var(--md-sys-color-secondary)', 'var(--md-sys-color-tertiary)', 'var(--md-sys-color-error)'];

  function mount(root, api, opts) {
    opts = opts || {};
    const rail = opts.rail || null; // opt-in standalone layout: a navigation rail owned by the standalone page
    const seen = new Set(window.MVLDataLocations?.portable.topics || []);
    let data = { docs: [] }, cats = [], byId = new Map();
    let route = opts.articleId ? { kind: 'doc', id: opts.articleId } : { kind: 'home' };
    root.classList.add('reader');
    if (rail) root.classList.add('sa');
    root.innerHTML = '<div class="rtop"></div><nav class="rnav" aria-label="Topics"></nav><main class="rmain" tabindex="-1"></main>';
    const top = root.querySelector('.rtop'), nav = root.querySelector('.rnav'), main = root.querySelector('.rmain');
    const search = makeSearch({ placeholder: 'Search tasks, commands, receipts', label: 'Search the documentation', onChange: () => render() });
    // The search row folds into a round search button, like Receipts and Runners; the choice is remembered.
    if (window.MVLPanels && window.MVLPanels.hideableSearch) {
      const bar = document.createElement('div'); bar.className = 'rtop hs-host';
      const hs = window.MVLPanels.hideableSearch({ id: 'docs-search', search });
      bar.append(hs.el); hs.mount(bar); top.replaceWith(bar);
    } else top.replaceWith(search.el);

    function build() {
      byId = new Map(data.docs.map((d) => [d.id, d]));
      const m = new Map();
      for (const d of data.docs) {
        if (!m.has(d.categoryKey)) m.set(d.categoryKey, { key: d.categoryKey, title: d.category, docs: [] });
        m.get(d.categoryKey).docs.push(d);
      }
      cats = [...m.values()];
    }
    function renderNav() {
      let h = `<a href="#/" ${route.kind === 'home' && !search.active() ? 'aria-current="page"' : ''}>Start here</a>`;
      for (const c of cats.filter((x) => x.key !== '_root')) {
        const cur = (route.kind === 'cat' && route.key === c.key) || (route.kind === 'doc' && byId.get(route.id) && byId.get(route.id).categoryKey === c.key);
        h += `<a href="#/cat/${encodeURIComponent(c.key)}" ${cur && !search.active() ? 'aria-current="page"' : ''}><span>${esc(c.title)}</span><span class="n">${String(c.docs.length).padStart(2, '0')}</span></a>`;
      }
      nav.innerHTML = h;
      if (rail) renderRail();
    }
    function markTopic(key) {
      for (const item of window.MVLDataLocations?.portable.topics || []) seen.add(item);
      if (!seen.has(key) && ['_general','building','extensions','features','getting-started','reference','runners'].includes(key)) {
        seen.add(key); window.MVLDataLocations?.remember({topics:[...seen]});
      }
    }
    function renderRail() {
      const cs = cats.filter((x) => x.key !== '_root');
      const catOf = route.kind === 'doc' && byId.get(route.id) ? byId.get(route.id).categoryKey : (route.kind === 'cat' ? route.key : null);
      markTopic(catOf);
      const lit = cs.filter((c) => seen.has(c.key)).length;
      const g = rail.querySelector('.gauge');
      if (g) {
        g.setAttribute('aria-label', 'Reading progress: ' + lit + ' of ' + cs.length + ' topics opened');
        g.innerHTML = cs.map((c) => '<i class="' + (seen.has(c.key) ? 'idle' : '') + '"></i>').join('');
      }
      const cells = rail.querySelector('.cells');
      if (cells) {
        const act = !search.active();
        cells.innerHTML = '<a class="tab" href="#/" ' + (route.kind === 'home' && act ? 'aria-current="page"' : '') + '>' + window.MVLIcon.html('home') + '<span class="lbl">Start</span></a>' +
          cs.map((c, i) => '<a class="tab" href="#/cat/' + encodeURIComponent(c.key) + '" title="' + esc(c.title) + '" ' + (catOf === c.key && act ? 'aria-current="page"' : '') + '>' + window.MVLIcon.html(CAT_ICON[c.key] || 'article') + '<span class="lbl">' + esc(c.title) + '</span></a>').join('');
      }
      const v = rail.querySelector('.hvchip');
      if (v) v.textContent = 'Bundled offline' + (data.version ? ' · v' + String(data.version).replace(/^v/, '') : '');
    }

    function homeView() {
      const readme = byId.get('README.md');
      const tasks = cats.filter((c) => c.key !== '_root');
      let h = '<section class="hero"><span class="over">Throwaway Windows 11, Ubuntu and Debian, ready in minutes</span><h1>Create a fresh machine. Prove the build.</h1><p>Unattended installs from official media, a clean baseline snapshot, and a receipt for every fresh-host build. Pick a task, or search above.</p></section>';
      if (tasks.length) {
        h += '<div class="tasks">';
        tasks.forEach((c, i) => {
          const intro = c.docs.find((d) => d.isIndex) || c.docs[0];
          h += `<a class="task" href="#/cat/${encodeURIComponent(c.key)}"><span class="num" style="background:${COLORS[i % COLORS.length]}">${String(i + 1).padStart(2, '0')}</span><h3>${esc(c.title)}</h3><p>${esc((intro && intro.summary) || '')}</p><code>${c.docs.length} article${c.docs.length === 1 ? '' : 's'}</code></a>`;
        });
        h += '</div>';
      } else if (!data.docs.length) {
        h += '<div class="empty" data-glyph="doc"><h2>No documentation bundled</h2><p>Rebuild after the docs folder exists.</p></div>';
      }
      if (readme) h += `<h2>README</h2><div class="article">${readme.html}</div>`;
      const rest = ['HANDOFF.md', 'ROADMAP.md', 'CHANGELOG.md'].map((i) => byId.get(i)).filter(Boolean);
      if (rest.length) h += '<h2>Project records</h2><div class="gridc">' + rest.map((d) => `<a class="cardlink" href="#/doc/${encodeURIComponent(d.id)}"><h3>${esc(d.title)}</h3><p>${esc(d.summary)}</p></a>`).join('') + '</div>';
      if (window.MVLChangelog && byId.get('CHANGELOG.md')) h += '<p><button type="button" class="btn sm" data-open-changelog>Open the changelog viewer</button></p>';
      h += `<p class="small">Docs version ${esc(data.version || '')}, source commit ${esc(String(data.commit || '').slice(0, 12))}. Everything here is bundled offline.</p>`;
      main.innerHTML = h;
    }

    function catView(key) {
      const c = cats.find((x) => x.key === key);
      if (!c) { main.innerHTML = '<h1>Not found</h1><p>That topic is not in this build.</p>'; return; }
      let h = `<p class="crumbs"><a href="#/">Start here</a> / ${esc(c.title)}</p><h1>${esc(c.title)}</h1>`;
      const intro = c.docs.find((d) => d.isIndex);
      if (intro) h += `<p class="muted">${esc(intro.summary)}</p>`;
      h += '<div class="gridc">' + c.docs.map((d) => `<a class="cardlink" href="#/doc/${encodeURIComponent(d.id)}"><h3>${esc(d.title)}</h3><p>${esc(d.summary)}</p></a>`).join('') + '</div>';
      main.innerHTML = h;
    }

    function docView(id, anchor) {
      const d = byId.get(id);
      if (!d) { main.innerHTML = '<h1>Not found</h1><p>That article is not in this build.</p>'; return; }
      const c = cats.find((x) => x.key === d.categoryKey);
      const idx = c ? c.docs.indexOf(d) : -1;
      const acts = window.MVLExport ? `<div class="p1-art-acts"><button type="button" class="btn sm" data-art="copy">Copy as Markdown</button><button type="button" class="btn sm" data-art="export">Export this article</button>${d.id === 'CHANGELOG.md' && window.MVLChangelog ? '<button type="button" class="btn sm" data-open-changelog>Open the changelog viewer</button>' : ''}</div>` : '';
      let h = `<p class="crumbs"><a href="#/">Start here</a> / ${c && c.key !== '_root' ? `<a href="#/cat/${encodeURIComponent(c.key)}">${esc(c.title)}</a> / ` : ''}${esc(d.title)}</p>${acts}<article class="article">${d.html}</article>`;
      if (c && c.docs.length > 1 && idx >= 0) {
        const prev = c.docs[idx - 1], next = c.docs[idx + 1];
        h += '<div class="pager">' + (prev ? `<a class="btn" href="#/doc/${encodeURIComponent(prev.id)}">&larr; ${esc(prev.title)}</a>` : '<span></span>') + (next ? `<a class="btn" href="#/doc/${encodeURIComponent(next.id)}">${esc(next.title)} &rarr;</a>` : '') + '</div>';
      }
      main.innerHTML = h;
      if (anchor) { try { const el = main.querySelector('#' + CSS.escape(anchor)); if (el) { el.scrollIntoView(); return; } } catch { /* bad anchor */ } }
      main.scrollTop = 0; if (!opts.articleId) root.scrollIntoView({ block: 'start' });
    }

    function searchView() {
      const term = search.term();
      if (search.invalid()) { main.innerHTML = `<h1>Search results</h1><div class="errbox">That regex pattern is not valid, so nothing was searched.</div>`; return; }
      const started = performance.now();
      const results = []; let truncated = false;
      for (const d of data.docs) {
        if (performance.now() - started > 1500) { truncated = true; break; } // bounded execution
        const tm = search.test(d.title), m = search.test(d.text);
        if (tm || m) results.push({ d, m: m || tm, inTitle: !!tm });
        if (results.length >= 200) { truncated = true; break; }
      }
      search.setStatus(results.length + ' article' + (results.length === 1 ? '' : 's') + (truncated ? ' (stopped at the safety bound)' : ''));
      let h = `<h1>Search results</h1><p class="small">${search.isRegex() ? 'Regex' : 'Plain text'} search for <code>${esc(term)}</code></p>`;
      if (!results.length) h += '<div class="empty" data-glyph="search"><h2>No article matches</h2><p>Try fewer words, or switch search mode.</p></div>';
      for (const r of results) {
        const text = r.d.text, i = r.inTitle && !r.m ? 0 : (r.m.index || 0), len = Math.max((r.m[0] || '').length, 1);
        const s = Math.max(0, i - 60), e = Math.min(text.length, i + len + 100);
        const snip = esc(text.slice(s, i)) + '<mark>' + esc(text.slice(i, i + len)) + '</mark>' + esc(text.slice(i + len, e));
        h += `<a class="cardlink" href="#/doc/${encodeURIComponent(r.d.id)}" style="margin:10px 0"><div class="where">${esc(r.d.category)} &middot; ${esc(r.d.id)}</div><h3>${esc(r.d.title)}</h3><p>${s > 0 ? '&hellip;' : ''}${snip}${e < text.length ? '&hellip;' : ''}</p></a>`;
      }
      main.innerHTML = h;
    }

    function render() {
      renderNav();
      if (!data.docs.length && data.error) { main.innerHTML = '<h1>Could not load the bundled documentation</h1><p>' + esc(data.error) + '</p>'; return; }
      if (search.active()) return searchView();
      if (route.kind === 'doc') return docView(route.id, route.anchor);
      if (route.kind === 'cat') return catView(route.key);
      homeView();
    }
    function go(href, inPane = false) {
      if (opts.navigate && !inPane) {
        const article = /^#\/doc\/([^?]+)/.exec(href);
        if (article) markTopic(byId.get(decodeURIComponent(article[1]))?.categoryKey);
        return opts.navigate(href);
      }
      const [pathPart, query] = href.replace(/^#/, '').split('?');
      const parts = pathPart.split('/').filter(Boolean);
      const anchor = query ? (new URLSearchParams(query)).get('a') || '' : '';
      if (parts[0] === 'doc') route = { kind: 'doc', id: decodeURIComponent(parts.slice(1).join('/')), anchor };
      else if (parts[0] === 'cat') route = { kind: 'cat', key: decodeURIComponent(parts[1] || '') };
      else route = { kind: 'home' };
      if (search.active()) { search.input.value = ''; const p = search.el.querySelector('.pat'); if (p) p.value = ''; search.input.dispatchEvent(new Event('input')); }
      render(); main.focus({ preventScroll: true });
    }
    if (rail) rail.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#/"]');
      if (a) { e.preventDefault(); go(a.getAttribute('href')); }
    });
    // Export the open article (HTML, Markdown, plain text or JSON) through the shared export sheet.
    const articleSpec = () => { const d = route.kind === 'doc' && byId.get(route.id); return d ? { kind: 'document', title: d.title, name: d.id.replace(/\.md$/i, '').replace(/\//g, '-'), schema: 'mvl.article/1', doc: { title: d.title, id: d.id, html: d.html, source: 'docs version ' + (data.version || '') + ', commit ' + String(data.commit || '').slice(0, 12) }, scope: d.id } : null; };
    function exportArticle(how) {
      const spec = articleSpec();
      if (!spec || !window.MVLExport) { if (window.MVL && window.MVL.toast) window.MVL.toast('Open an article first, then export it.'); return; }
      if (how === 'copy') window.MVLExport.copy(window.MVLExport.render(spec, 'md')).then((ok) => window.MVL.toast(ok ? 'Copied the article as Markdown' : 'The clipboard is not available here', ok ? 'success' : 'error'));
      else window.MVLExport.open(spec);
    }
    if (window.MVLPalette && window.MVLExport && !window.__mvlArticleExport) { window.__mvlArticleExport = true; window.MVLPalette.register({ id: 'p1-article-export', title: 'Export this article', hint: 'HTML, Markdown, plain text or JSON', keywords: ['export', 'article', 'docs', 'markdown'], run: () => setTimeout(() => exportArticle('export')) }); }
    if (window.MVLContext && window.MVLExport) window.MVLContext.register('.reader .article', (el) => (root.contains(el) ? [{ label: 'Export this article', run: () => exportArticle('export') }, { label: 'Copy the article as Markdown', run: () => exportArticle('copy') }] : []));
    root.addEventListener('click', (e) => {
      const art = e.target.closest('[data-art]'); if (art) { exportArticle(art.dataset.art); return; }
      if (e.target.closest('[data-open-changelog]')) { window.MVLChangelog.open(); return; }
      const ext = e.target.closest('a.external');
      if (ext) { e.preventDefault(); api.openExternal(ext.getAttribute('href')); return; }
      const a = e.target.closest('a[href^="#/"]');
      if (a) { e.preventDefault(); go(a.getAttribute('href')); }
    });
    root.addEventListener('keydown', (e) => {
      if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && !root.closest('[hidden]')) { e.preventDefault(); search.input.focus(); }
    });
    const load = () => Promise.resolve().then(() => api.load()).then((d) => { data = d || { docs: [] }; }, (e) => { data = { docs: [], error: (e && e.message) || String(e) }; }).then(() => { build(); render(); return data; });
    let loaded = load();
    return {
      focusSearch: () => search.input.focus(),
      go,
      loaded: () => loaded,
      reload: () => (loaded = load()),
      docs: () => data.docs.slice(),
      categories: () => cats.map((c) => ({ key: c.key, title: c.title }))
    };
  }

  window.MvlDocsReader = { mount, categoryIcon: (key) => CAT_ICON[key] || 'article' };
})();
