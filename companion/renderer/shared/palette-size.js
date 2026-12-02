'use strict';
// Storage may be disabled. The display choice still works for the current window.
window.MVLPaletteSize = {
  attach(dialog) {
    const button = dialog.querySelector('[data-palette-expand]');
    const key = 'mvl.palette.size';
    const apply = (full) => {
      dialog.dataset.size = full ? 'full' : 'card';
      button.setAttribute('aria-pressed', String(full));
    };
    let saved;
    try { saved = localStorage.getItem(key); } catch { /* session-only */ }
    apply(saved === 'full');
    button.addEventListener('click', () => {
      apply(dialog.dataset.size !== 'full');
      try { localStorage.setItem(key, dialog.dataset.size); } catch { /* session-only */ }
    });
  }
};
