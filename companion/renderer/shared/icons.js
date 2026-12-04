'use strict';
// Material Symbols helper for every app and the documentation site (styles in icons.css).
//   MVLIcon('settings')                         -> <span class="ms" data-icon="settings" aria-hidden="true"></span> (an element)
//   MVLIcon('settings', { fill: true, size: 'lg', cls: 'x' })
//   MVLIcon.html('settings', { fill: true })    -> the same as an HTML string, for template literals
// Icons are decoration: always aria-hidden, so the control around them keeps its own accessible name.
// The name is drawn by CSS from data-icon (icons.css), so it never appears in textContent, translation
// or copied text.
// Only the icons listed in fonts/material-symbols-rounded.json are in the bundled font.
(function (root) {
  const SAFE = /^[a-z0-9_]+$/;
  function classes(name, o) {
    if (!SAFE.test(String(name))) throw new Error('Not a Material Symbols icon name: ' + name);
    return ['ms', o.fill ? 'fill' : '', o.outline ? 'outline' : '', o.size || '', o.cls || ''].filter(Boolean).join(' ');
  }
  function html(name, opts) { const o = opts || {}; return `<span class="${classes(name, o)}" data-icon="${name}" aria-hidden="true"></span>`; }
  function el(name, opts) {
    const o = opts || {};
    const s = document.createElement('span');
    s.className = classes(name, o); s.dataset.icon = name; s.setAttribute('aria-hidden', 'true');
    return s;
  }
  const MVLIcon = (name, opts) => el(name, opts);
  MVLIcon.html = html;
  MVLIcon.el = el;
  root.MVLIcon = MVLIcon;
  if (typeof module === 'object' && module.exports) module.exports = MVLIcon;
})(typeof window !== 'undefined' ? window : globalThis);
