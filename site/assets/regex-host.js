'use strict';
(() => {
  const dialog = document.querySelector('#site-regex-workbench');
  const content = dialog.querySelector('[data-tool]');
  const feedback = dialog.querySelector('[data-feedback]');
  let workbench;
  window.MVLTools = {
    register(tool) { workbench = tool; },
    open() {
      if (dialog.open) workbench.unmount();
      content.replaceChildren();
      feedback.textContent = '';
      workbench.mount(content, {
        toast(message) { feedback.textContent = message; },
        confirm({ action, affected }) { return window.confirm(action + '\n' + affected); }
      });
      if (!dialog.open) dialog.showModal();
    },
    close() { dialog.close(); }
  };
  dialog.querySelector('[data-dismiss]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    workbench.unmount();
    content.replaceChildren();
  });
})();
