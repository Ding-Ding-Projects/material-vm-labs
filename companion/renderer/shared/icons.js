'use strict';
// Material Symbols helper for every app and the documentation site (styles in icons.css).
//   MVLIcon('settings')                         -> <span class="ms" data-icon="settings" aria-hidden="true"></span> (an element)
//   MVLIcon('settings', { fill: true, size: 'lg' })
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

  // Text-only buttons get an icon too: every button in a connected button group (.seg) and every
  // .btn or .m3-btn whose only content is its text gains the Material Symbol its label names, in
  // front of the text. The selected one in a group is filled (icons.css). Buttons that already have
  // an icon, or carry data-noicon, are left alone; nothing changes a label, a name or textContent.
  const AUTO_ICON = {
    top: 'vertical_align_top', bottom: 'vertical_align_bottom', float: 'picture_in_picture', left: 'align_horizontal_left', right: 'align_horizontal_right',
    system: 'brightness_auto', light: 'light_mode', dark: 'dark_mode', nat: 'router', bridged: 'lan', 'host-only': 'computer',
    tree: 'account_tree', code: 'code', split: 'vertical_split', table: 'table_chart', text: 'notes', both: 'join', all: 'select_all',
    history: 'history', 'next hit': 'arrow_downward', 'sort keys': 'sort_by_alpha', 'remove nulls': 'filter_alt_off', 'new document': 'note_add',
    'generate types': 'data_array', 'open dist folder': 'folder_open', 'not now': 'schedule', later: 'schedule', now: 'bolt', done: 'check', skip: 'skip_next', summary: 'short_text', detailed: 'subject'
  };
  const AUTO_PREFIX = [
    [/^(reset|restore)/, 'restart_alt'], [/^export/, 'download'], [/^import/, 'upload'], [/^copy/, 'content_copy'], [/^(open|show)\b/, 'open_in_new'],
    [/^(delete|remove|scrap|uninstall)/, 'delete'], [/^(start|run|play)/, 'play_arrow'], [/^stop/, 'stop'], [/^(refresh|reload|check for|retry|try again)/, 'refresh'],
    [/^save/, 'save'], [/^cancel/, 'close'], [/^close/, 'close'], [/^(add|new|create|\+)/, 'add'], [/^(find|search)/, 'search'], [/^next/, 'arrow_forward'],
    [/^(back|previous)/, 'arrow_back'], [/^preview/, 'visibility'], [/^take a tour/, 'tour'], [/^(apply|confirm|accept|allow|ok\b|yes\b)/, 'check'], [/^(change|edit|rename)/, 'edit'],
    [/^install/, 'install_desktop'], [/^update/, 'system_update'], [/^(download|pull)/, 'download'], [/^upload/, 'upload'], [/^undo/, 'undo'], [/^redo/, 'redo'],
    [/^generate/, 'auto_awesome'], [/^sort/, 'sort'], [/^unlock/, 'lock_open'], [/^lock/, 'lock'], [/^send/, 'send'], [/^(select|tick)/, 'checklist'], [/^clear/, 'backspace'],
    [/^(host|hire)/, 'directions_run'], [/^(build|fresh build)/, 'construction'], [/^(settings|options)/, 'settings'], [/^(help|learn)/, 'help'], [/^(read|docs)/, 'menu_book'],
    [/^(pin)\b/, 'push_pin'], [/^(move)/, 'open_with'], [/^(connect)/, 'link'], [/^(share)/, 'folder_open'], [/^(screenshot)/, 'screenshot_monitor'], [/^(no\b|dismiss)/, 'close']
  ];
  function autoIconFor(label) {
    const l = String(label || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (!l || l.length > 48) return '';
    if (AUTO_ICON[l]) return AUTO_ICON[l];
    const m = AUTO_PREFIX.find(([re]) => re.test(l));
    return m ? m[1] : '';
  }
  const AUTO_SEL = '.seg > button, .btn, .m3-btn';
  function textOnly(b) { return b.childNodes.length > 0 && [...b.childNodes].every((n) => n.nodeType === 3); }
  function decorate(b) {
    if (b.dataset.noicon != null || b.querySelector('.ms, svg, img') || !textOnly(b)) return;
    // A button whose stylesheet already draws an icon in front (::before) keeps just that one.
    if (!(b.parentElement && b.parentElement.matches('.seg')) && b.isConnected) { const c = getComputedStyle(b, '::before').content; if (c && !['none', 'normal', '""', "''"].includes(c)) return; }
    const name = autoIconFor(b.textContent);
    if (!name) return;
    // In a connected group, either every choice gets its icon or none does.
    const group = b.parentElement && b.parentElement.matches('.seg') ? [...b.parentElement.children].filter((x) => x.tagName === 'BUTTON') : null;
    if (group && group.some((x) => !x.querySelector('.ms') && !(textOnly(x) && autoIconFor(x.textContent)))) return;
    b.prepend(el(name, { cls: 'auto' }));
  }
  function decorateAll(rootEl) {
    if (!rootEl || rootEl.nodeType !== 1) return;
    if (rootEl.matches(AUTO_SEL)) decorate(rootEl);
    for (const b of rootEl.querySelectorAll(AUTO_SEL)) decorate(b);
  }
  MVLIcon.autoIconFor = autoIconFor;
  if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
    const start = () => {
      decorateAll(document.body);
      new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === 'childList') { for (const n of m.addedNodes) decorateAll(n.nodeType === 3 ? n.parentElement && n.parentElement.closest(AUTO_SEL) : n); }
          else if (m.type === 'characterData' && m.target.parentElement) { const b = m.target.parentElement.closest(AUTO_SEL); if (b) decorate(b); }
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
  root.MVLIcon = MVLIcon;
  if (typeof module === 'object' && module.exports) module.exports = MVLIcon;
})(typeof window !== 'undefined' ? window : globalThis);
