'use strict';
// The docking engine owns layout. Each destination owns one durable DOM node,
// including while its tab is closed or a narrow layout is being restored.
(() => {
  const labels = {
    'New tab': '新增分頁', 'Arrange tabs': '排列分頁', 'Split right': '向右分割', 'Split below': '向下分割',
    'Move to next group': '移去下一組', 'Close group': '關閉群組', 'Restore closed tabs': '重新開啟已關閉分頁',
    'Reset layout': '重設版面', 'Active group': '目前群組', 'Group': '群組', 'Workspace': '工作區'
  };
  function title(text) {
    const mode = window.MVLI18n?.mode() || 'en';
    const zh = labels[text] || window.MVLI18n?.translate(text) || text;
    return mode === 'yue' ? zh : mode === 'bi' && zh !== text ? text + ' · ' + zh : text;
  }
  function mount(host, { identity, destinations, initial, initialOpen, onActivate, onOpenChange, catalog }) {
    const models = new Map(destinations.map(d => [d.id, d]));
    if (!identity || !models.size || models.size !== destinations.length) throw new Error('A workspace needs a stable identity and unique destinations.');
    const nodes = new Map();
    const viewKey = 'mvl.workspace.scroll.v1.' + identity;
    let scroll = {};
    try { scroll = JSON.parse(localStorage.getItem(viewKey) || '{}') || {}; } catch { /* use defaults */ }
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
    const bar = document.createElement('div'); bar.className = 'workspace-tools';
    const dockEl = document.createElement('div'); dockEl.className = 'workspace-dock';
    host.classList.add('workspace-host'); host.append(bar, dockEl);
    const refs = [];
    function button(label, action) {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'btn sm';
      el.textContent = title(label); el.onclick = action; refs.push([el, label]); bar.append(el); return el;
    }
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
      return api.addPanel({ id, component: 'destination', title: model.title, inactive,
        position: group ? { referenceGroup: group, direction: 'within', index: group.panels.length } : undefined });
    }
    const locale = window.MVLI18n?.mode() || 'en';
    const dock = window.MaterialDockview.createMaterialDockview(dockEl, {
      personId: identity, locale: locale === 'bi' ? 'en-yue' : locale,
      dockview: { createComponent() {
        const element = document.createElement('div'); element.className = 'workspace-pane';
        return { element, init(p) {
          const model = models.get(p.api.id);
          if (!model) { element.textContent = title('Unavailable') + ': ' + p.api.id; return; }
          const mountContent = () => {
            let node = nodes.get(model.id);
            if (!node) {
              node = model.create(); nodes.set(model.id, node); node.classList.add('workspace-content');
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
        const ids = initialOpen || [...models.keys()];
        for (const id of ids) add(api, id, true);
        if (ids.length) add(api, ids.includes(initial) ? initial : ids[0]);
      }
    });
    const api = dock.api;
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
    button('New tab', () => catalog ? catalog() : window.MVLTabs.catalog({
      title: title('New tab'), items: () => [...models.values()].map(d => ({ id: d.id, label: d.title, group: d.category || title('Workspace'), closed: !api.getPanel(d.id) })),
      onPick: open, onOpenAll: restore
    }));
    const arrange = document.createElement('select'); arrange.setAttribute('aria-label', title('Arrange tabs')); bar.append(arrange);
    const groupPicker = document.createElement('select'); groupPicker.setAttribute('aria-label', title('Active group')); bar.append(groupPicker);
    function menu() {
      const p = selected(); arrange.replaceChildren(new Option(title('Arrange tabs'), ''));
      const custom = [
        ['right', 'Split right', !!p && p.group.panels.length > 1],
        ['below', 'Split below', !!p && p.group.panels.length > 1],
        ['move', 'Move to next group', !!p && api.groups.length > 1],
        ['close-group', 'Close group', !!p], ['restore', 'Restore closed tabs', api.panels.length < models.size],
        ['reset', 'Reset layout', true]
      ];
      for (const [id, text, enabled] of custom) { const option = new Option(title(text), id); option.disabled = !enabled; arrange.add(option); }
      if (p) {
        const ctx = { api, panel: p, pins: dock.pins, locks: dock.locks };
        for (const command of dock.commands) {
          if (command.id === 'splitRight') continue;
          const option = new Option(command.label(ctx), 'cmd:' + command.id); option.disabled = !command.enabled(ctx); arrange.add(option);
        }
      }
      groupPicker.replaceChildren();
      api.groups.forEach((g, i) => groupPicker.add(new Option(title('Group') + ' ' + (i + 1) + ': ' + (g.activePanel?.title || ''), g.id, false, g === p?.group)));
      groupPicker.hidden = api.groups.length < 2;
    }
    groupPicker.onchange = () => { api.groups.find(g => g.id === groupPicker.value)?.activePanel?.api.setActive(); focusTab(); };
    arrange.onchange = () => {
      const id = arrange.value, p = selected();
      rememberPositions();
      if (id === 'restore') restore();
      else if (id === 'reset') dock.resetLayout();
      else if (p) {
        const ctx = { api, panel: p, pins: dock.pins, locks: dock.locks };
        if (id === 'right' || id === 'below') p.api.moveTo({ group: p.group, position: id });
        else if (id === 'move') p.api.moveTo({ group: api.groups[(api.groups.indexOf(p.group) + 1) % api.groups.length] });
        else if (id === 'close-group') for (const panel of p.group.panels.slice()) { if (!dock.locks.isLocked(panel.id)) panel.api.close(); }
        else { const cmd = dock.commands.find(c => 'cmd:' + c.id === id); if (cmd?.enabled(ctx)) cmd.run(ctx); }
      }
      restorePositions(); menu(); focusTab();
    };
    api.onDidActivePanelChange(({ panel }) => { menu(); if (onActivate) onActivate(panel?.id || ''); });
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
    api.onDidLayoutChange(menu);
    window.MVLI18n?.onChange(() => { for (const [el, label] of refs) el.textContent = title(label); menu(); });
    const fit = () => { if (dockEl.clientWidth && dockEl.clientHeight) api.layout(dockEl.clientWidth, dockEl.clientHeight); };
    new ResizeObserver(fit).observe(dockEl); fit(); menu();
    return {
      open, api, dock, node: id => nodes.get(id),
      register(model) { if (!models.has(model.id)) { models.set(model.id, model); record(); } },
      forget(id) { api.getPanel(id)?.api.close(); models.delete(id); nodes.delete(id); delete scroll[id]; record(); }
    };
  }
  window.MVLWorkspace = { mount };
})();
