import test from 'node:test';
import assert from 'node:assert/strict';
import '../companion/renderer/manager/workspace-dock.js';

test('the standalone manager can omit the local docking bundle', () => {
  assert.equal(globalThis.MVLWorkspaceDock.connect({}), null);
});

test('reconcile restored panels, reopen exact machine IDs and reset the layout', () => {
  const id = 'm:Lab:測試 01';
  let items = [{ id: 'machines', label: 'Machines' }, { id, label: 'Lab' }];
  let resetCount = 0;
  const api = {
    panels: [{id:'obsolete'}],
    addPanel({id}) { this.panels.push({ id, api: {setActive: () => { this.activePanel = this.getPanel(id); }} }); },
    removePanel(panel) { this.panels = this.panels.filter(item => item !== panel); },
    getPanel(id) { return this.panels.find(panel => panel.id === id); },
    onDidActivePanelChange: () => ({dispose() {}}),
    onDidRemovePanel: () => ({dispose() {}})
  };
  const engine = { createMaterialDockview(host, options) {
    assert.equal(options.personId, 'test-profile');
    return {api, resetLayout() { resetCount++; api.panels = []; options.createDefaultLayout(api); }, dispose() {}};
  } };
  const dock = globalThis.MVLWorkspaceDock.connect({engine, host: {}, items: () => items, personId:'test-profile'});
  dock.sync(id);
  assert.deepEqual(api.panels.map(panel => panel.id), ['machines', id]);
  assert.equal(api.activePanel.id, id);
  items = items.slice(0, 1);
  dock.sync('machines');
  assert.equal(api.getPanel(id), undefined);
  items.push({ id, label: 'Lab' });
  dock.reset(id);
  assert.equal(resetCount, 1);
  assert.equal(api.activePanel.id, id);
  dock.dispose();
});
