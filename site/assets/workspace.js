'use strict';
// Enhance published articles and category pages after their ordinary links and
// complete page contents are available. Other destinations keep normal navigation.
(() => {
  const data = window.MVL_WORKSPACE_ARTICLES, index = window.MVL_INDEX;
  if (!data || !index || !window.MaterialDockview) return;
  const original = document.getElementById('main'), initial = document.body.dataset.page;
  if (!original || !Object.hasOwn(data, initial)) return;
  const base = new URL(document.body.dataset.root || './', location.href);
  const pageBase = document.createElement('base'); pageBase.href = location.href; document.head.prepend(pageBase);
  const routes = new Map(index.pages.filter(p => Object.hasOwn(data, p.url)).map(p => [new URL(p.url, base).pathname, p]));
  let workspace, visiting = false;
  function resolve(origin, node) {
    for (const el of node.querySelectorAll('[href], [src]')) for (const attr of ['href', 'src']) {
      const value = el.getAttribute(attr);
      if (value) el.setAttribute(attr, new URL(value, origin).href);
    }
  }
  function destination(page) {
    return { id: page.url, icon: 'article',
      get title() { return window.MVLRouteLabels.label(page.title, page.yueTitle); },
      get category() { return window.MVLRouteLabels.label(page.crumb || 'Documentation', page.yueCrumb); },
      create() {
      if (page.url === initial) return original;
      const section = document.createElement('section'); section.className = 'workspace-article';
      section.innerHTML = data[page.url];
      resolve(new URL(page.url, base), section); window.MVLArticleCopy?.(section);
      return section;
    } };
  }
  const host = document.createElement('div'); host.className = 'published-workspace';
  original.before(host); original.remove();
  const status = window.MVLTabs.state();
  const pages = [...routes.values()];
  function address(id, hash = '', mode = 'push') {
    const url = new URL(id, base); url.hash = hash;
    if (location.href !== url.href) history[mode + 'State'](null, '', url);
    const page = routes.get(url.pathname); if (page) window.MVLRouteLabels.select(page);
  }
  function visit(url, historyMode = 'push') {
    const page = routes.get(url.pathname); if (!page || url.origin !== location.origin) return false;
    visiting = true;
    try { workspace.open(page.url); address(page.url, url.hash, historyMode); }
    finally { visiting = false; }
    if (url.hash) requestAnimationFrame(() => {
      let anchor; try { anchor = decodeURIComponent(url.hash.slice(1)); } catch { return; }
      const node = workspace.node(page.url), el = node?.querySelector('#' + CSS.escape(anchor));
      const twin = el && !el.getClientRects().length && node.querySelector('#' + CSS.escape('yue-' + anchor));
      (twin || el)?.scrollIntoView({ block: 'start' });
    });
    return true;
  }
  workspace = window.MVLWorkspace.mount(host, {
    identity: 'published:' + base.pathname, initial,
    initialOpen: pages.filter(page => !status.closed.includes(page.url)).map(page => page.url),
    destinations: pages.map(destination),
    extraDestinations() {
      const statusPage = index.pages.find(page => page.url === 'status.html');
      return statusPage ? [{id:'public-status',label:window.MVLRouteLabels.pageLabel(statusPage),group:'Information',state:'Page',
        run: () => location.assign(new URL(statusPage.url, base))}] : [];
    },
    onActivate(id) { if (workspace && id && !visiting) address(id); }
  });
  function updateTabTitles() {
    for (const panel of workspace.api.panels) {
      const page = routes.get(new URL(panel.id, base).pathname);
      if (page) panel.api.setTitle(window.MVLRouteLabels.label(page.title, page.yueTitle));
    }
  }
  window.MVLI18n?.onChange(updateTabTitles);
  updateTabTitles();
  document.body.classList.add('has-reading-workspace');
  visit(new URL(location.href), 'replace');
  document.addEventListener('click', event => {
    const a = event.target.closest('a[href]');
    if (!a || event.button || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey || a.download || a.target === '_blank') return;
    const url = new URL(a.href);
    if (url.origin === location.origin && routes.has(url.pathname)) {
      event.preventDefault(); event.stopImmediatePropagation(); visit(url);
    }
  }, true);
  window.addEventListener('popstate', () => visit(new URL(location.href), 'replace'));
})();
