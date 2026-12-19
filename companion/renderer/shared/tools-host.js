'use strict';
// Tools host: one full-window Tools surface in every companion. Each tool registers itself with
// MVLTools.register({ id, title, group, summary, icon, mount(el, ctx), unmount? }) and appears as a
// tile in the Tools window (filtered by group and by the search with its regex builder), in the
// command palette and behind the rail's Tools button. Tools stay local: the host gives them no
// network and no file system of their own.
(function () {
  const tools = new Map();
  let dlg = null, current = null, group = null, search = null, lastTile = null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (name, o) => window.MVLIcon.html(name, o);
  // ToolsWindow (design/canvases/10-soft-glass): every group has a Material Symbol and a hue; every
  // tool a filled symbol in a tonal shape. Group names stay the ones the tools register with.
  const GROUPS = {
    App: ['widgets', 'var(--md-sys-color-primary)'], Create: ['brush', '#C23A75'], Customise: ['tune', '#5B4FD6'],
    'Data tools': ['database', '#0F7F5A'], 'Developer tools': ['code', '#B4570E'], Safety: ['verified_user', '#A3214B'],
    System: ['dns', '#7D5700'], Files: ['folder_open', '#0F7F5A'], Help: ['help', 'var(--md-sys-color-primary)'],
    'History and exports': ['history', '#5B4FD6'], Information: ['info', 'var(--md-sys-color-primary)'], Personal: ['person', '#C23A75'],
    Tools: ['handyman', 'var(--md-sys-color-primary)']
  };
  const TOOL_ICON = {
    updates: 'system_update', drawing: 'draw', extensions: 'extension', 'base64-tools': 'data_object', 'file-converter': 'swap_horiz',
    'json-editor': 'account_tree', 'type-generator': 'data_array', 'live-activity': 'monitoring', 'regex-workbench': 'regular_expression',
    authenticator: 'shield_lock', 'qr-pairing': 'qr_code_2', 'element-locks': 'lock', 'unlock-ladder': 'stairs', 'support-tickets': 'support_agent',
    'virtual-disk-manager': 'hard_drive', 'ollama-suite': 'neurology', 'minecraft-server-manager': 'sports_esports', changelog: 'history_edu',
    'settings-history': 'manage_history', 'public-status': 'monitor_heart', 'external-editor': 'edit_note', 'personal-appearance': 'palette',
    'personal-name': 'badge', 'personal-school': 'school', 'personal-adhd': 'psychology', 'personal-color': 'colorize', 'personal-logo': 'image',
    'personal-schedule': 'schedule', 'installer-studio': 'install_desktop', 'web-app-builder': 'web', 'public-builder': 'shield_lock', 'problem-log': 'error'
  };
  const SHAPES = 5;
  const groupOf = (t) => t.group || 'Tools';
  const groupMeta = (g) => GROUPS[g] || GROUPS.Tools;
  const iconOf = (t) => TOOL_ICON[t.id] || (/^[a-z0-9_]+$/.test(t.icon || '') ? t.icon : groupMeta(groupOf(t))[0]);
  const sorted = () => [...tools.values()].sort((a, b) => a.title.localeCompare(b.title));
  const matches = (t) => !search || !search.active() || search.invalid() || search.test(`${t.title} ${t.summary || ''} ${groupOf(t)}`);

  function register(tool) {
    if (!tool || !tool.id || typeof tool.mount !== 'function') throw new Error('A tool needs an id and a mount function.');
    tools.set(tool.id, tool);
    if (window.MVLPalette) window.MVLPalette.register({ id: 'tool-' + tool.id, title: 'Open ' + tool.title, group: 'Tools', icon: iconOf(tool), keywords: [tool.group || '', tool.summary || ''], run: () => open(tool.id) });
    if (dlg && dlg.open) { renderNav(); if (!current) renderHome(); }
  }

  function renderNav() {
    const all = sorted();
    const names = [...new Set(all.map(groupOf))].sort((a, b) => a.localeCompare(b));
    const row = (id, label, icon, n) => `<li><button type="button" class="tools-nav" data-group="${esc(id)}" aria-current="${group === id ? 'true' : 'false'}">${ic(icon)}<span class="tools-nav-l">${esc(label)}</span><span class="tools-count">${n}</span></button></li>`;
    dlg.querySelector('[data-tools-groups]').innerHTML = row('', 'All tools', 'apps', all.length)
      + names.map((g) => row(g, g, groupMeta(g)[0], all.filter((t) => groupOf(t) === g).length)).join('');
  }

  function renderHome() {
    const panel = dlg.querySelector('[data-tools-panel]');
    const list = sorted().filter((t) => (!group || groupOf(t) === group) && matches(t));
    const searching = !!(search && search.active() && !search.invalid());
    const eyebrow = searching ? 'Search' : group ? 'Group' : 'All tools';
    const heading = searching ? 'Matching tools' : group || 'Everything on this device';
    panel.innerHTML = `<div class="tools-home"><div class="tools-intro"><span class="tools-eyebrow">${esc(eyebrow)}</span><h2 tabindex="-1">${esc(heading)}</h2><p class="small" role="status">${list.length === 1 ? '1 tool' : list.length + ' tools'}</p></div>`
      + (list.length ? `<ul class="tools-grid">${list.map((t, i) => { const [, hue] = groupMeta(groupOf(t)); return `<li style="--i:${Math.min(i, 12)}"><button type="button" class="tools-tile" data-tool="${esc(t.id)}" style="--hue:${hue}"><span class="tools-shape sh${i % SHAPES}">${ic(iconOf(t), { fill: true, size: 'lg' })}</span><span class="tools-tile-t"><strong>${esc(t.title)}</strong><span>${esc(t.summary || '')}</span></span></button></li>`; }).join('')}</ul>`
        : `<div class="empty" data-glyph="search"><h2>No tool matches</h2><p>Try fewer words, or switch search mode.</p></div>`)
      + '</div>';
    dlg.classList.remove('has-tool');
  }

  function show(id) {
    const t = tools.get(id); if (!t) return;
    const panel = dlg.querySelector('[data-tools-panel]');
    const prev = current && tools.get(current);
    if (prev && prev.unmount) { try { prev.unmount(); } catch { /* a tool's teardown never blocks the host */ } }
    current = id; lastTile = id;
    const [, hue] = groupMeta(groupOf(t));
    panel.innerHTML = `<header class="tools-head"><button type="button" class="iconbtn tools-back" data-tools-back aria-label="Back to all tools" title="Back to all tools">${ic('arrow_back')}</button><span class="tools-shape sm" style="--hue:${hue}">${ic(iconOf(t), { fill: true })}</span><h2 tabindex="-1">${esc(t.title)}</h2></header><div class="tools-body"></div>`;
    dlg.classList.add('has-tool');
    try { t.mount(panel.querySelector('.tools-body'), { toast: (m, k) => window.MVL && window.MVL.toast(m, k), notify: (n) => window.MVLNotify && window.MVLNotify.push(n), confirm: (o) => window.MVLSuperConfirm ? window.MVLSuperConfirm.ask(o) : Promise.resolve(window.confirm(o.action + '\n' + o.affected)) }); }
    catch (e) { panel.querySelector('.tools-body').innerHTML = `<p class="errbox">This tool could not start: ${esc(e.message)}</p>`; }
    panel.querySelector('h2').focus();
  }

  function unmountCurrent() { const t = current && tools.get(current); if (t && t.unmount) { try { t.unmount(); } catch { /* ignore */ } } current = null; }
  function backToGrid() {
    unmountCurrent(); renderHome();
    const tile = lastTile && dlg.querySelector(`[data-tool="${CSS.escape(lastTile)}"]`);
    (tile || dlg.querySelector('[data-tools-panel] h2')).focus();
  }

  function open(id) {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'tools-host'; dlg.setAttribute('aria-labelledby', 'tools-title');
      dlg.innerHTML = `<header class="tools-top"><span class="tools-mark" aria-hidden="true">${ic('handyman', { fill: true, size: 'lg' })}</span><div class="tools-title"><h1 id="tools-title">Tools</h1><span class="small">Everything here runs on this device</span></div><div class="tools-search" data-tools-search></div><button type="button" class="iconbtn tools-close" data-tools-close aria-label="Close Tools" title="Close Tools (Esc)">${ic('close')}</button></header><div class="tools-split"><nav aria-label="Tool groups"><ul class="tools-groups" data-tools-groups></ul></nav><section class="tools-panel" data-tools-panel aria-label="Tools"></section></div>`;
      if (window.MVL && window.MVL.makeSearch) {
        search = window.MVL.makeSearch({ placeholder: 'Search tools', label: 'Search tools', snippetKey: 'tools', onChange: () => { if (dlg.open && current) unmountCurrent(); if (dlg.open) renderHome(); } });
        dlg.querySelector('[data-tools-search]').append(search.el);
      }
      dlg.addEventListener('click', (e) => {
        const g = e.target.closest('[data-group]');
        if (g) { group = g.dataset.group || null; unmountCurrent(); renderNav(); renderHome(); const b = dlg.querySelector(`[data-group="${CSS.escape(group || '')}"]`); if (b) b.focus(); return; }
        const b = e.target.closest('[data-tool]'); if (b) { show(b.dataset.tool); return; }
        if (e.target.closest('[data-tools-close]')) dlg.close();
        if (e.target.closest('[data-tools-back]')) backToGrid();
      });
      // Escape inside a tool belongs to the tool (clearing a search, closing a menu), not to the Tools window.
      dlg.addEventListener('cancel', (e) => { const a = document.activeElement; if (a && a.closest('.tools-body')) e.preventDefault(); });
      dlg.addEventListener('close', () => { unmountCurrent(); dlg.classList.remove('has-tool'); });
      document.body.append(dlg);
    }
    renderNav();
    if (!id || !tools.has(id)) renderHome();
    if (!dlg.open) dlg.showModal();
    if (id) show(id);
    else { const f = search && search.input; if (f) f.focus(); }
  }

  function railButton() {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'iconbtn tools-rail'; b.setAttribute('aria-label', 'Tools'); b.title = 'Tools (Ctrl+Shift+T)';
    b.setAttribute('aria-keyshortcuts', 'Control+Shift+T');
    b.innerHTML = ic('handyman') + '<span class="rail-lbl" aria-hidden="true">Tools</span>';
    b.addEventListener('click', () => open());
    return b;
  }
  function addRail() { const anchor = document.querySelector('.rail .notify-bell') || document.querySelector('.rail .rail-grow'); if (anchor && !document.querySelector('.tools-rail')) anchor.after(railButton()); }
  if (document.readyState !== 'loading') setTimeout(addRail, 50); else document.addEventListener('DOMContentLoaded', () => setTimeout(addRail, 50));
  document.addEventListener('keydown', (e) => { if (e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) { e.preventDefault(); open(); } });

  // Tool files load here, in order, so adding a tool never needs a page edit. "only" limits a file to one app.
  const APP = /\/(manager|docs|build)\/index\.html/.exec(location.pathname);
  const FILES = [
    { css: '../shared/public-status.css' },
    { js: '../shared/public-status-model.js' },
    { js: '../shared/public-status-view.js' },
    { js: '../shared/tools/public-status-tool.js' },
    { css: '../shared/tools/manager-p1.css', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-zh-hk.js', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-dates.js', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-export.js', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-bulk.js', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-history.js', only: ['docs', 'build'] },
    { js: '../shared/tools/manager-p1-changelog.js', only: ['docs', 'build'] },
    { css: '../shared/tools/dev-tools.css' },
    { css: '../shared/tools/regex-workbench.css' },
    { js: '../shared/tools/regex-zh-hk.js' },
    { js: '../shared/tools/regex-core.js' },
    { js: '../shared/tools/regex-workbench.js' },
    { css: '../shared/tools/safety-tools.css' },
    { js: '../shared/tools/safety-tools-zh-hk.js' },
    { js: '../shared/tools/safety-tools-core.js' },
    { js: '../shared/tools/safety-tools-kit.js' },
    { js: '../shared/tools/safety-tools-auth.js' },
    { js: '../shared/tools/safety-tools-locks.js' },
    { css: '../shared/tools/records-updates.css' },
    { js: '../shared/tools/records-zh-hk.js' },
    { js: '../shared/tools/records-provenance.js' },
    { js: '../shared/tools/records-run-log.js' },
    { js: '../shared/tools/records-run-detail.js' },
    { js: '../shared/tools/records-updates.js' },
    { css: '../shared/tools/data-tools.css' },
    { js: '../shared/tools/data-tools-core.js' },
    { js: '../shared/tools/data-tools-ui.js' },
    { js: '../shared/tools/data-tools-base64.js' },
    { js: '../shared/tools/data-tools-converter.js' },
    { js: '../shared/tools/data-tools-zh-hk.js' },
    { css: '../shared/tools/system-suites.css' },
    { js: '../shared/tools/system-suites-ui.js' },
    { js: '../shared/tools/system-suites-ollama.js' },
    { js: '../shared/tools/system-suites-minecraft-studio.js' },
    { js: '../shared/tools/system-suites-minecraft.js' },
    { js: '../shared/tools/system-suites-vdisk-remote.js' },
    { js: '../shared/tools/system-suites-vdisk.js' },
    { js: '../shared/tools/system-suites-zh-hk.js' },
    { css: '../shared/tools/guidance.css' },
    { js: '../shared/tools/guidance-zh-hk.js' },
    { js: '../shared/tools/guidance-render.js' },
    { js: '../shared/tools/guidance-registry.js' },
    { js: '../shared/tools/guidance-forms.js' },
    { js: '../shared/tools/guidance-extensions.js' },
    { js: '../shared/tools/guidance-editor.js' },
    { js: '../shared/tools/guidance-draw.js' },
    { css: '../shared/tools/personal.css' },
    { js: '../shared/tools/personal-core.js' },
    { js: '../shared/tools/personal-zh-hk.js' },
    { js: '../shared/tools/personal-school.js' },
    { js: '../shared/tools/personal-name.js' },
    { js: '../shared/tools/personal-adhd.js' },
    { js: '../shared/tools/personal-color.js' },
    { js: '../shared/tools/personal-appearance.js' },
    { js: '../shared/tools/personal-logo.js' },
    { js: '../shared/tools/personal-schedule.js' },
    { js: '../shared/tools/dev-tools-zh-hk.js' },
    { js: '../shared/tools/dev-tools-typegen.js' },
    { js: '../shared/tools/dev-tools-chart.js' },
    { js: '../shared/tools/dev-tools-studio.js' },
    { js: '../shared/tools/dev-tools-live.js', only: 'manager' },
    { css: '../shared/tools/api-runner.css' },
    { js: '../shared/tools/api-runner-zh-hk.js' },
    { js: '../shared/tools/api-runner.js' },
    { css: '../shared/tools/installer-studio.css' },
    { js: '../shared/tools/installer-studio-zh-hk.js' },
    { js: '../shared/tools/installer-studio.js' },
    { css: '../shared/tools/public-builder.css' },
    { js: '../shared/tools/public-builder-zh-hk.js' },
    { js: '../shared/tools/public-builder.js' },
    { js: '../shared/tools/problem-log.js', only: ['manager'] },
    { css: '../shared/tools/web-builder.css' },
    { js: '../shared/tools/web-builder-core.js' },
    { js: '../shared/tools/web-builder-zh-hk.js' },
    { js: '../shared/tools/web-builder.js' }
  ];
  function loadFiles(list) {
    const next = list.shift(); if (!next) return;
    if (next.only && (!APP || ![].concat(next.only).includes(APP[1]))) return loadFiles(list);
    if (next.css) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = next.css; document.head.append(l); return loadFiles(list); }
    // A file the page already loads (personal-core.js, which the shared colour picker needs early) is not loaded twice.
    if ([...document.scripts].some((x) => x.getAttribute('src') === next.js)) return loadFiles(list);
    const s = document.createElement('script'); s.src = next.js;
    s.onload = s.onerror = () => loadFiles(list);
    document.head.append(s);
  }
  if (document.readyState !== 'loading') setTimeout(() => loadFiles(FILES.slice()), 0); else document.addEventListener('DOMContentLoaded', () => loadFiles(FILES.slice()));

  window.MVLTools = { register, open, list: () => [...tools.values()].map((t) => ({ id: t.id, title: t.title, group: t.group, icon: iconOf(t) })) };
})();
