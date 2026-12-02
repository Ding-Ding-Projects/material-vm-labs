/* Optional adapter for a locally bundled Material docking engine. */
(function (root) {
  'use strict';
  function connect({ engine, host, parking, items, pageFor, select, close, personId }) {
    if (typeof engine?.createMaterialDockview !== 'function') return null;
    const pages = new Map();
    let syncing = true;
    const defaults = (api) => {
      for (const { id, label } of items()) api.addPanel({ id, title: label, component: 'workspace-page' });
    };
    function park() {
      for (const page of pages.values()) parking.append(page);
      pages.clear();
    }
    let dock;
    try {
      dock = engine.createMaterialDockview(host, {
        personId,
        createDefaultLayout: defaults,
        dockview: {
          createComponent() {
            const element = host.ownerDocument.createElement('div');
            element.className = 'workspace-pane';
            let id;
            return { element, init({ api }) {
              id = api.id;
              if (!items().some(item => item.id === api.id)) return;
              const page = pageFor(api.id);
              pages.set(api.id, page);
              element.append(page);
            }, dispose() {
              const page = element.firstElementChild;
              if (page) parking.append(page);
              pages.delete(id);
            } };
          }
        }
      });
    } catch (error) { park(); throw error; }
    const api = dock.api;
    const subscriptions = [
      api.onDidActivePanelChange(panel => { if (!syncing && panel) select(panel.id); }),
      api.onDidRemovePanel(panel => { if (!syncing && items().some(item => item.id === panel.id)) close(panel.id); })
    ];
    syncing = false;
    function sync(active) {
      syncing = true;
      try {
        const current = items();
        const ids = new Set(current.map(item => item.id));
        for (const panel of [...api.panels]) if (!ids.has(panel.id)) api.removePanel(panel);
        for (const { id, label } of current) {
          if (!api.getPanel(id)) api.addPanel({ id, title: label, component: 'workspace-page' });
          const page = pages.get(id);
          if (page) page.hidden = false;
        }
        if (active && api.activePanel?.id !== active) api.getPanel(active)?.api.setActive();
        host.hidden = !current.length;
      } finally { syncing = false; }
    }
    return { sync, reset(active) {
      syncing = true;
      try { dock.resetLayout(); } finally { syncing = false; }
      sync(active);
    }, dispose() {
      syncing = true;
      for (const sub of subscriptions) sub.dispose();
      park();
      dock.dispose();
    } };
  }
  root.MVLWorkspaceDock = { connect };
})(globalThis);
