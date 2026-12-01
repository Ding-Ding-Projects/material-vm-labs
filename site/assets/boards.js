// Example switches and copy buttons on the pages compiled from the design boards.
(() => {
  document.querySelectorAll('[data-board]').forEach((group) => {
    const buttons = [...group.querySelectorAll('[data-board-show]')];
    buttons.forEach((b) => b.addEventListener('click', () => {
      buttons.forEach((x) => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('tonal', on); x.classList.toggle('outlined', !on); });
      group.querySelectorAll('[data-board-state]').forEach((s) => { s.hidden = s.dataset.boardState !== b.dataset.boardShow; });
    }));
  });
  document.querySelectorAll('[data-board-copy]').forEach((b) => b.addEventListener('click', async () => {
    const code = b.parentElement.querySelector('code');
    const toast = document.querySelector('.toast');
    let text = 'Copied';
    try { await navigator.clipboard.writeText(code.textContent); } catch { text = 'Copying was blocked by the browser.'; }
    b.setAttribute('aria-label', text);
    if (toast) { toast.textContent = text; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 2400); }
    setTimeout(() => b.setAttribute('aria-label', 'Copy the command'), 2400);
  }));
})();
