'use strict';
// The Colour picker tool: the one shared infinite picker and translator (shared/colour-picker.js,
// used by every colour choice in the apps and the site) with opacity, the app accent, and saved
// colours that export and import as a file.
// The animated rainbow is one of the choices: a sentinel value (never a colour string, never in the
// saved palette) animated in the stylesheet around the hue wheel, with one global duration derived
// from a speed level, settling on one hue when motion is reduced.
(function () {
  const C = window.MVLPersonalCore;
  const { esc, store, history } = C;
  const PALETTE_KEY = 'mvl-colour-palette', ACCENT_KEY = 'mvl-accent';
  const listeners = new Set();

  // ---------- global rainbow speed: the shared engine in shared/colour-picker.js ----------
  const RB = () => window.MVLColourPicker && window.MVLColourPicker.rainbow;
  const level = () => (RB() ? RB().level() : 3);
  function applyRainbow() { if (RB()) RB().apply(); }
  function syncRainbow() { if (RB()) RB().sync(); }
  function setLevel(n) { if (RB()) RB().setLevel(n); for (const f of listeners) { try { f(); } catch { /* ignore */ } } }

  // ---------- app accent (one consumer of the picker) ----------
  function applyAccent() {
    let el = document.getElementById('mvl-accent-style');
    const v = store.get(ACCENT_KEY, '');
    if (!v) { if (el) el.remove(); syncRainbow(); return; }
    let primary, on;
    if (C.isRainbow(v)) { primary = 'hsl(var(--mvl-rainbow-hue) 72% 42%)'; on = '#ffffff'; }
    else { const p = C.parse(v); if (!p) { store.del(ACCENT_KEY); if (el) el.remove(); return; } const c = C.clip(p.color); primary = C.format(c, 'hex'); on = C.contrast(c, { r: 1, g: 1, b: 1, a: 1 }) >= C.contrast(c, { r: 0, g: 0, b: 0, a: 1 }) ? '#ffffff' : '#000000'; }
    if (!el) { el = document.createElement('style'); el.id = 'mvl-accent-style'; document.head.append(el); }
    el.textContent = `:root{--md-sys-color-primary:${primary} !important;--md-sys-color-on-primary:${on} !important;}`;
    syncRainbow();
  }

  // ---------- the picker: the one shared component (shared/colour-picker.js) ----------
  // Kept as MVLPersonal.color.picker for the appearance editor and the logo tool. Opacity and the
  // animated rainbow are on; onChange gets '#RRGGBB', '#RRGGBBAA' or the rainbow sentinel.
  function picker(opts) {
    opts = opts || {};
    if (!window.MVLColourPicker) { const el = document.createElement('p'); el.className = 'small'; el.textContent = 'The colour picker is not loaded in this window.'; return { el, get: () => opts.value || '', set: () => false }; }
    const p = window.MVLColourPicker.inline({ value: opts.value, title: opts.title || 'Colour', alpha: true, rainbow: true, presets: opts.presets, onInput: (v) => { if (opts.onChange) opts.onChange(v); } });
    return { el: p.el, get: p.get, set: (v) => p.set(v) };
  }

  // ---------- saved colours (presets) ----------
  const palette = () => { const p = store.get(PALETTE_KEY, []); return Array.isArray(p) ? p.filter((v) => !C.isRainbow(v) && C.parse(v)).slice(0, 32) : []; };
  function presets(getValue, setValue) {
    const box = document.createElement('div');
    box.className = 'cp-presets';
    box.innerHTML = `<h4>Your colours</h4><div data-cps-search></div><div class="cp-swatches" data-cps-list role="list"></div><p class="small" data-cps-empty></p>
<div class="row"><button type="button" class="btn" data-cps-save>Save this colour</button><button type="button" class="btn" data-cps-export>Export colours</button><label class="btn personal-file">Import colours<input type="file" accept="application/json,.json" data-cps-import></label><button type="button" class="btn" data-cps-clear>Clear saved colours</button></div><p class="small" role="status" data-cps-status></p>`;
    const $ = (s) => box.querySelector(s);
    const search = window.MVL && window.MVL.makeSearch ? window.MVL.makeSearch({ placeholder: 'Search saved colours', label: 'Search saved colours', onChange: () => draw() }) : null;
    if (search) $('[data-cps-search]').append(search.el);
    function draw() {
      const all = palette(), shown = all.filter((v) => !search || !search.active() || search.test(v + ' ' + (C.format(C.parse(v).color, 'named') || '')));
      $('[data-cps-list]').innerHTML = shown.map((v) => `<button type="button" role="listitem" class="swatch" data-cps-pick="${esc(v)}" aria-label="Use ${esc(v)}" title="${esc(v)}"><i style="background:${esc(v)}"></i></button>`).join('');
      $('[data-cps-empty]').textContent = all.length ? (shown.length ? '' : 'No saved colour matches.') : 'No saved colours yet.';
      if (search) search.setStatus(shown.length + ' of ' + all.length);
    }
    const status = (m) => { $('[data-cps-status]').textContent = m; };
    box.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-cps-pick]'); if (p) { setValue(p.dataset.cpsPick); status('Using ' + p.dataset.cpsPick + '.'); }
      if (e.target.closest('[data-cps-save]')) { const v = getValue(); if (C.isRainbow(v)) { status('The animated rainbow is a special choice and is not saved into your colours list.'); return; } store.set(PALETTE_KEY, C.addToPalette(palette(), v)); history.add('color-picker', 'save', 'Colour saved'); draw(); status('Saved ' + v + '.'); }
      if (e.target.closest('[data-cps-export]')) { C.download('mvl-colours.json', JSON.stringify({ v: 1, kind: 'mvl-colour-presets', colours: palette() }, null, 2)); status('Exported ' + palette().length + ' colours.'); }
      if (e.target.closest('[data-cps-clear]')) {
        const ok = window.MVLSuperConfirm ? await C.confirm({ action: 'Clear every saved colour', affected: palette().length + ' saved colours in this app. Colours already applied stay applied.' }) : true;
        if (ok) { store.set(PALETTE_KEY, []); history.add('color-picker', 'clear', 'Saved colours cleared'); draw(); status('Saved colours cleared.'); }
      }
    });
    $('[data-cps-import]').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      try {
        const d = JSON.parse(await C.readTextFile(f, 64 * 1024));
        if (!d || d.v !== 1 || d.kind !== 'mvl-colour-presets' || !Array.isArray(d.colours)) throw new Error('This is not a Material VM Labs colours file.');
        const bad = d.colours.filter((v) => typeof v !== 'string' || !C.parse(v));
        if (bad.length) throw new Error(bad.length + ' entries are not readable colours, so nothing was imported.');
        let p = palette(); for (const v of d.colours) p = C.addToPalette(p, v);
        store.set(PALETTE_KEY, p); history.add('color-picker', 'import', 'Colours imported'); draw(); status('Imported ' + d.colours.length + ' colours.');
      } catch (ex) { status('Nothing was imported: ' + ex.message); }
    });
    draw();
    return box;
  }

  function control() {
    const box = document.createElement('section');
    box.className = 'personal-card personal-color';
    const id = 'pc-' + Math.random().toString(36).slice(2, 7);
    box.setAttribute('aria-labelledby', id);
    box.innerHTML = `<h3 id="${id}">Colour picker and accent</h3><p class="small">Pick any colour, translate it between notations, or use it as the app accent.</p><div data-pc-picker></div><div class="row"><button type="button" class="btn primary" data-pc-accent>Use as the app accent</button><button type="button" class="btn" data-pc-reset>Reset the accent</button></div><p class="small" role="status" data-pc-status></p><div data-pc-presets></div>`;
    const p = picker({ value: store.get(ACCENT_KEY, '') || getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim() || '#6750a4' });
    box.querySelector('[data-pc-picker]').append(p.el);
    box.querySelector('[data-pc-presets]').append(presets(p.get, (v) => p.set(v)));
    const st = box.querySelector('[data-pc-status]');
    box.querySelector('[data-pc-accent]').addEventListener('click', () => { store.set(ACCENT_KEY, p.get()); applyAccent(); history.add('color-picker', 'accent', 'App accent set'); st.textContent = C.isRainbow(p.get()) ? 'The accent is now the animated rainbow.' : 'The accent is now ' + p.get() + '.'; });
    box.querySelector('[data-pc-reset]').addEventListener('click', () => { store.del(ACCENT_KEY); applyAccent(); history.add('color-picker', 'accent-reset', 'App accent reset'); st.textContent = 'The accent follows the seed colour again.'; });
    return box;
  }

  function init() {
    if (RB()) RB().use(() => { const ap = window.MVLPersonal && window.MVLPersonal.appearance; return C.isRainbow(store.get(ACCENT_KEY, '')) || !!(ap && Object.values(ap.edits()).some((e) => e && C.isRainbow(e.bg))); });
    applyRainbow(); applyAccent();
    setInterval(syncRainbow, 4000);
    if (window.MVLTools) window.MVLTools.register({ id: 'personal-color', title: 'Colour picker', group: 'Personal', summary: 'Infinite picker, translator, rainbow and saved colours.', mount(el) { const c = control(); c.classList.add('in-tool'); el.append(c); } });
  }

  window.MVLPersonal = window.MVLPersonal || {};
  window.MVLPersonal.color = { init, control, picker, presets, setRainbowLevel: setLevel, syncRainbow, rainbowLevel: level, palette };
  if (document.head) init(); else document.addEventListener('DOMContentLoaded', init, { once: true });
})();
