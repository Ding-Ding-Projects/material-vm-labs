'use strict';
// A portable layout contains only the grid, known destination IDs and tab preferences.
// Reconstruct the dock model explicitly. Executable component names, parameters,
// unrelated URLs and floating windows never enter the renderer from a layout file.
(() => {
  const MAX = 1200;
  const fail = () => { throw new Error('Invalid workspace layout'); };
  function decode(input, destinations) {
    if (input?.version !== 1 || !input.layout?.grid) fail();
    const { grid, activeGroup } = input.layout;
    if (!['HORIZONTAL', 'VERTICAL'].includes(grid.orientation)) fail();
    const panels = Object.create(null), seen = new Set(), groups = new Set(), missing = [];
    const idOk = id => typeof id === 'string' && id.length > 0 && id.length <= 512 &&
      !['__proto__', 'constructor', 'prototype'].includes(id) && !/[\u0000-\u001f]/.test(id);
    const size = n => Number.isFinite(n) && n >= 0 && n <= 65536 ? n : fail();
    let count = 0;
    function rebuild(node, depth = 0) {
      if (!node || depth > 30 || ++count > MAX) fail();
      const shape = { type: node.type };
      if (node.size !== undefined) shape.size = size(node.size);
      if (node.type === 'branch') {
        if (!Array.isArray(node.data) || node.data.length > MAX) fail();
        shape.data = node.data.map(child => rebuild(child, depth + 1)).filter(Boolean);
        return shape.data.length || depth === 0 ? shape : null;
      }
      if (node.type !== 'leaf' || !idOk(node.data?.id) || groups.has(node.data.id) || !Array.isArray(node.data.views)) fail();
      const group = node.data;
      groups.add(group.id);
      if (seen.size + group.views.length > MAX) fail();
      const views = [];
      for (const id of group.views) {
        if (!idOk(id) || seen.has(id)) fail();
        seen.add(id);
        const model = destinations.get(id);
        if (!model) { missing.push(id); continue; }
        views.push(id); panels[id] = { id, title: model.title, contentComponent: 'destination', tabComponent: 'material-tab' };
      }
      if (!views.length) return null;
      const data = { id: group.id, views, activeView: views.includes(group.activeView) ? group.activeView : views[0] };
      if (group.tabGroups !== undefined) {
        if (!Array.isArray(group.tabGroups) || group.tabGroups.length > MAX) fail();
        const chipIds = new Set();
        data.tabGroups = group.tabGroups.map(chip => {
          if (!idOk(chip?.id) || chipIds.has(chip.id) || !Array.isArray(chip.panelIds) || chip.panelIds.length > MAX) fail();
          chipIds.add(chip.id);
          const color = ['primary','secondary','tertiary','error','green','blue','amber','teal','outline'].includes(chip.color) ? chip.color : 'primary';
          const label = typeof chip.label === 'string' ? chip.label.slice(0, 100) : '';
          return {id: chip.id, label, color, collapsed: chip.collapsed === true, panelIds: chip.panelIds.filter(id => views.includes(id))};
        }).filter(chip => chip.panelIds.length);
      }
      return { ...shape, data };
    }
    const root = rebuild(grid.root);
    if (!root || (seen.size && !Object.keys(panels).length)) throw new Error('No matching destinations');
    const layout = { grid: { root, orientation: grid.orientation, width: size(grid.width), height: size(grid.height) }, panels };
    if (groups.has(activeGroup)) layout.activeGroup = activeGroup;
    function selected(ids) {
      if (ids === undefined) return [];
      if (!Array.isArray(ids) || ids.length > MAX) fail();
      return [...new Set(ids.filter(id => Object.hasOwn(panels, id)))];
    }
    return { version: 1, layout, pinned: selected(input.pinned), locked: selected(input.locked), missing };
  }
  // Compact mode changes the view, not the identity or order of existing wide groups.
  function reconcileCompact(wide, current, selected) {
    const panels = current.panels;
    const kept = new Set();
    const leaves = [];
    function prune(node) {
      if (node.type === 'branch') {
        const children = node.data.map(prune).filter(Boolean);
        return children.length ? {...node, data:children} : null;
      }
      const views = node.data.views.filter(id => Object.hasOwn(panels,id));
      if (!views.length) return null;
      for (const id of views) kept.add(id);
      const data = {...node.data, views, activeView:views.includes(node.data.activeView) ? node.data.activeView : views[0]};
      if (data.tabGroups) data.tabGroups = data.tabGroups.map(chip => ({
        ...chip, panelIds:chip.panelIds.filter(id => views.includes(id))
      })).filter(chip => chip.panelIds.length);
      leaves.push(data);
      return {...node, data};
    }
    const root = prune(wide.grid.root);
    if (!root) return current;
    const destination = leaves.find(group => group.views.includes(selected)) ||
      leaves.find(group => group.id === wide.activeGroup) || leaves[0];
    for (const id of Object.keys(panels)) if (!kept.has(id)) destination.views.push(id);
    if (destination.views.includes(selected)) destination.activeView = selected;
    return {...wide, grid:{...wide.grid,root}, panels, activeGroup:destination.id};
  }
  const codec = { decode, reconcileCompact };
  if (typeof module !== 'undefined' && module.exports) module.exports = codec;
  else window.MVLWorkspaceLayout = codec;
})();
