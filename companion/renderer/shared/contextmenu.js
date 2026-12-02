'use strict';
// A context menu on every element. Right-click, the Menu key, Shift+F10 or a long press opens a
// Material 3 menu for the element under it: what the element itself does, copying its text or
// value, finding it in the command palette, and items the app registers for matching elements.
// Every item shows its working keyboard shortcut, and each shortcut also works without the menu.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const registry = []; // { selector, items: (el) => [{ label, shortcut, run, danger }] }
  let menu = null, lastFocus = null, menuItems = [], disposeLive = null;

  function nameOf(el) {
    if (!el) return '';
    const l = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'));
    if (l) return l.trim();
    if (el.labels && el.labels[0]) return el.labels[0].textContent.trim();
    return (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  const actionable = (el) => el && el.closest('button, a[href], [role="tab"], [role="switch"], summary, label');

  const editing = el => el.isContentEditable || el.closest('input, textarea, select, [role="textbox"]');
  const apple = /Mac|iPhone|iPad/.test(navigator.platform || '');
  function binding(shortcut) {
    if (!shortcut) return null;
    const parts = shortcut.split('+');
    const key = parts.pop();
    const mods = parts.map(m => m === 'Ctrl' ? (apple ? 'Meta' : 'Control') : m);
    const symbols = { Meta: '⌘', Shift: '⇧', Alt: '⌥', Control: '⌃' };
    const aria = [...mods, key].join('+');
    const label = apple ? mods.map(m => symbols[m]).join('') + key : shortcut;
    return { aria, label, matches(e) {
      const pressed = e.key === ' ' ? 'Space' : e.key;
      return key.toLowerCase() === pressed.toLowerCase()
        && !!e.metaKey === mods.includes('Meta') && !!e.ctrlKey === mods.includes('Control')
        && !!e.altKey === mods.includes('Alt') && !!e.shiftKey === mods.includes('Shift');
    } };
  }

  function itemsFor(target) {
    const items = [];
    const act = actionable(target);
    if (act && !act.disabled) {
      const n = nameOf(act);
      items.push({ label: n ? `${act.matches('a[href]') ? 'Open' : 'Activate'}: ${n}` : 'Activate', shortcut: 'Enter', run: () => act.click() });
    }
    const field = target.closest('input, textarea, select');
    const sel = String(window.getSelection ? window.getSelection() : '');
    if (sel) items.push({ label: 'Copy selection', shortcut: 'Ctrl+C', run: () => copy(sel) });
    if (field && 'value' in field && field.type !== 'password' && field.type !== 'file') {
      items.push({ label: 'Copy value', run: () => copy(field.value) });
      if (!field.readOnly && !field.disabled && !field.closest('[data-mvl-locked]') && field.matches('textarea, input:is([type=text],[type=search],[type=url],[type=email],[type=tel],:not([type]))')) items.push({ label: 'Clear', run: () => { field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true })); } });
    }
    const block = target.closest('pre, code, .mono, .kv dd, .mname, .ipbig, h1, h2, h3, p, li, td, .what');
    if (block && !field) { const t = block.textContent.trim(); if (t) items.push({ label: 'Copy text', shortcut: 'Ctrl+Shift+C', run: () => copy(t) }); }
    // Scoped commands take precedence over generic appearance and locking actions.
    const generic = r => r.selector === '*' || r.selector === 'body *';
    for (const r of [...registry].sort((a, b) => Number(generic(a)) - Number(generic(b)))) { const el = target.closest(r.selector); if (el) { try { items.push(...(r.items(el) || [])); } catch { /* a broken provider adds nothing */ } } }
    if (window.MVLPalette) items.push({ label: 'Find in the command palette', shortcut: 'Ctrl+Shift+F', run: () => window.MVLPalette.open(nameOf(act || target)) });
    if (window.MVLNotify) items.push({ label: 'Notifications', shortcut: 'Ctrl+Shift+N', run: () => window.MVLNotify.openCentre() });
    items.push({ label: 'Settings', shortcut: 'Ctrl+,', run: openSettings });
    const used = new Set();
    const isEditing = editing(target);
    return items.map(item => {
      const keys = isEditing ? null : binding(item.shortcut);
      if (!keys || used.has(keys.aria)) return { ...item, keys: null };
      used.add(keys.aria);
      return { ...item, keys };
    });
  }

  function openSettings() {
    const tab = [...document.querySelectorAll('.rail .tab')].find((t) => /settings/i.test(t.textContent));
    if (tab) tab.click(); else if (window.MVL && window.MVL.settingsDialog) window.MVL.settingsDialog();
  }
  function copy(text) {
    const done = () => window.MVL && window.MVL.toast && window.MVL.toast('Copied');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(text)).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) { const t = document.createElement('textarea'); t.value = String(text); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); try { document.execCommand('copy'); done(); } catch { /* clipboard blocked */ } t.remove(); }

  function liveControl(target) {
    const label = target.closest('label');
    const source = target.closest('input, select, [role="switch"]') || (label && label.control);
    if (!source || !source.matches('select:not([multiple]), input:is([type=range],[type=number],[type=color],[type=checkbox],[type=radio]), [role="switch"]')) return null;
    const toggle = source.matches('[role=switch], [type=checkbox], [type=radio]');
    const row = document.createElement('label');
    row.className = 'ctx-item ctx-control';
    const caption = document.createElement('span');
    caption.className = 'ctx-label';
    caption.textContent = nameOf(source) || 'Current value';
    const editor = document.createElement(source.tagName === 'SELECT' ? 'select' : 'input');
    if (source.tagName === 'SELECT') {
      for (const child of source.children) editor.append(child.cloneNode(true));
    } else {
      editor.type = toggle ? 'checkbox' : source.type;
      if (toggle) editor.setAttribute('role', source.type === 'radio' ? 'radio' : 'switch');
      for (const key of ['min', 'max', 'step']) if (source.hasAttribute(key)) editor.setAttribute(key, source.getAttribute(key));
    }
    const unavailable = () => !source.isConnected || source.matches(':disabled,[readonly]') || !!source.closest('[aria-disabled=true],[data-mvl-locked]');
    const state = document.createElement('span');
    function sync() {
      editor.disabled = unavailable();
      if (toggle) editor.checked = 'checked' in source ? source.checked : source.getAttribute('aria-checked') === 'true';
      else editor.value = source.value;
      state.textContent = editor.disabled ? 'Unavailable on this element' : source.type === 'range' ? source.value : '';
    }
    function write(event) {
      if (unavailable()) { sync(); return; }
      if (toggle) {
        if (event.type === 'change') source.click();
      } else {
        source.value = editor.value;
        source.dispatchEvent(new Event(event.type, { bubbles: true }));
      }
      sync();
    }
    editor.addEventListener('input', write);
    editor.addEventListener('change', write);
    source.addEventListener('input', sync);
    source.addEventListener('change', sync);
    const observer = new MutationObserver(sync);
    observer.observe(source, { attributes: true });
    disposeLive = () => {
      observer.disconnect();
      source.removeEventListener('input', sync);
      source.removeEventListener('change', sync);
    };
    row.append(caption, editor, state);
    sync();
    return row;
  }

  function close(restore = true) {
    if (!menu) return;
    if (disposeLive) disposeLive();
    disposeLive = null;
    menu.remove(); menu = null; menuItems = [];
    if (restore && lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }

  function open(target, x, y) {
    close(false);
    lastFocus = target.closest('button,input,select,textarea,a[href],[tabindex],summary') || document.activeElement;
    const items = menuItems = itemsFor(target);
    menu = document.createElement('div');
    const card = menu;
    card.className = 'ctx-menu';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Actions for ' + (nameOf(actionable(target) || target) || 'this element'));
    card.innerHTML = items.map((it, i) => `<button type="button" class="ctx-item${it.danger ? ' danger' : ''}" data-i="${i}"${it.keys ? ` aria-keyshortcuts="${esc(it.keys.aria)}"` : ''}><span class="ctx-label">${esc(it.label)}</span>${it.keys ? `<kbd class="ctx-key" aria-hidden="true">${esc(it.keys.label)}</kbd>` : ''}</button>`).join('');
    const control = liveControl(target);
    if (control) card.prepend(control);
    const rows = [...card.querySelectorAll('.ctx-item')];
    const search = window.MVL.makeSearch({ label: 'Filter actions', onChange() {
      for (const row of rows) row.hidden = search.active() && !search.test(row.textContent);
    } });
    card.prepend(search.el);
    (target.closest('dialog[open]') || document.body).append(card);
    const position = () => {
      const r = card.getBoundingClientRect();
      card.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
      card.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    };
    position();
    const resize = new ResizeObserver(position);
    resize.observe(card);
    const disposeControl = disposeLive;
    disposeLive = () => { resize.disconnect(); if (disposeControl) disposeControl(); };
    search.input.focus();
    card.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const it = items[+b.dataset.i]; close(); it.run(); });
    card.addEventListener('focusout', () => queueMicrotask(() => { if (menu === card && !card.contains(document.activeElement)) close(false); }));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (!['ArrowDown','ArrowUp','Home','End'].includes(e.key) || e.target.matches('select,input:not([type=search])') || e.target.closest('.rxpanel')) return;
      if (e.target === search.input && ['Home','End'].includes(e.key)) return;
      const buttons = rows.filter(row => !row.hidden).map(row => row.matches('button') ? row : row.querySelector('input,select')).filter(el => !el.disabled);
      if (!buttons.length) return;
      e.preventDefault();
      const i = buttons.indexOf(document.activeElement);
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : e.key === 'ArrowDown' ? (i + 1) % buttons.length : (i < 0 ? buttons.length - 1 : (i - 1 + buttons.length) % buttons.length);
      buttons[next].focus();
    });
  }

  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.ctx-menu')) return;
    e.preventDefault();
    open(e.target, e.clientX, e.clientY);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && !e.target.closest('.ctx-menu')) {
      e.preventDefault(); const r = e.target.getBoundingClientRect ? e.target.getBoundingClientRect() : { left: 20, bottom: 20 };
      open(e.target === document.body ? document.body : e.target, r.left + 8, r.bottom);
    }
  });
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.repeat || e.isComposing || !e.target.closest || editing(e.target)) return;
    if (['Process', 'Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return;
    const inMenu = menu && menu.contains(e.target);
    if (inMenu && ['Enter', ' ', 'Tab', 'Escape', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    const items = inMenu
      ? menuItems.filter((item, i) => !menu.querySelector(`[data-i="${i}"]`).hidden)
      : itemsFor(e.target);
    const item = items.find(command => command.keys && command.keys.matches(e));
    if (!item) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (inMenu) close();
    item.run();
  }, true);
  // Long press on touch screens.
  let press = null, consumed = null;
  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
  }
  document.addEventListener('pointerdown', (e) => {
    cancelPress();
    consumed = null;
    if (e.pointerType !== 'touch' || !e.isPrimary || e.target.closest('.ctx-menu')) return;
    press = { x: e.clientX, y: e.clientY, id: e.pointerId, timer: setTimeout(() => {
      if (e.target.isConnected) {
        open(e.target, e.clientX, e.clientY);
        consumed = e.target;
      }
      cancelPress();
    }, 550) };
  });
  document.addEventListener('pointermove', (e) => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress();
  });
  for (const event of ['pointerup', 'pointercancel']) document.addEventListener(event, cancelPress);
  document.addEventListener('click', (e) => {
    if (consumed && (e.target === consumed || consumed.contains(e.target))) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    consumed = null;
  }, true);
  document.addEventListener('pointerdown', (e) => { if (menu && !e.target.closest('.ctx-menu')) close(false); }, true);
  window.addEventListener('blur', close);
  window.addEventListener('resize', close);

  window.MVLContext = { register: (selector, items) => { const r = { selector, items }; registry.push(r); return () => registry.splice(registry.indexOf(r), 1); }, open, close };
})();
