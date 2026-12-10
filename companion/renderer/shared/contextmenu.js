'use strict';
// A context menu on every element. Right-click, the Menu key, Shift+F10 or a long press opens a
// Material 3 menu for the element under it: what the element itself does, copying its text or
// value, finding it in the command palette, and items the app registers for matching elements.
// Every item shows its working keyboard shortcut, and each shortcut also works without the menu.
// A filter field sits above the items, with the same field-local regex builder as every other search
// (MVL.makeSearch): plain text by default, a regex when you open the builder. Typing while an item
// has focus moves to the filter, so the menu can be narrowed from the keyboard alone.
// The menu's most common actions also appear as a row of icon quick buttons at the top (full name and
// shortcut in their accessible name and tooltip), every row has its own Material Symbol, and real
// on/off settings of the item (such as pinning or locking a workspace tab) are switch rows
// (menuitemcheckbox). Items: { label, shortcut, run, danger, icon, quick, short, toggle, checked }.
// The same menu also opens from a button: MVLContext.menuButton(button, { label, items }) turns a button
// into a menu button (aria-haspopup="menu", aria-expanded) whose menu drops below it, with icon rows,
// separators (separatorBefore), shortcuts, disabled rows (disabled: aria-disabled, still focusable),
// arrow keys, Home and End, type-ahead on the first letter, and Escape returning focus to the button.
// A page that only needs menu buttons loads this file with data-menu-only: the right-click menu, its
// long press and its global shortcuts are then left out.

// Which items a filter keeps: all of them while the filter is empty or invalid, otherwise those whose
// label or shortcut matches. test(text) is the field's own matcher. Pure, so Node tests can load it.
function filterMenuItems(items, filter) {
  const all = items.map((_it, i) => i);
  if (!filter || !filter.active || !filter.active() || (filter.invalid && filter.invalid())) return { shown: all, filtered: false };
  const shown = all.filter((i) => !!filter.test(items[i].shortcut ? `${items[i].label} ${items[i].shortcut}` : items[i].label));
  return { shown, filtered: true };
}
if (typeof module === 'object' && module.exports) module.exports = { filterMenuItems };
else (function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const menuOnly = !!(document.currentScript && document.currentScript.hasAttribute('data-menu-only'));
  const registry = []; // { selector, items: (el) => [{ label, shortcut, run, danger }] }
  let menu = null, lastFocus = null, owner = null;

  function nameOf(el) {
    if (!el) return '';
    const l = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'));
    if (l) return l.trim();
    if (el.labels && el.labels[0]) return el.labels[0].textContent.trim();
    return (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  }
  const actionable = (el) => el && el.closest('button, a[href], [role="tab"], [role="switch"], summary, label');

  function itemsFor(target) {
    const items = [];
    const act = actionable(target);
    if (act && !act.disabled) {
      const n = nameOf(act);
      items.push({ label: n ? `${act.matches('a[href]') ? 'Open' : 'Activate'}: ${n}` : 'Activate', shortcut: 'Enter', icon: act.matches('a[href]') ? 'open_in_new' : 'touch_app', quick: true, short: act.matches('a[href]') ? 'Open' : 'Activate', run: () => act.click() });
    }
    const field = target.closest('input, textarea, select');
    const sel = String(window.getSelection ? window.getSelection() : '');
    if (sel) items.push({ label: 'Copy selection', shortcut: 'Ctrl+C', icon: 'content_copy', quick: true, short: 'Copy', run: () => copy(sel) });
    if (field && 'value' in field && field.type !== 'password' && field.type !== 'file') {
      items.push({ label: 'Copy value', shortcut: 'Ctrl+C', icon: 'content_copy', quick: !sel, short: 'Copy', run: () => copy(field.value) });
      if (!field.readOnly && !field.disabled && field.tagName !== 'SELECT') items.push({ label: 'Clear', shortcut: 'Escape', icon: 'backspace', run: () => { field.value = ''; field.dispatchEvent(new Event('input', { bubbles: true })); } });
    }
    const block = target.closest('pre, code, .mono, .kv dd, .mname, .ipbig, h1, h2, h3, p, li, td, .what');
    if (block && !field) { const t = block.textContent.trim(); if (t) items.push({ label: 'Copy text', shortcut: 'Ctrl+Shift+C', icon: 'content_copy', quick: !sel, short: 'Copy', run: () => copy(t) }); }
    for (const r of registry) { const el = target.closest(r.selector); if (el) { try { items.push(...(r.items(el) || [])); } catch { /* a broken provider adds nothing */ } } }
    if (window.MVLPalette) items.push({ label: 'Find in the command palette', shortcut: 'Ctrl+Shift+F', icon: 'search', quick: true, short: 'Find', run: () => window.MVLPalette.open(nameOf(act || target)) });
    if (window.MVLNotify) items.push({ label: 'Notifications', shortcut: 'Ctrl+Shift+N', icon: 'notifications', quick: true, short: 'Alerts', run: () => window.MVLNotify.openCentre() });
    items.push({ label: 'Settings', shortcut: 'Ctrl+,', icon: 'settings', quick: true, short: 'Settings', run: openSettings });
    return arrange(items);
  }

  // At most five quick buttons, each action once; registered items may ask for a quick button too.
  const ICON_BY_LABEL = [[/remote desktop/i, 'desktop_windows'], [/\bssh\b/i, 'terminal'], [/screenshot/i, 'screenshot_monitor'], [/fresh build/i, 'rocket_launch'], [/shared folder/i, 'folder_open'],
    [/unlock/i, 'lock_open'], [/^lock/i, 'lock'], [/appearance/i, 'palette'], [/new tab|every tab|tabs in bulk/i, 'tab'], [/markdown|article/i, 'description'], [/^export/i, 'download'], [/copy/i, 'content_copy'], [/^close/i, 'close'], [/^(open|show)/i, 'open_in_new'], [/delete|remove|scrap/i, 'delete'],
    [/settings history|history/i, 'history'], [/changelog/i, 'history_edu'], [/settings/i, 'settings'], [/^(start|run)/i, 'play_arrow'], [/^stop/i, 'stop'], [/reset/i, 'restart_alt'], [/select/i, 'checklist']];
  function arrange(items) {
    let quick = 0;
    const seen = new Set();
    for (const it of items) {
      if (!it.icon) { const m = ICON_BY_LABEL.find(([re]) => re.test(it.label)); it.icon = m ? m[1] : 'chevron_right'; }
      if (it.quick && !it.toggle && quick < 5 && !seen.has(it.short || it.label)) { seen.add(it.short || it.label); quick++; } else it.quick = false;
    }
    // Quick buttons first, then rows, then switch rows, keeping each kind's own order.
    return [...items.filter((i) => i.quick), ...items.filter((i) => !i.quick && !i.toggle), ...items.filter((i) => i.toggle)];
  }
  const ic = (name, o) => (window.MVLIcon ? window.MVLIcon.html(name, o) : '');
  const checkedOf = (it) => !!(typeof it.checked === 'function' ? it.checked() : it.checked);
  function itemHtml(it, i) {
    if (it.quick) return `<button type="button" role="menuitem" class="ctx-q" data-i="${i}" tabindex="-1" aria-label="${esc(it.label)}"${it.shortcut ? ` aria-keyshortcuts="${esc(it.shortcut.replace(/Ctrl/g, 'Control'))}"` : ''} title="${esc(it.label + (it.shortcut ? ' (' + it.shortcut + ')' : ''))}">${ic(it.icon, { fill: true })}<span class="ctx-q-l" aria-hidden="true">${esc(it.short || it.label)}</span></button>`;
    if (it.toggle) return `<button type="button" role="menuitemcheckbox" aria-checked="${checkedOf(it)}" class="ctx-item ctx-tog" data-i="${i}" tabindex="-1">${ic(it.icon, { size: 'md' })}<span class="ctx-label">${esc(it.label)}</span>${it.shortcut ? `<kbd class="ctx-key">${esc(it.shortcut)}</kbd>` : ''}<span class="ctx-sw" aria-hidden="true"><span></span></span></button>`;
    return `<button type="button" role="menuitem" class="ctx-item${it.danger ? ' danger' : ''}" data-i="${i}" tabindex="-1">${ic(it.icon, { size: 'md' })}<span class="ctx-label">${esc(it.label)}</span>${it.shortcut ? `<kbd class="ctx-key">${esc(it.shortcut)}</kbd>` : ''}</button>`;
  }
  function itemsHtml(items) {
    const q = [], rows = [], togs = [];
    items.forEach((it, i) => (it.quick ? q : it.toggle ? togs : rows).push(itemHtml(it, i)));
    return (q.length ? `<div class="ctx-quick" role="group" aria-label="Quick actions">${q.join('')}</div>` : '') + rows.join('')
      + (togs.length ? `<div class="ctx-sep" role="separator"></div>${togs.join('')}` : '');
  }

  function openSettings() {
    const tab = [...document.querySelectorAll('.rail .tab')].find((t) => /settings/i.test(t.textContent));
    if (tab) tab.click(); else if (window.MVL && window.MVL.settingsDialog) window.MVL.settingsDialog();
  }
  function copy(text) {
    const done = () => { if (window.MVLNotify && window.MVLNotify.cue) window.MVLNotify.cue('copy'); if (window.MVL && window.MVL.toast) window.MVL.toast('Copied'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(String(text)).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) { const t = document.createElement('textarea'); t.value = String(text); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); try { document.execCommand('copy'); done(); } catch { /* clipboard blocked */ } t.remove(); }

  function close(keepFocus) {
    if (!menu) return; menu.remove(); menu = null;
    if (owner) { owner.setAttribute('aria-expanded', 'false'); owner.removeAttribute('aria-controls'); owner = null; }
    if (!keepFocus && lastFocus && lastFocus.isConnected) lastFocus.focus();
  }

  // ---------- Menu button: the same menu, opened from a button and dropped below it ----------
  const disabledOf = (it) => !!(typeof it.disabled === 'function' ? it.disabled() : it.disabled);
  function rowHtml(it, i) {
    const dis = disabledOf(it) ? ' aria-disabled="true"' : '';
    const key = it.shortcut ? `<kbd class="ctx-key">${esc(it.shortcut)}</kbd>` : '';
    const ks = it.shortcut ? ` aria-keyshortcuts="${esc(it.shortcut.replace(/Ctrl/g, 'Control'))}"` : '';
    const sep = it.separatorBefore && i > 0 ? '<div class="ctx-sep" role="separator"></div>' : '';
    if (it.toggle || it.radio) {
      const role = it.radio ? 'menuitemradio' : 'menuitemcheckbox';
      return `${sep}<button type="button" role="${role}" aria-checked="${checkedOf(it)}" class="ctx-item ctx-tog${it.radio ? ' ctx-radio' : ''}" data-i="${i}" tabindex="-1"${dis}${ks}>${ic(it.icon || 'chevron_right', { size: 'md', fill: it.radio && checkedOf(it) })}<span class="ctx-label">${esc(it.label)}</span>${key}${it.radio ? '' : '<span class="ctx-sw" aria-hidden="true"><span></span></span>'}</button>`;
    }
    return `${sep}<button type="button" role="menuitem" class="ctx-item${it.danger ? ' danger' : ''}" data-i="${i}" tabindex="-1"${dis}${ks}>${ic(it.icon || 'chevron_right', { size: 'md' })}<span class="ctx-label">${esc(it.label)}</span>${key}</button>`;
  }
  function openFromButton(button, o, focusLast) {
    close(true);
    lastFocus = button; owner = button;
    const items = (typeof o.items === 'function' ? o.items() : o.items) || [];
    menu = document.createElement('div');
    menu.className = 'ctx-menu ctx-dropdown' + (o.cls ? ' ' + o.cls : '');
    menu.id = 'ctx-menu-' + Math.random().toString(36).slice(2, 8);
    menu.setAttribute('role', 'menu');
    if (button.id) menu.setAttribute('aria-labelledby', button.id); else menu.setAttribute('aria-label', o.label || button.getAttribute('aria-label') || 'Menu');
    if (o.translated) menu.setAttribute('data-i18n-skip', '');
    menu.innerHTML = items.map(rowHtml).join('');
    document.body.append(menu);
    button.setAttribute('aria-expanded', 'true'); button.setAttribute('aria-controls', menu.id);
    const btns = [...menu.querySelectorAll('[data-i]')];
    // Below the button, its right edge on the button's right edge; above it when there is more room
    // there. A menu taller than the room scrolls, and never covers its own button.
    const place = () => {
      if (!menu || !menu.isConnected) return;
      const b = button.getBoundingClientRect();
      const roomBelow = innerHeight - b.bottom - 14, roomAbove = b.top - 14;
      menu.style.maxHeight = '';
      const h = menu.scrollHeight, down = h <= roomBelow || roomBelow >= roomAbove;
      const room = down ? roomBelow : roomAbove;
      if (h > room) menu.style.maxHeight = Math.max(120, room) + 'px';
      const w = menu.offsetWidth, real = menu.offsetHeight;
      menu.style.left = Math.max(8, Math.min(b.right - w, innerWidth - w - 8)) + 'px';
      menu.style.top = (down ? b.bottom + 6 : b.top - 6 - real) + 'px';
      menu.style.transformOrigin = (down ? 'top' : 'bottom') + ' right';
    };
    place();
    const usable = btns.filter((b) => b.getAttribute('aria-disabled') !== 'true');
    const first = focusLast ? usable[usable.length - 1] : usable[0];
    (first || btns[0]) && (first || btns[0]).focus();
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return; const it = items[+b.dataset.i];
      if (b.getAttribute('aria-disabled') === 'true') return;
      if (it.toggle) { try { it.run(); } finally { b.setAttribute('aria-checked', String(checkedOf(it))); } return; }
      close(); it.run();
    });
    menu.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      const go = (n) => { e.preventDefault(); if (btns.length) btns[(n + btns.length) % btns.length].focus(); };
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowDown') go(i + 1);
      else if (e.key === 'ArrowUp') go(i - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(btns.length - 1);
      else if (e.key === 'Tab') { e.preventDefault(); close(); }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (document.activeElement && menu.contains(document.activeElement)) document.activeElement.click(); }
      else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        // Type-ahead: the next row whose label starts with the typed letter.
        const ch = e.key.toLowerCase();
        for (let k = 1; k <= btns.length; k++) {
          const b = btns[(i + k) % btns.length];
          if (b.querySelector('.ctx-label').textContent.trim().toLowerCase().startsWith(ch)) { e.preventDefault(); b.focus(); break; }
        }
      }
    });
    menu.addEventListener('focusout', (e) => { if (menu && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== button) { const m = menu; setTimeout(() => { if (menu === m && !m.contains(document.activeElement)) close(true); }, 0); } });
  }
  function menuButton(button, o) {
    button.setAttribute('aria-haspopup', 'menu'); button.setAttribute('aria-expanded', 'false');
    const isOpen = () => !!menu && owner === button;
    button.addEventListener('click', () => { if (isOpen()) close(); else openFromButton(button, o); });
    button.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openFromButton(button, o, e.key === 'ArrowUp'); }
    });
    return { open: (last) => openFromButton(button, o, last), close: () => { if (isOpen()) close(); }, isOpen };
  }

  function injectStyle() {
    if (document.getElementById('ctx-filter-style')) return;
    const st = document.createElement('style'); st.id = 'ctx-filter-style';
    st.textContent = '.ctx-menu{max-height:calc(100vh - 16px);overflow:auto}.ctx-filter{padding:4px 4px 8px}.ctx-filter .rtop{gap:8px!important}.ctx-filter .search{min-height:48px}.ctx-filter .rxpanel{max-width:100%}.ctx-count{margin:0 8px 4px;font-size:.8rem;color:var(--mute)}.ctx-none{margin:8px 12px;color:var(--mute)}';
    document.head.append(st);
  }

  function open(target, x, y) {
    close();
    lastFocus = document.activeElement;
    const items = itemsFor(target);
    const name = 'Actions for ' + (nameOf(actionable(target) || target) || 'this element');
    // The wrapper holds the filter and the menu; role="menu" contains only menu items.
    menu = document.createElement('div');
    menu.className = 'ctx-menu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', name);
    const listId = 'ctx-list-' + Math.random().toString(36).slice(2, 7);
    menu.innerHTML = `<div class="ctx-filter" data-ctx-filter></div><p class="ctx-count" role="status" aria-live="polite" data-ctx-count></p><div role="menu" id="${listId}" aria-label="${esc(name)}">${itemsHtml(items)}</div><p class="ctx-none" data-ctx-none hidden>No action matches the filter.</p>`;
    const all = [...menu.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')].sort((a, b) => a.dataset.i - b.dataset.i);
    let btns = all.slice();
    let search = null;
    function applyFilter() {
      const res = filterMenuItems(items, search);
      const keep = new Set(res.shown);
      all.forEach((b, i) => { b.hidden = !keep.has(i); });
      btns = all.filter((b) => !b.hidden);
      const qrow = menu.querySelector('.ctx-quick'); if (qrow) qrow.hidden = !qrow.querySelector('[role="menuitem"]:not([hidden])');
      const sep = menu.querySelector('.ctx-sep'); if (sep) sep.hidden = !menu.querySelector('.ctx-tog:not([hidden])');
      menu.querySelector('[data-ctx-none]').hidden = btns.length > 0;
      menu.querySelector('[data-ctx-count]').textContent = res.filtered ? `${btns.length} of ${all.length} actions` : '';
      if (search && search.active()) search.setStatus(`${btns.length} of ${all.length}`);
      place();
    }
    // Keeps the whole menu on screen as the filter or its regex builder changes its height.
    function place() {
      if (!menu || !menu.isConnected) return;
      // Layout size, not the on-screen box: the opening animation scales the menu for a moment.
      const r = { width: menu.offsetWidth, height: menu.offsetHeight };
      menu.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
      menu.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
    }
    if (window.MVL && typeof window.MVL.makeSearch === 'function') {
      injectStyle();
      search = window.MVL.makeSearch({ placeholder: 'Filter actions', label: 'Filter the actions in this menu', snippetKey: 'context-menu', onChange: applyFilter });
      search.input.setAttribute('aria-controls', listId);
      menu.querySelector('[data-ctx-filter]').append(search.el);
    } else menu.querySelector('[data-ctx-filter]').remove();
    document.body.append(menu);
    place();
    if (window.ResizeObserver) new ResizeObserver(place).observe(menu);
    btns[0] && btns[0].focus();
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]'); if (!b) return; const it = items[+b.dataset.i];
      // A switch row flips its setting and stays open, so the new state can be read and flipped back.
      if (it.toggle) { try { it.run(); } finally { b.setAttribute('aria-checked', String(checkedOf(it))); } return; }
      close(); it.run();
    });
    // Escape in a filter that has text clears it (the field does that itself); Escape otherwise closes.
    let hadFilter = false;
    menu.addEventListener('keydown', (e) => { hadFilter = !!(search && e.target.closest('[data-ctx-filter]') && (search.input.value || (search.isRegex() && search.term()))); }, true);
    menu.addEventListener('keydown', (e) => {
      const inItems = !!e.target.closest('[role="menu"]');
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'Escape') { if (hadFilter) return; e.preventDefault(); close(); return; }
      if (!inItems) {
        if (e.key === 'ArrowDown' && e.target === (search && search.input) && btns.length) { e.preventDefault(); btns[0].focus(); }
        return; // the filter and its regex builder keep their own keys, Tab included
      }
      if (!btns.length) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0 && search) search.input.focus(); else btns[(i - 1 + btns.length) % btns.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); btns[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); btns[btns.length - 1].focus(); }
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && document.activeElement.classList.contains('ctx-q')) { e.preventDefault(); btns[(i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length].focus(); }
      else if (e.key === ' ' && document.activeElement.getAttribute('role') === 'menuitemcheckbox') { e.preventDefault(); document.activeElement.click(); }
      else if (e.key === 'Tab') { e.preventDefault(); close(); }
      else if (search && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.key !== ' ') {
        // Type to filter: the character goes into the filter field.
        e.preventDefault(); search.input.focus(); search.input.value += e.key; search.input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    // Leaving the menu with the keyboard closes it, as a click outside does.
    menu.addEventListener('focusout', (e) => { if (menu && e.relatedTarget && !menu.contains(e.relatedTarget)) { const m = menu; setTimeout(() => { if (menu === m && !m.contains(document.activeElement)) close(); }, 0); } });
  }

  // Shared by both menus: a press outside closes the open menu (its own menu button toggles it instead).
  document.addEventListener('pointerdown', (e) => { if (menu && !e.target.closest('.ctx-menu') && !(owner && owner.contains(e.target))) close(); }, true);
  window.addEventListener('blur', () => close());
  window.addEventListener('resize', () => { if (menu && !menu.contains(document.activeElement)) close(); });
  if (menuOnly) { window.MVLContext = { register: () => () => {}, open: () => {}, close, filterMenuItems, menuButton }; return; }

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
    // The shortcuts the menus show, working without the menu too.
    if (e.ctrlKey && e.shiftKey && (e.key === 'N' || e.key === 'n') && window.MVLNotify) { e.preventDefault(); window.MVLNotify.openCentre(); }
    if (e.ctrlKey && !e.shiftKey && e.key === ',') { e.preventDefault(); openSettings(); }
    if (e.ctrlKey && e.shiftKey && (e.key === 'C' || e.key === 'c')) {
      const block = document.activeElement && document.activeElement.closest && document.activeElement.closest('pre, code, .mono, .kv dd, .mname, .ipbig');
      if (block) { e.preventDefault(); copy(block.textContent.trim()); }
    }
  });
  // Long press on touch screens.
  let pressTimer = null;
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; pressTimer = setTimeout(() => open(e.target, e.clientX, e.clientY), 550); });
  for (const ev of ['pointerup', 'pointermove', 'pointercancel']) document.addEventListener(ev, () => clearTimeout(pressTimer));

  window.MVLContext = { register: (selector, items) => { const r = { selector, items }; registry.push(r); return () => registry.splice(registry.indexOf(r), 1); }, open, close, filterMenuItems, menuButton };
})();
