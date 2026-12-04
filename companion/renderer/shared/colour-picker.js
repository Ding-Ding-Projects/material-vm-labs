'use strict';
// The one shared colour picker for every colour choice in the three apps and the site.
// Design source: design/canvases/10-soft-glass/ColorPicker.dc.html. Styles: colour-picker.css.
// Colour maths and the translator come from tools/personal-core.js (MVLPersonalCore), which every
// page loads before this picker is opened.
//
//   MVLColourPicker.open({ value, title, presets, reset, alpha, rainbow, onInput, note, anchor })
//     -> Promise<value | null>   (null when cancelled; Cancel and Escape restore the previous value)
//   MVLColourPicker.inline({ value, presets, alpha, rainbow, onInput, onPick, note }) -> { el, get, set }
//
// A value is '#RRGGBB', '#RRGGBBAA' when opacity is below 100 percent (alpha: true), or the animated
// rainbow sentinel 'mvl:rainbow' (rainbow: true, the default). The picker is infinite: a saturation
// and brightness field, a hue rail and an optional opacity rail (pointer and keyboard, Shift for 10
// times bigger steps, Home and End), entry in any notation with HEX, RGB and HSL shortcuts, a
// translator across every notation with copy buttons, the active space and gamut, a warning before
// clipping that keeps the typed value, contrast, paste, the system eyedropper where it exists,
// presets as shortcuts, the last 8 colours, named favourites without a limit, a random colour,
// a reset, and the animated rainbow with its one global speed level. Paste and the eyedropper are
// hidden, with the reason, where unavailable. Recent colours and favourites stay in local storage
// (mvl-colour-recent and mvl-colour-favourites); the rainbow never enters either list.
(function (root) {
  const RECENT_KEY = 'mvl-colour-recent', FAV_KEY = 'mvl-colour-favourites', LEVEL_KEY = 'mvl-rainbow-level', RECENT_MAX = 8;
  const RAINBOW = 'mvl:rainbow';
  const SHORT = ['hex', 'rgb', 'hsl'];
  const SPACES = ['hex', 'hex8', 'rgb', 'hsl', 'hsv', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'cmyk', 'named'];
  const C = () => root.MVLPersonalCore;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const W = { r: 1, g: 1, b: 1, a: 1 }, K = { r: 0, g: 0, b: 0, a: 1 };

  // ---------- small pure helpers (also used by the Node tests) ----------
  const isRainbow = (v) => v === RAINBOW;
  // parse(text) -> '#RRGGBB' (or '#RRGGBBAA' with keepAlpha) from any notation the translator
  // reads, RAINBOW for the sentinel, or null.
  function parse(text, keepAlpha) {
    if (isRainbow(text)) return RAINBOW;
    const p = C() && C().parse(String(text == null ? '' : text));
    if (!p) return null;
    const c = C().clip(p.color);
    return (keepAlpha && c.a < 1 ? C().format(c, 'hex8') : C().format(c, 'hex')).toUpperCase();
  }
  const opaque = (v) => (isRainbow(v) ? null : parse(v));
  function contrast(a, b) { const x = C().parse(a), y = C().parse(b); return x && y ? C().contrast(C().clip(x.color), C().clip(y.color)) : 1; }
  const inkOn = (hex) => (contrast(hex, '#FFFFFF') >= contrast(hex, '#111111') ? '#FFFFFF' : '#111111');
  // Keyboard model of the sliders, kept pure so it can be tested: returns the new state or null.
  // state = { h: 0..359, s: 0..1, v: 0..1, a: 0..1 }; part = 'area' | 'hue' | 'alpha'.
  function step(state, part, key, shift) {
    const n = shift ? 10 : 1, s = { ...state };
    if (part === 'hue') {
      if (key === 'ArrowRight' || key === 'ArrowUp') s.h = Math.min(359, s.h + n);
      else if (key === 'ArrowLeft' || key === 'ArrowDown') s.h = Math.max(0, s.h - n);
      else if (key === 'PageUp') s.h = Math.min(359, s.h + 10); else if (key === 'PageDown') s.h = Math.max(0, s.h - 10);
      else if (key === 'Home') s.h = 0; else if (key === 'End') s.h = 359; else return null;
      return s;
    }
    const d = n / 100, r2 = (x) => Math.round(x * 100) / 100;
    if (part === 'alpha') {
      if (key === 'ArrowRight' || key === 'ArrowUp') s.a = Math.min(1, s.a + d); else if (key === 'ArrowLeft' || key === 'ArrowDown') s.a = Math.max(0, s.a - d);
      else if (key === 'Home') s.a = 0; else if (key === 'End') s.a = 1; else return null;
      s.a = r2(s.a); return s;
    }
    if (key === 'ArrowRight') s.s = Math.min(1, s.s + d); else if (key === 'ArrowLeft') s.s = Math.max(0, s.s - d);
    else if (key === 'ArrowUp') s.v = Math.min(1, s.v + d); else if (key === 'ArrowDown') s.v = Math.max(0, s.v - d);
    else if (key === 'PageUp') s.v = Math.min(1, s.v + 0.1); else if (key === 'PageDown') s.v = Math.max(0, s.v - 0.1);
    else if (key === 'Home') s.s = 0; else if (key === 'End') s.s = 1; else return null;
    s.s = r2(s.s); s.v = r2(s.v);
    return s;
  }

  // ---------- storage: recent colours and favourites (never the rainbow) ----------
  const store = {
    get(k, d) { try { const v = root.localStorage && root.localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be unavailable; the list lasts for this page */ } root.MVLDataLocations?.changed?.(); }
  };
  const recent = () => { const r = store.get(RECENT_KEY, []); return Array.isArray(r) ? r.filter((x) => typeof x === 'string' && !isRainbow(x)).map((x) => parse(x, true)).filter((x) => x && !isRainbow(x)).slice(0, RECENT_MAX) : []; };
  function addRecent(v) { const h = isRainbow(v) ? null : parse(v, true); if (!h) return recent(); const r = [h, ...recent().filter((x) => x !== h)].slice(0, RECENT_MAX); store.set(RECENT_KEY, r); return r; }
  const favourites = () => { const f = store.get(FAV_KEY, []); return Array.isArray(f) ? f.filter((x) => x && typeof x.name === 'string' && typeof x.hex === 'string' && !isRainbow(x.hex) && parse(x.hex, true)).map((x) => ({ name: x.name.slice(0, 60), hex: parse(x.hex, true) })) : []; };
  function addFavourite(name, v) { const h = isRainbow(v) ? null : parse(v, true); if (!h) return favourites(); const nm = String(name || '').trim().slice(0, 60) || h; const f = [...favourites().filter((x) => !(x.hex === h && x.name === nm)), { name: nm, hex: h }]; store.set(FAV_KEY, f); return f; }
  function removeFavourite(index) { const f = favourites(); f.splice(index, 1); store.set(FAV_KEY, f); return f; }

  // ---------- the animated rainbow: one global speed level, one global duration ----------
  // The level (1 slowest to 5 fastest) is stored as mvl-rainbow-level; personal-core's
  // rainbowSeconds() is the one place it becomes seconds. The stylesheet (colour-picker.css)
  // animates --mvl-rainbow-hue on the root with that one duration while anything uses the rainbow,
  // and settles on one hue when motion is off or reduced.
  const users = new Set(), listeners = new Set();
  const rainbow = {
    level() { const n = Number(store.get(LEVEL_KEY, 3)); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 3; },
    seconds() { return C() ? C().rainbowSeconds(rainbow.level()) : 10; },
    settledHue() { return C() ? C().RAINBOW_SETTLED_HUE : 285; },
    apply() {
      const d = root.document && root.document.documentElement; if (!d) return;
      d.style.setProperty('--mvl-rainbow-duration', rainbow.seconds() + 's');
      d.style.setProperty('--mvl-rainbow-settled', String(rainbow.settledHue()));
      rainbow.sync();
    },
    setLevel(n) { store.set(LEVEL_KEY, Math.min(5, Math.max(1, Math.round(Number(n) || 3)))); rainbow.apply(); for (const f of [...listeners]) { try { f(); } catch { /* listener errors stay local */ } } },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
    // A consumer registers a test that says whether it shows the rainbow right now.
    use(test) { users.add(test); rainbow.sync(); },
    active() {
      const d = root.document; if (!d) return false;
      if (isRainbow(d.documentElement.dataset.seed) || d.querySelector('.mvl-rainbow-bg')) return true;
      for (const t of users) { try { if (t()) return true; } catch { /* ignore */ } }
      return false;
    },
    // The hue turns on the root element only while something on screen uses the rainbow.
    sync() { const d = root.document && root.document.documentElement; if (!d) return; if (rainbow.active()) d.dataset.mvlRainbow = 'on'; else delete d.dataset.mvlRainbow; },
    reduced() {
      const d = root.document && root.document.documentElement;
      return !!d && (d.dataset.reduceMotion === 'true' || d.dataset.motion === 'off' || d.dataset.adhdLowStimulation === 'on' || (d.dataset.reduceMotion !== 'false' && !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches)));
    }
  };

  // ---------- the component ----------
  const icon = (n, o) => (root.MVLIcon ? root.MVLIcon.html(n, o) : '');
  let uid = 0;
  function build(opts) {
    const P = C();
    const id = 'cpk' + (++uid);
    const allowRainbow = opts.rainbow !== false, allowAlpha = !!opts.alpha;
    const presets = (opts.presets || []).map((p) => ({ name: p.name, hex: opaque(p.value || p.hex) })).filter((p) => p.hex);
    const reset = opts.reset && (isRainbow(opts.reset.value) || parse(opts.reset.value)) ? { name: opts.reset.name || opts.reset.value, value: isRainbow(opts.reset.value) ? RAINBOW : parse(opts.reset.value, allowAlpha) } : null;
    let st = { h: 196, s: 0.93, v: 0.64, a: 1 }, isRb = false, shown = 'hex', pending = null;
    const canPaste = !!(root.navigator && root.navigator.clipboard && root.navigator.clipboard.readText);
    const canEye = 'EyeDropper' in root;
    const el = document.createElement('section');
    el.className = 'cpk' + (opts.inline ? ' cpk-inline' : '');
    el.setAttribute('aria-labelledby', id + '-t');
    el.innerHTML = `<h2 class="cpk-title" id="${id}-t">${esc(opts.title || 'Colour')}</h2>
<div class="cpk-head"><span class="cpk-big" data-cpk-big aria-hidden="true"><i></i></span><div class="cpk-id"><b data-cpk-name></b><span class="cpk-mono" data-cpk-hex></span></div>
<button type="button" class="cpk-icon" data-cpk-eye aria-label="Pick from the screen" title="Pick from the screen"${canEye ? '' : ' hidden'}>${icon('colorize')}</button></div>
<div class="cpk-area" data-cpk-area role="slider" tabindex="0" aria-label="Saturation and brightness" aria-valuemin="0" aria-valuemax="100" aria-describedby="${id}-k"><span class="cpk-thumb" data-cpk-athumb></span></div>
<div class="cpk-rail" data-cpk-hue role="slider" tabindex="0" aria-label="Hue" aria-valuemin="0" aria-valuemax="359" aria-describedby="${id}-k"><span class="cpk-track hue" aria-hidden="true"></span><span class="cpk-thumb" data-cpk-hthumb></span></div>
${allowAlpha ? `<div class="cpk-rail" data-cpk-alpha role="slider" tabindex="0" aria-label="Opacity" aria-valuemin="0" aria-valuemax="100" aria-describedby="${id}-k"><span class="cpk-track alpha" aria-hidden="true"><i></i></span><span class="cpk-thumb" data-cpk-othumb></span></div>` : ''}
<p class="cpk-sr" id="${id}-k">Arrow keys move it, Shift moves 10 times further, Home and End go to the ends.</p>
<div class="cpk-row"><div class="cpk-seg" role="group" aria-label="Colour format">${SHORT.map((f) => `<button type="button" data-noicon data-cpk-fmt="${f}" aria-pressed="${f === 'hex'}">${P.FORMATS[f].label}</button>`).join('')}</div>
<label class="cpk-input"><span class="cpk-sr">Colour in any notation</span>${icon('tag')}<input type="text" spellcheck="false" autocomplete="off" data-cpk-text aria-describedby="${id}-i"></label>
<button type="button" class="cpk-icon" data-cpk-paste aria-label="Paste a colour" title="Paste a colour"${canPaste ? '' : ' hidden'}>${icon('content_paste')}</button></div>
<p class="cpk-info" id="${id}-i" data-cpk-info></p>
<div class="cpk-warn" data-cpk-gamut hidden><p data-cpk-gamut-text></p><button type="button" class="cpk-btn" data-cpk-clip>Clip to sRGB and use it</button></div>
<div class="cpk-group"><span class="cpk-over" id="${id}-g">Presets · recent · saved</span><div class="cpk-chips" role="group" aria-labelledby="${id}-g" data-cpk-chips></div></div>
<div class="cpk-speed" data-cpk-speed hidden><label class="cpk-range"><span>Rainbow speed, level 1 slowest to 5 fastest (shared by every rainbow)</span><input type="range" min="1" max="5" step="1" data-cpk-level></label><p class="cpk-note" data-cpk-level-text></p></div>
<div class="cpk-save" data-cpk-saveform hidden><label class="cpk-input grow"><span class="cpk-sr">Name for this colour</span>${icon('label')}<input type="text" maxlength="60" data-cpk-favname placeholder="Name for this colour"></label><button type="button" class="cpk-btn tonal" data-cpk-favok>${icon('bookmark_add')}Save</button></div>
<details class="cpk-more" data-cpk-favs><summary data-cpk-favsum></summary><ul class="cpk-favlist" data-cpk-favlist></ul></details>
<details class="cpk-more"><summary>Translator</summary><ul class="cpk-trans" data-cpk-trans></ul><p class="cpk-note">CMYK uses a simple device-independent formula, not a print profile.</p></details>
<p class="cpk-note" data-cpk-contrast></p>
<p class="cpk-note" data-cpk-note></p>
<p class="cpk-note" data-cpk-missing>${[canEye ? '' : 'Pick from the screen is not shown: this system has no EyeDropper API.', canPaste ? '' : 'Paste is not shown: this window cannot read the clipboard. Type or paste into the field instead.'].filter(Boolean).join(' ')}</p>
<p class="cpk-status" role="status" aria-live="polite" data-cpk-status></p>
<div class="cpk-actions">${reset ? `<button type="button" class="cpk-btn" data-cpk-reset>${icon('undo')}Reset to ${esc(reset.name)}</button>` : ''}${opts.inline ? '' : `<button type="button" class="cpk-btn" data-cpk-cancel>${icon('close')}Cancel</button>`}${opts.inline && !opts.onPick ? '' : `<button type="button" class="cpk-btn primary" data-cpk-use>${icon('check', { fill: true })}Use this colour</button>`}</div>`;
    const $ = (s) => el.querySelector(s);
    const area = $('[data-cpk-area]'), hue = $('[data-cpk-hue]'), alpha = $('[data-cpk-alpha]'), text = $('[data-cpk-text]'), status = $('[data-cpk-status]');
    if (!$('[data-cpk-missing]').textContent) $('[data-cpk-missing]').remove();
    if (!$('.cpk-actions').children.length) $('.cpk-actions').remove();
    const say = (m) => { status.textContent = m; };

    const colour = () => P.clip(P.hsvToRgb(st.h, st.s * 100, st.v * 100, st.a));
    const hexOf = () => P.format(colour(), 'hex').toUpperCase();
    const value = () => (isRb ? RAINBOW : (st.a < 1 ? P.format(colour(), 'hex8') : P.format(colour(), 'hex')).toUpperCase());
    function nameOf() {
      if (isRb) return 'Animated rainbow';
      const h = hexOf();
      const p = presets.find((x) => x.hex === h); if (p) return p.name;
      const f = favourites().find((x) => x.hex === value()); if (f) return f.name;
      return 'Custom colour';
    }
    function chips() {
      const seen = new Set(), list = [], cur = value();
      for (const p of presets) if (!seen.has(p.hex)) { seen.add(p.hex); list.push({ label: p.name, v: p.hex, kind: 'preset' }); }
      if (allowRainbow) list.push({ label: 'Animated rainbow', v: RAINBOW, kind: 'rainbow' });
      for (const r of recent()) if (!seen.has(r)) { seen.add(r); list.push({ label: 'Recent: ' + r, v: r, kind: 'recent' }); }
      for (const f of favourites()) if (!seen.has(f.hex)) { seen.add(f.hex); list.push({ label: 'Saved: ' + f.name, v: f.hex, kind: 'saved' }); }
      $('[data-cpk-chips]').innerHTML = list.map((c) => {
        const on = c.v === cur, rb = c.kind === 'rainbow';
        return `<button type="button" class="cpk-chip${rb ? ' rainbow' : ''}" data-cpk-pick="${esc(c.v)}" data-kind="${c.kind}" aria-pressed="${on}" aria-label="${esc(c.label)}" title="${esc(c.label)}"><i${rb ? '' : ` style="background:${c.v};color:${inkOn(c.v.slice(0, 7))}"`}>${icon(on ? 'check' : rb ? 'looks' : c.kind === 'recent' ? 'history' : c.kind === 'saved' ? 'bookmark' : 'check', { fill: true })}</i></button>`;
      }).join('')
        + `<button type="button" class="cpk-chip tool" data-cpk-fav aria-label="Save this colour" title="Save this colour"><i>${icon('bookmark_add')}</i></button>`
        + `<button type="button" class="cpk-chip tool" data-cpk-random aria-label="Surprise me" title="Surprise me"><i>${icon('casino')}</i></button>`;
      const favs = favourites();
      $('[data-cpk-favs]').hidden = !favs.length;
      $('[data-cpk-favsum]').textContent = favs.length === 1 ? '1 saved colour' : favs.length + ' saved colours';
      $('[data-cpk-favlist]').innerHTML = favs.map((f, i) => `<li><span class="cpk-dot" style="background:${f.hex}" aria-hidden="true"></span><span class="grow"><b>${esc(f.name)}</b> <span class="cpk-mono">${f.hex}</span></span><button type="button" class="cpk-icon" data-cpk-favuse="${i}" aria-label="Use ${esc(f.name)}" title="Use ${esc(f.name)}">${icon('check')}</button><button type="button" class="cpk-icon" data-cpk-favdel="${i}" aria-label="Delete ${esc(f.name)}" title="Delete ${esc(f.name)}">${icon('delete')}</button></li>`).join('');
    }
    function render(fromText) {
      const c = colour(), hex = hexOf(), v = value();
      el.classList.toggle('is-rainbow', isRb);
      el.style.setProperty('--cpk-colour', isRb ? 'hsl(var(--mvl-rainbow-hue, 285) 80% 42%)' : hex);
      el.style.setProperty('--cpk-ink', isRb ? '#FFFFFF' : inkOn(hex));
      el.style.setProperty('--cpk-pure', P.format(P.hsvToRgb(st.h, 100, 100, 1), 'hex'));
      const big = $('[data-cpk-big]'); big.classList.toggle('mvl-rainbow-bg', isRb); big.querySelector('i').style.background = isRb ? '' : P.format(c, 'hex8');
      $('[data-cpk-name]').textContent = nameOf();
      $('[data-cpk-hex]').textContent = isRb ? 'Turns through every hue · level ' + rainbow.level() : (v + ' · contrast ' + Math.max(P.contrast(c, W), P.contrast(c, K)).toFixed(1) + ':1');
      const at = $('[data-cpk-athumb]'); at.style.left = (st.s * 100) + '%'; at.style.top = ((1 - st.v) * 100) + '%'; at.style.background = hex;
      const ht = $('[data-cpk-hthumb]'); ht.style.left = (st.h / 359 * 100) + '%'; ht.style.background = P.format(P.hsvToRgb(st.h, 100, 100, 1), 'hex');
      area.setAttribute('aria-valuenow', String(Math.round(st.s * 100)));
      area.setAttribute('aria-valuetext', `Saturation ${Math.round(st.s * 100)} percent, brightness ${Math.round(st.v * 100)} percent`);
      hue.setAttribute('aria-valuenow', String(Math.round(st.h)));
      hue.setAttribute('aria-valuetext', `Hue ${Math.round(st.h)} degrees`);
      if (alpha) { const o = $('[data-cpk-othumb]'); o.style.left = (st.a * 100) + '%'; o.style.background = P.format(c, 'hex8'); alpha.setAttribute('aria-valuenow', String(Math.round(st.a * 100))); alpha.setAttribute('aria-valuetext', `Opacity ${Math.round(st.a * 100)} percent`); alpha.style.setProperty('--cpk-solid', hex); }
      for (const s of [area, hue, alpha].filter(Boolean)) s.setAttribute('aria-disabled', String(isRb));
      for (const b of el.querySelectorAll('[data-cpk-fmt]')) b.setAttribute('aria-pressed', String(!isRb && b.dataset.cpkFmt === shown));
      if (!fromText) { text.value = isRb ? 'Rainbow' : (P.format(c, shown === 'hex' && st.a < 1 ? 'hex8' : shown) || P.format(c, 'hex')); text.removeAttribute('aria-invalid'); }
      $('[data-cpk-info]').textContent = isRb ? 'Animated rainbow. It is a special choice rather than a colour, so it is never saved into recent colours or favourites.'
        : 'Active space: ' + P.FORMATS[shown].label + '. Display gamut: sRGB.' + (shown === 'named' && !P.format(c, 'named') ? ' This colour has no CSS name.' : '');
      $('[data-cpk-speed]').hidden = !isRb;
      $('[data-cpk-level]').value = String(rainbow.level());
      $('[data-cpk-level-text]').textContent = 'Level ' + rainbow.level() + ': one full turn every ' + rainbow.seconds() + ' seconds.' + (rainbow.reduced() ? ' Motion is reduced, so every rainbow rests on one violet hue.' : '');
      const surf = P.parse(getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-surface').trim());
      const grade = (x) => (x >= 7 ? 'AAA' : x >= 4.5 ? 'AA' : x >= 3 ? 'AA large text only' : 'fails');
      const cw = P.contrast(c, W), ck = P.contrast(c, K), cs = surf ? P.contrast(c, surf.color) : null;
      $('[data-cpk-contrast]').textContent = isRb ? 'Contrast changes as the hue turns; text on the rainbow uses white.' : `Contrast with white ${cw.toFixed(2)}:1 (${grade(cw)}), with black ${ck.toFixed(2)}:1 (${grade(ck)})` + (cs ? `, with this surface ${cs.toFixed(2)}:1 (${grade(cs)}).` : '.');
      $('[data-cpk-trans]').innerHTML = isRb ? '<li class="cpk-note">The rainbow has no single value to translate.</li>' : SPACES.map((s) => { const t = P.format(c, s); return `<li><span class="cpk-lab">${esc(P.FORMATS[s].label)}</span><code>${esc(t || 'no name')}</code>${t ? `<button type="button" class="cpk-btn sm" data-cpk-copy="${esc(t)}" aria-label="Copy ${esc(P.FORMATS[s].label)}">${icon('content_copy')}Copy</button>` : ''}</li>`; }).join('');
      $('[data-cpk-note]').textContent = opts.note ? (opts.note(v) || '') : '';
      chips();
    }
    let raf = 0, stopped = false;
    function changed(fromText) {
      render(fromText);
      if (isRb) rainbow.sync();
      if (!opts.onInput || raf || stopped) return;
      const go = () => { raf = 0; if (!stopped) opts.onInput(value()); };
      raf = root.requestAnimationFrame ? root.requestAnimationFrame(go) : (go(), 0);
    }
    function setState(next, fromText) { isRb = false; st = next; changed(fromText); }
    function setColour(c) { const k = P.clip(c), h = P.rgbToHsv(k); st = { h: h.s < 0.01 ? st.h : Math.min(359, h.h), s: h.s / 100, v: h.v / 100, a: allowAlpha ? k.a : 1 }; }
    function set(v, fromText) {
      if (isRainbow(v)) { if (!allowRainbow) return false; isRb = true; changed(fromText); return true; }
      const p = P.parse(String(v == null ? '' : v)); if (!p) return false;
      isRb = false; setColour(p.color); changed(fromText); return true;
    }

    function drag(target, fn) {
      target.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); target.focus();
        try { target.setPointerCapture(e.pointerId); } catch { /* synthetic events have no capture */ }
        fn(e); el.classList.add('dragging');
        const move = (ev) => fn(ev);
        const up = () => { el.classList.remove('dragging'); target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up); };
        target.addEventListener('pointermove', move); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
      });
    }
    const frac = (e, t, axis) => { const r = t.getBoundingClientRect(); return axis === 'y' ? clamp((e.clientY - r.top) / r.height, 0, 1) : clamp((e.clientX - r.left) / r.width, 0, 1); };
    drag(area, (e) => setState({ ...st, s: frac(e, area), v: 1 - frac(e, area, 'y') }));
    drag(hue, (e) => setState({ ...st, h: frac(e, hue) * 359 }));
    if (alpha) drag(alpha, (e) => setState({ ...st, a: Math.round(frac(e, alpha) * 100) / 100 }));
    const keys = (t, part) => t && t.addEventListener('keydown', (e) => { const n = step(st, part, e.key, e.shiftKey); if (n) { e.preventDefault(); setState(n); } });
    keys(area, 'area'); keys(hue, 'hue'); keys(alpha, 'alpha');
    const BAD = 'That is not a colour this picker can read. Your text is kept; nothing changed. Try #E2583E, rgb(226 88 62), oklch(0.7 0.15 30) or a CSS name such as coral.';
    function commitText() {
      if (allowRainbow && /^\s*rainbow\s*$/i.test(text.value)) { if (!isRb) set(RAINBOW); return true; }
      const p = P.parse(text.value), g = $('[data-cpk-gamut]');
      if (!p) { text.setAttribute('aria-invalid', 'true'); say(BAD); return false; }
      text.removeAttribute('aria-invalid');
      if (!P.inGamut(p.color)) {
        pending = p.color;
        $('[data-cpk-gamut-text]').textContent = 'This colour is outside the sRGB display gamut. Using it clips it to ' + P.format(P.clip(p.color), 'hex').toUpperCase() + '. Your typed value stays in the box until you choose.';
        g.hidden = false; return false;
      }
      g.hidden = true; pending = null; say('');
      shown = P.FORMATS[p.space] ? (p.space === 'hex8' ? 'hex' : p.space) : shown;
      isRb = false; setColour(p.color); changed(true); return true;
    }
    text.addEventListener('input', () => { const p = P.parse(text.value); if (p && P.inGamut(p.color)) commitText(); });
    text.addEventListener('change', () => { if (allowRainbow && /^\s*rainbow\s*$/i.test(text.value)) { if (!isRb) set(RAINBOW); return; } commitText(); });
    function use() {
      if (document.activeElement === text && !isRb && text.value !== P.format(colour(), shown) && !commitText()) return;
      const v = value();
      addRecent(v);
      if (opts.onPick) opts.onPick(v);
      if (opts.done) opts.done(v);
      else say(isRb ? 'Using the animated rainbow.' : 'Using ' + v + '.');
    }
    el.addEventListener('input', (e) => { if (e.target.matches('[data-cpk-level]')) { rainbow.setLevel(Number(e.target.value)); render(); } });
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
      if (b.dataset.cpkFmt) { shown = b.dataset.cpkFmt; isRb = false; changed(); text.focus(); }
      else if (b.dataset.cpkPick) { set(b.dataset.cpkPick); say(isRb ? 'Animated rainbow.' : b.getAttribute('aria-label') + ', ' + value() + '.'); }
      else if (b.hasAttribute('data-cpk-random')) { setState({ h: Math.random() * 359, s: 0.45 + Math.random() * 0.55, v: 0.45 + Math.random() * 0.5, a: st.a }); say('Surprise: ' + value() + '.'); }
      else if (b.hasAttribute('data-cpk-fav')) {
        if (isRb) { say('The animated rainbow is a special choice and is not saved into your colours.'); return; }
        const f = $('[data-cpk-saveform]'); f.hidden = !f.hidden; if (!f.hidden) { const n = $('[data-cpk-favname]'); n.value = ''; n.focus(); }
      } else if (b.hasAttribute('data-cpk-favok')) { const n = $('[data-cpk-favname]').value.trim() || value(); addFavourite(n, value()); $('[data-cpk-saveform]').hidden = true; say('Saved ' + value() + ' as ' + n + '.'); render(); }
      else if (b.dataset.cpkFavuse) { const f = favourites()[Number(b.dataset.cpkFavuse)]; if (f) { set(f.hex); say('Saved: ' + f.name + ', ' + f.hex + '.'); } }
      else if (b.dataset.cpkFavdel) { const f = favourites()[Number(b.dataset.cpkFavdel)]; removeFavourite(Number(b.dataset.cpkFavdel)); render(); if (f) say('Deleted ' + f.name + '.'); const next = el.querySelector('[data-cpk-favdel]'); (next || $('[data-cpk-fav]')).focus(); }
      else if (b.hasAttribute('data-cpk-reset') && reset) { set(reset.value); say('Reset to ' + reset.name + '.'); }
      else if (b.hasAttribute('data-cpk-clip')) { if (pending) { setColour(pending); pending = null; $('[data-cpk-gamut]').hidden = true; changed(); say('Clipped to ' + value() + '.'); } }
      else if (b.dataset.cpkCopy) { try { await root.navigator.clipboard.writeText(b.dataset.cpkCopy); say('Copied ' + b.dataset.cpkCopy + '.'); } catch { say('Copying failed: the clipboard is not available here.'); } }
      else if (b.hasAttribute('data-cpk-paste')) {
        try { const t = await root.navigator.clipboard.readText(); if (set(t.trim())) say('Pasted ' + value() + '.'); else say('The clipboard does not hold a colour this picker can read. Nothing changed.'); }
        catch (ex) { say('The clipboard could not be read: ' + ((ex && ex.message) || 'permission was refused') + '. Nothing changed.'); }
      } else if (b.hasAttribute('data-cpk-eye')) {
        try { const r = await new root.EyeDropper().open(); if (r && set(r.sRGBHex)) say('Picked ' + value() + ' from the screen.'); } catch { say('Picking from the screen was cancelled. Nothing changed.'); }
      } else if (b.hasAttribute('data-cpk-use')) use();
      else if (b.hasAttribute('data-cpk-cancel') && opts.cancel) opts.cancel();
    });
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target;
      if (t.matches('[data-cpk-favname]')) { e.preventDefault(); $('[data-cpk-favok]').click(); return; }
      if (t.matches('button, summary, a, input[type="range"]')) return;
      if (!$('[data-cpk-use]')) { if (t === text) { e.preventDefault(); commitText(); } return; }
      e.preventDefault(); use();
    });
    const off = rainbow.onChange(() => { if (el.isConnected) render(); else off(); });
    const start = opts.value != null && opts.value !== '' ? opts.value : reset ? reset.value : '#0B7DA3';
    if (!set(start)) set('#0B7DA3');
    return { el, get: value, set: (v) => set(v), stop: () => { stopped = true; if (raf && root.cancelAnimationFrame) root.cancelAnimationFrame(raf); raf = 0; }, focus: () => (isRb ? $('[data-cpk-pick="' + RAINBOW + '"]') || area : area).focus() };
  }

  function inline(opts) { return build({ ...(opts || {}), inline: true }); }

  // A modal picker: a 390 px glass card next to its anchor, a bottom sheet on a phone-width window.
  function open(opts) {
    opts = opts || {};
    const before = opts.value == null ? null : opts.value;
    return new Promise((resolve) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'cpk-dialog';
      let settled = false;
      const finish = (v) => {
        if (settled) return; settled = true;
        p.stop();
        if (v == null && opts.onInput && before != null) opts.onInput(before);
        if (dlg.open) dlg.close();
        dlg.remove();
        rainbow.sync();
        if (opts.anchor && opts.anchor.isConnected && opts.anchor.focus) opts.anchor.focus();
        resolve(v);
      };
      let p = null;
      p = build({ ...opts, done: (h) => finish(h), cancel: () => finish(null) });
      dlg.setAttribute('aria-labelledby', p.el.getAttribute('aria-labelledby'));
      dlg.append(p.el);
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
      dlg.addEventListener('click', (e) => { if (e.target === dlg) finish(null); });
      document.body.append(dlg);
      dlg.showModal();
      rainbow.sync();
      const phone = root.innerWidth < 600;
      dlg.classList.toggle('sheet', phone);
      if (!phone && opts.anchor && opts.anchor.getBoundingClientRect) {
        const r = opts.anchor.getBoundingClientRect(), w = dlg.offsetWidth, h = dlg.offsetHeight;
        const left = clamp(r.left, 12, root.innerWidth - w - 12);
        const top = r.bottom + 8 + h <= root.innerHeight - 12 ? r.bottom + 8 : clamp(r.top - h - 8, 12, Math.max(12, root.innerHeight - h - 12));
        dlg.style.margin = '0'; dlg.style.left = left + 'px'; dlg.style.top = top + 'px';
      }
      p.focus();
    });
  }

  root.MVLColourPicker = { open, inline, parse, isRainbow, RAINBOW, contrast, inkOn, step, recent, addRecent, favourites, addFavourite, removeFavourite, rainbow, RECENT_MAX };
  if (root.document) {
    const go = () => rainbow.apply();
    if (root.document.documentElement) go(); else root.document.addEventListener('DOMContentLoaded', go, { once: true });
  }
})(typeof window !== 'undefined' ? window : globalThis);
