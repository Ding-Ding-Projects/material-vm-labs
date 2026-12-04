'use strict';
// Any seed colour -> the full Material 3 light and dark scheme, made on this device.
// Uses Google's @material/material-color-utilities (vendor/material-color-utilities, pinned in
// dependencies.json) exactly the way the seven presets in schemes.js were made: Scheme.light and
// Scheme.dark for the classic roles, the neutral palette for the surface containers, and neutral
// tone 6 for the dark background and surface. For the seven preset seeds the output equals
// schemes.js role for role (tests/colour-picker.test.mjs).
// Text contrast is then checked: every text role keeps at least 4.5:1 on the surfaces it is drawn
// on. A role that would fall short has its tone moved away from its background (never its hue or
// chroma), and the change is reported so the picker can say so.
(function (root) {
  const HEX = /^#?([0-9a-f]{6})$/i;
  const LIGHT_TONES = { 'surface-dim': 87, 'surface-bright': 98, 'surface-container-lowest': 100, 'surface-container-low': 96, 'surface-container': 94, 'surface-container-high': 92, 'surface-container-highest': 90 };
  const DARK_TONES = { background: 6, surface: 6, 'surface-dim': 6, 'surface-bright': 24, 'surface-container-lowest': 4, 'surface-container-low': 10, 'surface-container': 12, 'surface-container-high': 17, 'surface-container-highest': 22 };
  // [text role, background role]: the pairs body text is drawn with.
  const SURFACES = ['background', 'surface', 'surface-dim', 'surface-bright', 'surface-container-lowest', 'surface-container-low', 'surface-container', 'surface-container-high', 'surface-container-highest'];
  const TEXT_PAIRS = [
    ...SURFACES.map((s) => ['on-surface', s]), ['on-background', 'background'],
    ...SURFACES.filter((s) => s !== 'background').map((s) => ['on-surface-variant', s]), ['on-surface-variant', 'surface-variant'],
    ['primary', 'surface'], ['primary', 'background'],
    ['on-primary', 'primary'], ['on-primary-container', 'primary-container'],
    ['on-secondary', 'secondary'], ['on-secondary-container', 'secondary-container'],
    ['on-tertiary', 'tertiary'], ['on-tertiary-container', 'tertiary-container'],
    ['on-error', 'error'], ['on-error-container', 'error-container'],
    ['inverse-on-surface', 'inverse-surface']
  ];
  const MIN = 4.5;
  const cache = new Map();

  function normalize(v) { const m = HEX.exec(String(v == null ? '' : v).trim()); return m ? '#' + m[1].toUpperCase() : null; }
  function lum(hex) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

  const M = () => root.MaterialColorUtilities;
  function available() { return !!(M() && M().Scheme); }
  const kebab = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

  function mode(argb, dark) {
    const U = M();
    const json = (dark ? U.Scheme.dark(argb) : U.Scheme.light(argb)).toJSON();
    const out = {};
    for (const k of Object.keys(json)) out[kebab(k)] = U.hexFromArgb(json[k]).toLowerCase();
    const n1 = U.CorePalette.of(argb).n1, tones = dark ? DARK_TONES : LIGHT_TONES;
    for (const k of Object.keys(tones)) out[k] = U.hexFromArgb(n1.tone(tones[k])).toLowerCase();
    return out;
  }
  // Move the text role's tone away from its background until the pair reaches 4.5:1.
  function enforce(roles, modeName, adjusted) {
    const U = M();
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const [fg, bg] of TEXT_PAIRS) {
        if (!roles[fg] || !roles[bg] || contrast(roles[fg], roles[bg]) >= MIN) continue;
        const h = U.Hct.fromInt(U.argbFromHex(roles[fg])), bgTone = U.lstarFromArgb(U.argbFromHex(roles[bg]));
        const dir = h.tone >= bgTone ? 1 : -1, from = roles[fg];
        let t = h.tone, hex = from;
        while (contrast(hex, roles[bg]) < MIN && t >= 0 && t <= 100) { t += dir; hex = U.hexFromArgb(U.Hct.from(h.hue, h.chroma, Math.max(0, Math.min(100, t))).toInt()).toLowerCase(); }
        roles[fg] = hex; changed = true;
        adjusted.push({ mode: modeName, role: fg, on: bg, from, to: hex });
      }
      if (!changed) break;
    }
  }
  function minContrast(roles) { return Math.min(...TEXT_PAIRS.filter(([a, b]) => roles[a] && roles[b]).map(([a, b]) => contrast(roles[a], roles[b]))); }

  // generate('#E2583E') -> { seed, light, dark, adjusted: [...], minContrast }
  function generate(seed) {
    const hex = normalize(seed);
    if (!hex) throw new Error('Not a six-digit hex colour: ' + seed);
    if (!available()) throw new Error('The Material colour engine is not loaded.');
    if (cache.has(hex)) return cache.get(hex);
    const argb = M().argbFromHex(hex), adjusted = [];
    const light = mode(argb, false), dark = mode(argb, true);
    enforce(light, 'light', adjusted); enforce(dark, 'dark', adjusted);
    const r = Object.freeze({ seed: hex, light: Object.freeze(light), dark: Object.freeze(dark), adjusted: Object.freeze(adjusted), minContrast: Math.min(minContrast(light), minContrast(dark)) });
    if (cache.size > 64) cache.clear();
    cache.set(hex, r);
    return r;
  }


  // ---------- the animated rainbow seed ----------
  // The whole scheme turns with the one global rainbow hue. Stops every 10 degrees of HSL hue are
  // full schemes from this same generator (seed hsl(h 80% 45%)); the stylesheet below animates the
  // registered colour roles through them with the global --mvl-rainbow-duration, in step with
  // mvl-rainbow-turn (both start together on the root), so there is no timer repainting anything.
  // Under motion off, reduced motion or Low stimulation the animation stops and the roles rest on
  // the settled hue's scheme, which the caller applies inline.
  const RAINBOW_STOPS = 36;
  function hslHex(h, sat, l) {
    const a = sat * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  }
  const rainbowSeed = (hue) => hslHex(((hue % 360) + 360) % 360, 0.8, 0.45);
  function rainbowStops(n) { const k = n || RAINBOW_STOPS; return Array.from({ length: k + 1 }, (_, i) => { const hue = i * 360 / k; return { hue, at: i / k, scheme: generate(rainbowSeed(hue)) }; }); }
  function rainbowCss(n) {
    const stops = rainbowStops(n), roles = Object.keys(stops[0].scheme.light);
    const pct = (x) => Math.round(x * 100000) / 1000 + '%';
    const frames = (mode) => stops.map((s) => `${pct(s.at)}{${roles.map((r) => `--md-sys-color-${r}:${s.scheme[mode][r]}`).join(';')}}`).join('');
    const turn = 'mvl-rainbow-turn var(--mvl-rainbow-duration, 10s) linear infinite';
    return '/* Animated rainbow seed, made by seed-scheme.js from the Material colour engine. */\n'
      + roles.map((r) => `@property --md-sys-color-${r} { syntax: '<color>'; inherits: true; initial-value: #000000; }`).join('\n') + '\n'
      + `@keyframes mvl-seed-rainbow-light{${frames('light')}}\n@keyframes mvl-seed-rainbow-dark{${frames('dark')}}\n`
      + `:root[data-seed="mvl:rainbow"][data-mvl-rainbow="on"][data-theme="light"]{animation:${turn},mvl-seed-rainbow-light var(--mvl-rainbow-duration, 10s) linear infinite}\n`
      + `:root[data-seed="mvl:rainbow"][data-mvl-rainbow="on"][data-theme="dark"]{animation:${turn},mvl-seed-rainbow-dark var(--mvl-rainbow-duration, 10s) linear infinite}\n`
      + ':root[data-seed="mvl:rainbow"]:is([data-reduce-motion="true"],[data-motion="off"],[data-adhd-low-stimulation="on"]){animation:none!important}\n'
      + '@media (prefers-reduced-motion: reduce){:root[data-seed="mvl:rainbow"]:not([data-reduce-motion="false"]){animation:none!important}}\n';
  }

  // adjust(roles, 'light') fixes a role set in place and returns what changed (used by tests too).
  function adjust(roles, modeName) { const a = []; enforce(roles, modeName || 'light', a); return a; }

  root.MVLSeedScheme = { generate, adjust, rainbowSeed, rainbowStops, rainbowCss, RAINBOW_STOPS, normalize, contrast, available, minContrast, TEXT_PAIRS, MIN };
})(typeof window !== 'undefined' ? window : globalThis);
