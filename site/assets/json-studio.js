'use strict';
(() => {
  const tools = new Map();
  const host = document.getElementById('studio-workspace');
  const controls = [...document.querySelectorAll('[data-studio-tool]')];
  let active;
  function open(id) {
    const tool = tools.get(id);
    if (!tool || tool === active) return;
    active?.unmount();
    const panel = document.createElement('div');
    host.replaceChildren(panel);
    active = tool;
    for (const button of controls) button.setAttribute('aria-pressed', String(button.dataset.studioTool === id));
    tool.mount(panel, {});
  }
  window.MVLTools = { register(tool) { tools.set(tool.id, tool); }, open };
  for (const button of controls) button.addEventListener('click', () => open(button.dataset.studioTool));
  document.addEventListener('DOMContentLoaded', () => open('json-editor'), { once: true });
})();
