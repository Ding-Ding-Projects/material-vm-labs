'use strict';
// The documentation site's tool host. The desktop apps open tools in a full-window Tools dialog
// (companion/renderer/shared/tools-host.js); the site shows them on its own Tools page instead.
// This file gives the shared tool modules the same MVLTools API, so they load unchanged:
//  - register(tool) keeps the tool; on the Tools page it is listed and can be opened in place.
//  - open(id) shows the tool on the Tools page, or goes to tools.html#tool-<id> from any other page.
// It also marks every surface the shared modules add to <body> (menus, dialogs, prompts) with the
// mvl-ui class, which scopes the shared component styles (shared/mvl-ui.css) to them.
(function () {
  const ROOT = document.body.dataset.root || '';
  const PAGE = document.body.dataset.page || '';
  const onToolsPage = PAGE === 'tools.html';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tools = new Map();
  let current = null;
  const RECOVER = 'Everything here is kept only in this browser. To start over (for example if a toy lock keeps you out), clear this site\'s data in your browser: Settings, Privacy, Site data, then remove the entry for this site.';

  // ---------- surfaces the shared modules add ----------
  const own = new Set([...document.body.children]);
  const mark = (el) => { if (el.nodeType === 1 && !own.has(el) && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName)) el.classList.add('mvl-ui'); };
  new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) mark(n); }).observe(document.body, { childList: true });

  // ---------- tool host ----------
  const list = () => document.querySelector('[data-site-tools-list]');
  const panel = () => document.querySelector('[data-site-tools-panel]');
  function renderList() {
    const ul = list(); if (!ul) return;
    const groups = {};
    for (const t of tools.values()) (groups[t.group || 'Tools'] = groups[t.group || 'Tools'] || []).push(t);
    ul.innerHTML = Object.keys(groups).sort().map((g) => `<li class="site-tools-group" role="presentation">${esc(g)}</li>` +
      groups[g].sort((a, b) => a.title.localeCompare(b.title)).map((t) => `<li><a class="site-tools-item" href="#tool-${esc(t.id)}" data-tool="${esc(t.id)}"${current === t.id ? ' aria-current="true"' : ''}><strong>${esc(t.title)}</strong><span>${esc(t.summary || '')}</span></a></li>`).join('')).join('');
    const n = document.querySelector('[data-site-tools-count]');
    if (n) n.textContent = `${tools.size} tools`;
  }
  const ctx = {
    toast: (m, k) => window.MVL && window.MVL.toast && window.MVL.toast(m, k),
    notify: (n) => window.MVLNotify && window.MVLNotify.push(n),
    confirm: (o) => (window.MVLSuperConfirm ? window.MVLSuperConfirm.ask(o) : Promise.resolve(window.confirm(o.action + '\n' + o.affected))),
  };
  function show(id, focus) {
    const t = tools.get(id), p = panel();
    if (!t || !p) return false;
    const prev = current && tools.get(current);
    if (prev && prev.unmount) { try { prev.unmount(); } catch { /* a tool's teardown never blocks the host */ } }
    current = id;
    p.innerHTML = `<header class="site-tools-head"><h2 id="tool-heading" tabindex="-1">${esc(t.title)}</h2>${t.summary ? `<p class="small">${esc(t.summary)}</p>` : ''}</header><div class="site-tools-body"></div>`;
    try { t.mount(p.querySelector('.site-tools-body'), ctx); }
    catch (e) { p.querySelector('.site-tools-body').innerHTML = `<p class="errbox">This tool could not start: ${esc(e.message)}</p>`; }
    // Locks, the authenticator and School mode name a desktop data folder as their reset; on the
    // site the reset is clearing this site's browser data, so that line is added under them.
    if (t.group === 'Safety' || t.id === 'personal-school') {
      const n = document.createElement('p'); n.className = 'note site-recover'; n.textContent = RECOVER;
      p.querySelector('.site-tools-body').append(n);
    }
    renderList();
    if (focus) p.querySelector('h2').focus();
    return true;
  }
  function register(tool) {
    if (!tool || !tool.id || typeof tool.mount !== 'function') throw new Error('A tool needs an id and a mount function.');
    const again = tools.has(tool.id);
    tools.set(tool.id, tool);
    if (window.MVLPalette && window.MVLPalette.register) window.MVLPalette.register({ id: 'tool-' + tool.id, title: 'Open ' + tool.title, group: 'Tools', keywords: [tool.group || '', tool.summary || ''], run: () => open(tool.id) });
    if (onToolsPage) {
      renderList();
      // A tool that re-registers (School mode renames itself) is shown again only when it is open.
      if (again && current === tool.id && !panel().contains(document.activeElement)) show(tool.id, false);
      else if (!current && location.hash === '#tool-' + tool.id) show(tool.id, false);
    }
  }
  function open(id) {
    if (onToolsPage) { if (id) { history.replaceState(null, '', '#tool-' + id); show(id, true); } else (list() && list().querySelector('a') || document.body).focus(); return; }
    location.href = ROOT + 'tools.html' + (id ? '#tool-' + encodeURIComponent(id) : '');
  }
  // A link to the Tools page can name the tool it opens (data-tool-link), which keeps the page
  // link checkable at build time.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-tool-link]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault(); open(a.dataset.toolLink);
  });
  if (onToolsPage) {
    document.addEventListener('click', (e) => {
      const a = e.target.closest('[data-tool]');
      if (!a || !list() || !list().contains(a) || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); open(a.dataset.tool);
    });
    window.addEventListener('hashchange', () => { const m = /^#tool-(.+)$/.exec(location.hash); if (m && m[1] !== current) show(decodeURIComponent(m[1]), true); });
  }
  // The shared context menu's "Settings" item opens the site's Settings page.
  window.MVL = window.MVL || {};
  if (!window.MVL.settingsDialog) window.MVL.settingsDialog = () => { location.href = ROOT + 'settings.html'; };
  window.MVLTools = { register, open, list: () => [...tools.values()].map((t) => ({ id: t.id, title: t.title, group: t.group })), current: () => current, RECOVER };
})();
