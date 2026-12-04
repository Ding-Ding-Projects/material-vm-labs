'use strict';
// Soft glass behaviour for every page: the language buttons in the top bar, the motion class that
// lets the colour field drift, the pause button for the floating hero cards, and the canvas filter
// on the Design canvas page. Nothing here fetches anything.
(function () {
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const root = document.documentElement;
  const sysReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => {
    const m = root.getAttribute('data-reduce-motion');
    return m === 'true' ? true : m === 'false' ? false : sysReduce.matches;
  };

  // ---------- motion: the site's Motion setting and the system setting both stop it ----------
  const PAUSE_KEY = 'mvl-site-glass-paused';
  const pause = $('.float-pause');
  let paused = false;
  try { paused = localStorage.getItem(PAUSE_KEY) === '1'; } catch { /* storage may be unavailable */ }
  function applyMotion() {
    root.classList.toggle('motion-ok', !reduced());
    root.toggleAttribute('data-glass-paused', paused);
    if (pause) {
      pause.hidden = reduced();
      pause.setAttribute('aria-pressed', String(paused));
      $('.float-pause-label', pause).textContent = paused ? 'Play animation' : 'Pause animation';
    }
  }
  if (pause) pause.addEventListener('click', () => {
    paused = !paused;
    try { localStorage.setItem(PAUSE_KEY, paused ? '1' : '0'); } catch { /* the choice lasts for this page */ }
    applyMotion();
  });
  sysReduce.addEventListener('change', applyMotion);
  new MutationObserver(applyMotion).observe(root, { attributes: true, attributeFilter: ['data-reduce-motion'] });
  applyMotion();

  // ---------- language buttons in the top bar ----------
  const seg = $('.lang-seg');
  if (seg && window.MVLI18n) {
    seg.hidden = false;
    const buttons = $$('[data-lang-pick]', seg);
    const sync = () => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.langPick === window.MVLI18n.mode())); };
    seg.addEventListener('click', (e) => { const b = e.target.closest('[data-lang-pick]'); if (b) { window.MVLI18n.setMode(b.dataset.langPick); sync(); } });
    seg.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const i = buttons.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault();
      buttons[(i + (e.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length].focus();
    });
    if (window.MVLI18n.onChange) window.MVLI18n.onChange(sync);
    sync();
  }

  // ---------- Design canvas page: show one canvas or all ----------
  const filter = $('.cv-filter');
  if (filter) {
    const chips = $$('[data-canvas-filter]', filter);
    const status = $('.cv-status');
    filter.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-canvas-filter]');
      if (!chip) return;
      const want = chip.dataset.canvasFilter;
      for (const c of chips) c.setAttribute('aria-pressed', String(c === chip));
      let boards = 0, canvases = 0;
      for (const s of $$('.cv-canvas')) {
        const on = want === 'all' || s.dataset.canvas === want;
        s.hidden = !on;
        if (on) { canvases++; boards += $$('.cv-card', s).length; }
      }
      if (status) status.textContent = want === 'all' ? `Showing all ${canvases} canvases, ${boards} boards.` : `Showing one canvas, ${boards} boards.`;
    });
  }
})();
