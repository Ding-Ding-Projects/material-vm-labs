'use strict';
// The docking engine owns layout. Each destination owns one durable DOM node,
// including while its tab is closed or a narrow layout is being restored.
(() => {
  const labels = {
    'New tab': '新增分頁', 'Arrange tabs': '排列分頁', 'Split right': '向右分割', 'Split below': '向下分割',
    'Move to next group': '移去下一組', 'Close group': '關閉群組', 'Restore closed tabs': '重新開啟已關閉分頁',
    'Reset layout': '重設版面', 'Export layout': '匯出版面', 'Import layout': '匯入版面',
    'Layout restored': '已還原版面', 'Unavailable destinations': '未能使用嘅目的地',
    'Layout file could not be applied': '無法套用版面檔案', 'Saved layout could not be restored': '無法還原已儲存嘅版面',
    'Keep drafts and continue': '保留草稿並繼續', 'Unsaved edits': '未儲存嘅修改',
    'These drafts stay in this window when their tabs close.': '分頁關閉後，草稿仍然留喺呢個視窗。',
    'Widen group': '加闊群組', 'Narrow group': '收窄群組', 'Increase group height': '增加群組高度', 'Reduce group height': '減少群組高度',
    'Name tab group': '為分頁群組命名', 'Group name': '群組名稱', 'Apply': '套用', 'Cancel': '取消', 'Active group': '目前群組', 'Group': '群組', 'Workspace': '工作區',
    'Go to group': '跳去群組'
  };
  function title(text) {
    const mode = window.MVLI18n?.mode() || 'en';
    const zh = labels[text] || window.MVLI18n?.translate(text) || text;
    return mode === 'yue' ? zh : mode === 'bi' && zh !== text ? text + ' · ' + zh : text;
  }
  // A tab shows one label: Cantonese in Cantonese mode, English otherwise. Bilingual mode keeps the
  // English label on the tab and shows both languages in its tooltip, never side by side on the strip.
  function tabLabel(text) {
    const mode = window.MVLI18n?.mode() || 'en';
    return mode === 'yue' ? labels[text] || window.MVLI18n?.translate(text) || text : text;
  }
  function tabTip(text) {
    const mode = window.MVLI18n?.mode() || 'en', zh = labels[text] || window.MVLI18n?.translate(text) || text;
    return mode === 'bi' && zh !== text ? text + ' · ' + zh : tabLabel(text);
  }
  // Existing tools keep their own controller and lifecycle when selected from the catalogue.
  function catalogExtras(settings, openSettings) {
    const extras = (window.MVLTools?.list() || []).map(t => ({
      id: 'tool:' + t.id, label: t.title, group: t.group || title('Tools'), state: title('Tools'), run: () => window.MVLTools.open(t.id)
    }));
    if (!settings) return extras;
    for (const [i, section] of [...settings.querySelectorAll('section.card, section.dlg-sec')].entries()) {
      const label = section.querySelector('h2,h3,.eyebrow,legend')?.textContent.trim();
      if (!label) continue;
      extras.push({id: 'settings-section:' + (section.id || i), label, group: title('Settings'), state: title('Settings'), run() {
        openSettings();
        requestAnimationFrame(() => {
          section.scrollIntoView({ block: 'start' }); section.tabIndex = -1; section.focus({ preventScroll: true });
        });
      }});
    }
    return extras;
  }
  // newTabKey: 'own' registers Ctrl+T for New tab here; 'app' means the app already handles Ctrl+T;
  // left out, no shortcut is offered (a browser keeps Ctrl+T for itself).
  function mount(host, { identity, destinations, initial, initialOpen, onActivate, onOpenChange, catalog, extraDestinations, newTabKey }) {
    const models = new Map(destinations.map(d => [d.id, d]));
    if (!identity || !models.size || models.size !== destinations.length) throw new Error('A workspace needs a stable identity and unique destinations.');
    const nodes = new Map(), drafts = new Set();
    function reviewDrafts(ids) {
      const edited = ids.filter(id => drafts.has(id));
      if (!edited.length) return Promise.resolve(true);
      return new Promise(resolve => {
        const dlg = document.createElement('dialog'), form = document.createElement('form');
        form.method = 'dialog'; const heading = document.createElement('h2'); heading.textContent = title('Unsaved edits');
        const info = document.createElement('p'); info.textContent = title('These drafts stay in this window when their tabs close.');
        const list = document.createElement('ul');
        for (const id of edited) { const li = document.createElement('li'); li.textContent = models.get(id)?.title || id; list.append(li); }
        form.append(heading, info, list);
        for (const label of ['Cancel', 'Keep drafts and continue']) {
          const b = document.createElement('button'); b.textContent = title(label); b.value = label; form.append(b);
        }
        dlg.append(form); document.body.append(dlg);
        dlg.onclose = () => { const yes = dlg.returnValue === 'Keep drafts and continue'; dlg.remove(); resolve(yes); };
        dlg.showModal();
      });
    }
    const viewKey = 'mvl.workspace.scroll.v1.' + identity;
    let scroll = {};
    try { scroll = JSON.parse(localStorage.getItem(viewKey) || '{}') || {}; } catch { /* use defaults */ }
    if (!scroll || typeof scroll !== 'object' || Array.isArray(scroll)) scroll = {};
    let scrollTimer, moving;
    function rememberPositions() {
      moving = new Map();
      for (const [id, node] of nodes) if (node.clientHeight) moving.set(id, node.scrollTop);
    }
    function restorePositions() {
      if (!moving) return;
      const snapshot = moving;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        for (const [id, top] of snapshot) {
          const node = nodes.get(id);
          if (node?.clientHeight) node.scrollTop = top;
          scroll[id] = top;
        }
        if (snapshot === moving) moving = null;
      }));
    }
    const saveScroll = () => { try { localStorage.setItem(viewKey, JSON.stringify(scroll)); } catch { /* session only */ } };
    window.addEventListener('pagehide', saveScroll);
    const dockEl = document.createElement('div'); dockEl.className = 'workspace-dock';
    // Layout results are announced here, and shown as a toast where the app has one.
    const notice = document.createElement('span'); notice.className = 'workspace-status'; notice.setAttribute('role', 'status');
    host.classList.add('workspace-host'); host.append(dockEl, notice);
    let invalidSaved = false;
    const say = text => { if (window.MVL?.toast) window.MVL.toast(text); else notice.textContent = text; };
    const key = 'mvl.workspace.known.v1.' + identity;
    let known;
    try { known = JSON.parse(localStorage.getItem(key) || 'null'); } catch { /* first use */ }
    const record = () => { try { localStorage.setItem(key, JSON.stringify([...models.keys()])); } catch { /* session remains usable */ } };
    function add(api, id, inactive = false) {
      const model = models.get(id);
      if (!model) return;
      const existing = api.getPanel(id);
      if (existing) { if (!inactive) existing.api.setActive(); return existing; }
      const group = api.activeGroup || api.groups[0];
      return api.addPanel({ id, component: 'destination', title: tabLabel(model.title), inactive,
        position: group ? { referenceGroup: group, direction: 'within', index: group.panels.length } : undefined });
    }
    let resetIds, resetActive;
    const materialLocale = () => {
      const mode = window.MVLI18n?.mode() || 'en'; return mode === 'bi' ? 'en-yue' : mode;
    };
    const materialTheme = () => document.documentElement.dataset.theme === 'dark' ?
      window.MaterialDockview.themeMaterialDark : window.MaterialDockview.themeMaterial;
    let compactBaseline, liveApi;
    const logicalLayout = current => compactBaseline && liveApi ?
      window.MVLWorkspaceLayout.reconcileCompact(compactBaseline, current, liveApi.activePanel?.id) : current;
    // ---------- The strip: one row, tabs that hug their label, New tab and Arrange at its end ----------
    const iconOf = model => { const icon = typeof model?.icon === 'function' ? model.icon() : model?.icon; return /^[a-z0-9_]+$/.test(icon || '') ? icon : 'tab'; };
    // Each tab gets its destination's icon in front of the label and a tooltip in the current language.
    function decorate(tab) {
      const inner = tab.querySelector('.dv-material-tab'), label = inner?.querySelector('.dv-material-tab-title');
      if (!label) return;
      const model = models.get(tab.dataset.tabPanelId);
      let icon = inner.querySelector(':scope > .dv-material-tab-icon');
      if (!icon) { icon = window.MVLIcon ? window.MVLIcon.el('tab') : document.createElement('span'); icon.classList.add('ms', 'dv-material-tab-icon'); icon.setAttribute('aria-hidden', 'true'); inner.insertBefore(icon, label); }
      const name = iconOf(model);
      if (icon.dataset.icon !== name) icon.dataset.icon = name;
      const tip = model ? tabTip(model.title) : inner.title;
      if (inner.title !== tip) inner.title = tip;
    }
    const decorateAll = () => { for (const tab of dockEl.querySelectorAll('.dv-tab[data-tab-panel-id]')) decorate(tab); };
    new MutationObserver(records => {
      for (const r of records) {
        const tab = r.target.closest?.('.dv-tab[data-tab-panel-id]');
        if (tab) decorate(tab);
        for (const n of r.addedNodes) if (n.nodeType === 1) {
          if (n.matches('.dv-tab[data-tab-panel-id]')) decorate(n);
          else for (const t of n.querySelectorAll?.('.dv-tab[data-tab-panel-id]') || []) decorate(t);
        }
      }
    }).observe(dockEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['title'] });
    // A strip that overflows scrolls sideways and fades at the right edge until it is scrolled to the end.
    function watchStrip(header) {
      const strip = header.querySelector('.dv-tabs-container');
      if (!strip) return () => {};
      const update = () => {
        const over = strip.scrollWidth > strip.clientWidth + 1;
        header.classList.toggle('ws-overflow', over);
        header.classList.toggle('ws-fade', over && strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1);
      };
      const ro = new ResizeObserver(update); ro.observe(strip);
      const mo = new MutationObserver(update); mo.observe(strip, { childList: true, subtree: true, characterData: true });
      strip.addEventListener('scroll', update, { passive: true });
      update();
      return () => { ro.disconnect(); mo.disconnect(); strip.removeEventListener('scroll', update); };
    }
    const actionSets = new Set();
    function iconButton(cls, icon, fill) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ws-icon-btn ' + cls;
      b.append(window.MVLIcon ? window.MVLIcon.el(icon, { fill }) : document.createElement('span'));
      return b;
    }
    function labelActions(set) {
      const name = title('New tab'), key = newTabKey ? ' (Ctrl+T)' : '';
      set.add.setAttribute('aria-label', name); set.add.title = name + key;
      if (newTabKey) set.add.setAttribute('aria-keyshortcuts', 'Control+T'); else set.add.removeAttribute('aria-keyshortcuts');
      set.arrange.setAttribute('aria-label', title('Arrange tabs')); set.arrange.title = title('Arrange tabs');
    }
    // Dockview's right header actions: one set at the end of every group's strip.
    function headerActions() {
      const element = document.createElement('div'); element.className = 'ws-actions'; element.dataset.i18nSkip = '';
      const divider = document.createElement('span'); divider.className = 'ws-divider'; divider.setAttribute('aria-hidden', 'true');
      const set = { add: iconButton('ws-new', 'add', true), arrange: iconButton('ws-arrange', 'view_quilt') };
      set.arrange.append(window.MVLIcon ? window.MVLIcon.el('more_vert', { cls: 'ws-phone-icon' }) : document.createElement('span'));
      set.arrange.firstElementChild.classList.add('ws-wide-icon');
      set.arrange.id = 'ws-arrange-' + Math.random().toString(36).slice(2, 8);
      element.append(divider, set.add, set.arrange); labelActions(set); actionSets.add(set);
      let stop = () => {}, group;
      set.add.addEventListener('click', () => newTab());
      if (window.MVLContext?.menuButton) {
        window.MVLContext.menuButton(set.arrange, { translated: true, cls: 'ws-menu', items: () => {
          // Arrange acts on the strip it belongs to.
          if (group?.activePanel && api.activeGroup !== group) group.activePanel.api.setActive();
          return arrangeItems();
        } });
      } else set.arrange.hidden = true;
      return {
        element,
        init(params) {
          group = params.group;
          const header = group?.element?.querySelector('.dv-tabs-and-actions-container');
          if (header) {
            // Tab labels are already in the reader's language (tabLabel); the page translator must not add a second copy.
            header.dataset.i18nSkip = '';
            header.classList.add('ws-strip');
            stop = watchStrip(header);
          }
        },
        dispose() { stop(); actionSets.delete(set); }
      };
    }
    const dock = window.MaterialDockview.createMaterialDockview(dockEl, {
      personId: identity, storage: {
        getItem(key) {
          try {
            const raw = localStorage.getItem(key); if (raw === null) return null;
            return JSON.stringify(window.MVLWorkspaceLayout.decode(JSON.parse(raw), models));
          } catch { invalidSaved = true; return null; }
        },
        setItem(key, value) {
          if (compactBaseline && liveApi) {
            const payload = JSON.parse(value);
            payload.layout = logicalLayout(liveApi.toJSON());
            value = JSON.stringify(payload);
          }
          localStorage.setItem(key, value);
        },
        removeItem: key => localStorage.removeItem(key)
      }, locale: materialLocale(),
      commands: defaults => defaults.map(command => command.id !== 'closeOthers' ? command : {
        ...command, run(ctx) {
          const ids = ctx.panel.group.panels.filter(panel => panel !== ctx.panel && !ctx.locks.isLocked(panel.id)).map(panel => panel.id);
          reviewDrafts(ids).then(keep => { if (keep && api.getPanel(ctx.panel.id)) command.run(ctx); });
        }
      }),
      // The strip scrolls and fades instead of listing hidden tabs in a drop-down (design TabsRedo); every
      // open tab stays reachable with the arrow keys, the wheel and the New tab catalog.
      dockview: { theme: materialTheme(), disableTabsOverflowList: true, createRightHeaderActionComponent: headerActions, createComponent() {
        const element = document.createElement('div'); element.className = 'workspace-pane';
        return { element, init(p) {
          const model = models.get(p.api.id);
          if (!model) { element.textContent = title('Unavailable') + ': ' + p.api.id; return; }
          const mountContent = () => {
            let node = nodes.get(model.id);
            if (!node) {
              node = model.create(); nodes.set(model.id, node); node.classList.add('workspace-content');
              node.addEventListener('input', event => {
                const input = event.target;
                if (input.matches('textarea, [contenteditable=true], input:not([type]), input[type=text], input[type=password]') &&
                    !input.closest('[role=search], .search, .rxpanel')) drafts.add(model.id);
              });
              node.addEventListener('scroll', () => {
                if (moving || !node.clientHeight) return;
                scroll[model.id] = node.scrollTop;
                clearTimeout(scrollTimer); scrollTimer = setTimeout(saveScroll, 150);
              }, { passive: true });
            }
            if (node.parentElement !== element) {
              const top = Number(scroll[model.id]) || node.scrollTop;
              element.append(node);
              if (top > 0) requestAnimationFrame(() => { if (node.parentElement === element) node.scrollTop = top; });
            }
          };
          queueMicrotask(() => { if (p.api.isVisible && element.isConnected) mountContent(); });
          p.api.onDidVisibilityChange(e => { if (e.isVisible) mountContent(); });
        } };
      } },
      createDefaultLayout(api) {
        const ids = resetIds || initialOpen || [...models.keys()];
        for (const id of ids) add(api, id, true);
        if (ids.length) add(api, ids.includes(resetActive || initial) ? resetActive || initial : ids[0]);
      }
    });
    const api = dock.api;
    // Right-click a workspace tab: one menu, the shared context menu, with the docked workspace's own
    // tab commands as icon rows and pinning and locking as real switch rows (menuitemcheckbox).
    const TAB_ICON = { close: 'close', closeOthers: 'tab', moveToLeft: 'arrow_back', moveToRight: 'arrow_forward', moveToUp: 'arrow_upward', moveToDown: 'arrow_downward', splitRight: 'vertical_split', maximize: 'open_in_full' };
    if (window.MVLContext) {
      window.MVLContext.register('.dv-tab[data-tab-panel-id]', (tab) => {
        if (!dockEl.contains(tab)) return [];
        const p = api.getPanel(tab.dataset.tabPanelId); if (!p) return [];
        const ctx = { api, panel: p, pins: dock.pins, locks: dock.locks };
        return dock.commands.filter((c) => !c.keyboardOnly && (c.id === 'pin' || c.id === 'lock' || c.enabled(ctx))).map((c) => {
          const shortcut = c.shortcut && c.shortcut.display ? c.shortcut.display : '';
          if (c.id === 'pin') return { label: 'Pin this tab', shortcut, icon: 'push_pin', toggle: true, checked: () => dock.pins.isPinned(p.id), run: () => c.run(ctx) };
          if (c.id === 'lock') return { label: 'Lock this tab', shortcut, icon: 'lock', toggle: true, checked: () => dock.locks.isLocked(p.id), run: () => c.run(ctx) };
          return { label: typeof c.label === 'function' ? c.label(ctx) : String(c.label), shortcut, icon: TAB_ICON[c.id] || 'tab', quick: c.id === 'close', short: c.id === 'close' ? 'Close' : '', run: () => c.run(ctx) };
        });
      });
      // The docked workspace would open its own tab menu as well; this one replaces it.
      dockEl.addEventListener('contextmenu', (e) => {
        const tab = e.target.closest('.dv-tab[data-tab-panel-id]'); if (!tab) return;
        e.preventDefault(); e.stopPropagation(); window.MVLContext.open(e.target, e.clientX, e.clientY);
      }, true);
    }
    liveApi = api;
    compactBaseline = dock.compact?.wideLayout;
    new MutationObserver(() => api.updateOptions({ theme: materialTheme() }))
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const portable = () => window.MVLWorkspaceLayout.decode({
      version: 1, layout: logicalLayout(api.toJSON()), pinned: dock.pins.toJSON(), locked: dock.locks.toJSON()
    }, models);
    function exportLayout() {
      const value = portable(); delete value.missing; delete value.layout.panels;
      const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = 'workspace-layout.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const file = document.createElement('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true; host.append(file);
    // Tab titles follow the reader's language; a restored or imported layout brings English titles back.
    function relabel() {
      for (const panel of api.panels) {
        const model = models.get(panel.id), want = model && tabLabel(model.title);
        if (want && panel.title !== want) panel.api.setTitle(want);
      }
      decorateAll();
    }
    function applyLayout(value) {
      api.fromJSON(value.layout); dock.pins.fromJSON(value.pinned); dock.locks.fromJSON(value.locked); relabel();
    }
    file.onchange = async () => {
      const picked = file.files[0]; file.value = ''; if (!picked) return;
      try {
        if (picked.size > 512000) throw new Error('File exceeds 512 KB');
        const value = window.MVLWorkspaceLayout.decode(JSON.parse(await picked.text()), models);
        if (!(await reviewDrafts([...drafts]))) return;
        const prior = portable(); rememberPositions();
        try { applyLayout(value); } catch (err) { applyLayout(prior); throw err; }
        finally { restorePositions(); }
        dock.layouts?.save(); focusTab();
        say(title('Layout restored') + (value.missing.length ? '. ' + title('Unavailable destinations') + ': ' + value.missing.join(', ') : ''));
      } catch { say(title('Layout file could not be applied')); }
    };
    function nameGroup(panel) {
      const dlg = document.createElement('dialog'), input = document.createElement('input'), label = document.createElement('label');
      label.textContent = title('Group name'); label.append(input); input.maxLength = 100;
      const form = document.createElement('form'); form.method = 'dialog'; form.append(label); dlg.append(form);
      for (const action of ['Apply','Cancel']) { const b = document.createElement('button'); b.value = action; b.textContent = title(action); form.append(b); }
      dlg.addEventListener('close', () => {
        if (dlg.returnValue === 'Apply' && input.value.trim()) {
          window.MaterialDockview.createNamedTabGroup({ api, panelIds: [panel.id], name: input.value.trim() });
        }
        dlg.remove(); focusTab();
      });
      document.body.append(dlg); dlg.showModal(); input.focus();
    }
    // Retired destinations are excluded when a saved layout predates this version.
    for (const p of api.panels.slice()) if (!models.has(p.id)) p.api.close();
    if (Array.isArray(known)) for (const id of models.keys()) if (!known.includes(id)) add(api, id, true);
    record();
    const selected = () => api.activePanel;
    function focusTab() {
      requestAnimationFrame(() => {
        const group = selected()?.group;
        const tab = group?.element.querySelector('.dv-tab.dv-active-tab, [role=tab][aria-selected=true]');
        if (tab) { if (tab.tabIndex < 0) tab.tabIndex = 0; tab.focus({ preventScroll: true }); }
      });
    }
    const open = id => { const panel = add(api, id); if (panel) focusTab(); return panel; };
    const restore = () => { for (const id of models.keys()) if (!api.getPanel(id)) add(api, id, true); focusTab(); };
    function newTab() {
      if (catalog) { catalog(); return; }
      const extra = catalogExtras(window.MVL?.getSettingsDialog?.(), () => {
        const trigger = document.querySelector('#settingsBtn');
        if (trigger) trigger.click(); else window.MVL?.settingsDialog?.();
      });
      if (extraDestinations) extra.push(...extraDestinations());
      window.MVLTabs.catalog({
        title: title('New tab'), items: () => [...models.values()].map(d => ({
          id: d.id, label: d.title, group: d.category || title('Workspace'), closed: !api.getPanel(d.id)
        })).concat(extra),
        onPick(id) { const route = extra.find(item => item.id === id); if (route) route.run(); else open(id); }, onOpenAll: restore
      });
    }
    if (newTabKey === 'own') document.addEventListener('keydown', e => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 't' || e.key === 'T') && !document.querySelector('.scrim, .onb, dialog[open]')) { e.preventDefault(); newTab(); }
    });
    // The groups of the wide layout, also while a phone-width window shows them as one.
    function groupList() {
      const wide = dock.compact?.isCompact && logicalLayout(api.toJSON());
      const groups = [];
      if (wide) {
        const visit = node => {
          if (node.type === 'branch') node.data.forEach(visit);
          else groups.push(node.data.views.filter(id => api.getPanel(id)));
        };
        visit(wide.grid.root);
      } else api.groups.forEach(g => groups.push(g.panels.map(panel => panel.id)));
      return groups.filter(group => group.length);
    }
    // Arrange tabs: a Material 3 menu (shared/contextmenu.js) with every layout action, the docked
    // workspace's own tab and navigation commands, and a Go to group section when there are groups.
    const COMMAND_ICON = { close: 'close', closeOthers: 'cancel_presentation', pin: 'push_pin', lock: 'lock', moveToLeft: 'arrow_back', moveToRight: 'arrow_forward',
      moveToUp: 'arrow_upward', moveToDown: 'arrow_downward', maximize: 'open_in_full', nextTab: 'keyboard_double_arrow_right', previousTab: 'keyboard_double_arrow_left',
      nextGroup: 'skip_next', previousGroup: 'skip_previous' };
    function arrangeItems() {
      const p = selected(), several = api.groups.length > 1, items = [];
      const item = (id, text, icon, enabled, more) => items.push({ label: title(text), icon, disabled: !enabled, run: () => arrange(id), ...more });
      item('right', 'Split right', 'vertical_split', !!p && p.group.panels.length > 1);
      item('below', 'Split below', 'horizontal_split', !!p && p.group.panels.length > 1);
      item('move', 'Move to next group', 'move_group', !!p && several);
      item('widen', 'Widen group', 'width_wide', several, { separatorBefore: true });
      item('narrow', 'Narrow group', 'width_normal', several);
      item('taller', 'Increase group height', 'expand', several);
      item('shorter', 'Reduce group height', 'compress', several);
      item('name', 'Name tab group', 'label', !!p);
      if (p) {
        const ctx = { api, panel: p, pins: dock.pins, locks: dock.locks };
        const names = window.MaterialDockview.getMaterialLabels(materialLocale()).commands;
        const localized = [...window.MaterialDockview.createMaterialTabCommands(names), ...window.MaterialDockview.createMaterialNavigationCommands(names)];
        localized.filter(command => command.id !== 'splitRight').forEach((command, i) => {
          const live = dock.commands.find(c => c.id === command.id) || command;
          const row = { label: command.label(ctx), icon: COMMAND_ICON[command.id] || 'tab', shortcut: command.shortcut?.display || '',
            separatorBefore: i === 0 || !!command.separatorBefore, disabled: !command.enabled(ctx), run: () => arrange('cmd:' + command.id) };
          if (command.id === 'pin') Object.assign(row, { toggle: true, checked: () => dock.pins.isPinned(p.id), run: () => live.run(ctx) });
          if (command.id === 'lock') Object.assign(row, { toggle: true, checked: () => dock.locks.isLocked(p.id), run: () => live.run(ctx) });
          items.push(row);
        });
      }
      item('close-group', 'Close group', 'tab_close', !!p, { separatorBefore: true });
      item('restore', 'Restore closed tabs', 'reopen_window', api.panels.length < models.size);
      item('export', 'Export layout', 'ios_share', true, { separatorBefore: true });
      item('import', 'Import layout', 'upload', true);
      item('reset', 'Reset layout', 'restart_alt', true);
      const groups = groupList();
      if (groups.length > 1) groups.forEach((ids, i) => {
        const id = ids.includes(p?.id) ? p.id : ids[0];
        items.push({ label: title('Go to group') + ' ' + (i + 1) + ': ' + tabLabel(models.get(id)?.title || id), icon: 'tab_group', radio: true,
          checked: ids.includes(p?.id), separatorBefore: i === 0, run: () => { api.getPanel(id)?.api.setActive(); focusTab(); } });
      });
      return items;
    }
    async function arrange(id) {
      const p = selected();
      const closing = id === 'reset' ? [...drafts] : id === 'close-group' ? (p?.group.panels || []).map(panel => panel.id) : [];
      if (closing.length && !(await reviewDrafts(closing))) return;
      rememberPositions();
      if (id === 'export') exportLayout();
      else if (id === 'import') file.click();
      else if (id === 'name' && p) nameGroup(p);
      else if (id === 'restore') restore();
      else if (id === 'reset') {
        resetIds = api.panels.map(panel => panel.id); resetActive = p?.id;
        try { dock.resetLayout(); } finally { resetIds = undefined; resetActive = undefined; }
        relabel();
      }
      else if (p) {
        const ctx = { api, panel: p, pins: dock.pins, locks: dock.locks };
        if (id === 'right' || id === 'below') p.api.moveTo({ group: p.group, position: id });
        else if (id === 'widen' || id === 'narrow') p.group.api.setSize({ width: Math.max(80, p.group.api.width + (id === 'widen' ? 48 : -48)) });
        else if (id === 'taller' || id === 'shorter') p.group.api.setSize({ height: Math.max(80, p.group.api.height + (id === 'taller' ? 48 : -48)) });
        else if (id === 'move') p.api.moveTo({ group: api.groups[(api.groups.indexOf(p.group) + 1) % api.groups.length] });
        else if (id === 'close-group') for (const panel of p.group.panels.slice()) { if (!dock.locks.isLocked(panel.id)) panel.api.close(); }
        else { const cmd = dock.commands.find(c => 'cmd:' + c.id === id); if (cmd?.enabled(ctx)) cmd.run(ctx); }
      }
      restorePositions(); focusTab();
    }
    // The active tab is always scrolled into view in its strip.
    function reveal() {
      requestAnimationFrame(() => {
        for (const g of api.groups) {
          const tab = g.element.querySelector('.dv-tab.dv-active-tab');
          const strip = tab?.closest('.dv-tabs-container');
          if (!strip) continue;
          const t = tab.offsetLeft, w = tab.offsetWidth;
          if (t < strip.scrollLeft) strip.scrollLeft = t;
          else if (t + w > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = t + w - strip.clientWidth + 40;
        }
      });
    }
    if (invalidSaved) say(title('Saved layout could not be restored'));
    api.onDidActivePanelChange(({ panel }) => { reveal(); if (onActivate) onActivate(panel?.id || ''); });
    let pending = false;
    const scheduleSync = () => {
      if (!onOpenChange || pending) return;
      pending = true;
      queueMicrotask(() => { pending = false; onOpenChange(api.panels.map(panel => panel.id)); });
    };
    api.onDidAddPanel(scheduleSync); api.onDidRemovePanel(scheduleSync);
    api.onWillDragPanel(rememberPositions);
    api.onDidMovePanel(restorePositions);
    dockEl.addEventListener('dragend', restorePositions);
    dockEl.addEventListener('keydown', e => {
      if (e.altKey && e.shiftKey) { rememberPositions(); queueMicrotask(restorePositions); }
    }, true);
    dock.compact?.onDidChange(({compact, restored}) => {
      if (compact) compactBaseline = dock.compact.wideLayout;
      else {
        const before = compactBaseline;
        compactBaseline = undefined;
        if (before && !restored) {
          const active = api.activePanel?.id;
          const layout = window.MVLWorkspaceLayout.reconcileCompact(before, api.toJSON(), active);
          rememberPositions();
          try {
            api.fromJSON(layout);
            if (active) api.getPanel(active)?.api.setActive();
          } finally { restorePositions(); }
        }
      }
      relabel(); reveal();
    });
    window.MVLI18n?.onChange(() => {
      for (const set of actionSets) labelActions(set);
      relabel();
    });
    const fit = () => { if (dockEl.clientWidth && dockEl.clientHeight) api.layout(dockEl.clientWidth, dockEl.clientHeight); };
    new ResizeObserver(fit).observe(dockEl);
    window.addEventListener('pagehide', () => dock.layouts?.save());
    fit(); relabel(); reveal();
    return {
      open, api, dock, node: id => nodes.get(id), refreshIcons: decorateAll, newTab,
      register(model) { if (!models.has(model.id)) { models.set(model.id, model); record(); } },
      forget(id) { api.getPanel(id)?.api.close(); models.delete(id); nodes.delete(id); delete scroll[id]; record(); }
    };
  }
  window.MVLWorkspace = { mount, catalogExtras };
})();
