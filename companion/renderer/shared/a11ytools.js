'use strict';
// Accessibility tools (feature accessibility-sizing): a visible entry on every screen, inside open
// dialogs too, with text size, contrast, reduced motion, stronger focus, larger targets, keyboard
// help, read-aloud and reset. Changes apply at once and persist in this window's storage. The entry
// can be hidden only through a separate "Hide accessibility button…" action and a confirmation with
// Cancel focused; Settings → Accessibility → Show accessibility button brings it back, and Reset
// shows it again. Read-aloud never speaks password fields, secret-marked or hidden content.
// Shared by the three desktop apps and the documentation site.
(function () {
  const KEY = 'mvl-a11y';
  const DEF = { size: 100, contrast: 'normal', motion: 'system', focus: false, targets: false, visible: true, rate: 1, voice: '' };
  const store = { get() { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return Object.assign({}, DEF); } }, set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable */ } } };
  let S = store.get();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIZES = [90, 100, 115, 130, 150, 175, 200];
  const CSS = `:root[data-a11y-contrast=high]{--md-sys-color-outline:currentColor;filter:contrast(1.25)}
:root[data-a11y-contrast=high] *{text-shadow:none!important}
:root[data-a11y-focus=strong] :focus-visible{outline:4px solid #ffbf00!important;outline-offset:3px!important;box-shadow:0 0 0 7px #000!important}
:root[data-a11y-targets=large] button,:root[data-a11y-targets=large] [role=button],:root[data-a11y-targets=large] a,:root[data-a11y-targets=large] select,:root[data-a11y-targets=large] input:not([type=hidden]){min-height:48px;min-width:48px}
:root[data-a11y-motion=reduce] *,:root[data-a11y-motion=reduce] *::before,:root[data-a11y-motion=reduce] *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}
.a11y-fab{position:fixed;right:16px;bottom:16px;z-index:2147483000;width:52px;height:52px;border-radius:26px;border:0;display:grid;place-items:center;background:#0B7DA3;color:#fff;font:600 22px/1 system-ui;box-shadow:0 4px 16px rgba(0,0,0,.25);cursor:pointer}
.a11y-fab.inline{position:static;width:44px;height:44px;margin-left:auto}
.a11y-panel{position:fixed;right:16px;bottom:80px;z-index:2147483001;width:min(360px,calc(100vw - 32px));max-height:min(80vh,640px);overflow:auto;background:Canvas;color:CanvasText;border-radius:20px;padding:16px;box-shadow:0 12px 40px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px;font:15px/1.45 system-ui}
.a11y-panel h2{margin:0;font-size:18px}.a11y-panel .a11y-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.a11y-panel .a11y-row>span{flex:1 1 120px}
.a11y-panel button,.a11y-panel select{min-height:44px;border-radius:12px;padding:0 12px;font:inherit}
.a11y-panel .a11y-seg button[aria-pressed=true]{background:#0B7DA3;color:#fff}
.a11y-panel .a11y-sep{border-top:1px solid color-mix(in srgb,CanvasText 20%,transparent);padding-top:10px}
.a11y-panel kbd{font:12px ui-monospace,monospace;padding:1px 6px;border:1px solid;border-radius:6px}
.a11y-confirm{border:2px solid #c2410c;border-radius:14px;padding:10px;display:flex;flex-direction:column;gap:8px}`;
  function apply() {
    const d = document.documentElement;
    d.style.fontSize = S.size === 100 ? '' : S.size + '%';
    d.dataset.a11yContrast = S.contrast; d.dataset.a11yFocus = S.focus ? 'strong' : 'normal'; d.dataset.a11yTargets = S.targets ? 'large' : 'normal';
    if (S.motion === 'reduce') d.dataset.a11yMotion = 'reduce'; else delete d.dataset.a11yMotion;
    if (window.MVLMotion && window.MVLMotion.set && S.motion !== 'system') { try { window.MVLMotion.set(S.motion === 'reduce'); } catch { /* optional */ } }
    syncFabs();
  }
  function set(patch) { S = Object.assign(S, patch); store.set(S); apply(); if (panel) drawPanel(); for (const f of listeners) try { f(S); } catch { /* listener gone */ } }
  const listeners = new Set();

  // ---------- entry points: the floating button, and a proxy inside every open modal dialog ----------
  function fab(inline) { const b = document.createElement('button'); b.type = 'button'; b.className = 'a11y-fab' + (inline ? ' inline' : ''); b.setAttribute('aria-label', 'Accessibility tools'); b.title = 'Accessibility tools (Alt+Shift+A)'; b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('data-a11y-fab', ''); b.textContent = '♿'; b.addEventListener('click', () => toggle(b)); return b; }
  function syncFabs() {
    if (!document.body) return;
    let main = document.querySelector('body > .a11y-fab');
    if (S.visible && !main) document.body.append(fab(false)); if (!S.visible && main) main.remove();
    for (const dlg of document.querySelectorAll('dialog[open]')) {
      const has = dlg.querySelector(':scope > .a11y-fab, :scope > form > .a11y-fab, [data-a11y-proxy]');
      if (S.visible && !has) { const b = fab(true); b.setAttribute('data-a11y-proxy', ''); b.style.position = 'absolute'; b.style.right = "12px"; b.style.bottom = "12px"; dlg.append(b); }
      if (!S.visible && has) has.remove();
    }
  }

  // ---------- the panel ----------
  let panel = null, opener = null;
  function host() { const open = [...document.querySelectorAll('dialog[open]')]; return open.length ? open[open.length - 1] : document.body; }
  function toggle(from) { if (panel) close(); else open(from); }
  function open(from) {
    opener = from || document.activeElement;
    panel = document.createElement('section'); panel.className = 'a11y-panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Accessibility tools');
    host().append(panel); drawPanel();
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    const first = panel.querySelector('button, select'); if (first) first.focus();
  }
  function close() { if (!panel) return; panel.remove(); panel = null; if (opener && opener.isConnected) opener.focus(); }
  const speechOk = () => typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';
  function drawPanel(confirming) {
    const seg = (key, opts) => `<span class="a11y-seg" role="group">${opts.map(([v, l]) => `<button type="button" data-set="${key}" data-val="${v}" aria-pressed="${String(S[key]) === String(v)}">${l}</button>`).join('')}</span>`;
    const voices = speechOk() ? speechSynthesis.getVoices() : [];
    panel.innerHTML = `<h2>Accessibility tools</h2>
<div class="a11y-row"><span>Text size: ${S.size}%</span><button type="button" data-act="smaller" aria-label="Smaller text">A−</button><button type="button" data-act="bigger" aria-label="Larger text">A+</button></div>
<div class="a11y-row"><span>Contrast</span>${seg('contrast', [['normal', 'Normal'], ['high', 'High']])}</div>
<div class="a11y-row"><span>Motion</span>${seg('motion', [['system', 'As the system'], ['reduce', 'Reduced']])}</div>
<div class="a11y-row"><span>Stronger focus ring</span>${seg('focus', [['false', 'Off'], ['true', 'On']])}</div>
<div class="a11y-row"><span>Larger targets</span>${seg('targets', [['false', 'Off'], ['true', 'On']])}</div>
<div class="a11y-sep"><strong>Read aloud</strong>${speechOk() ? `<div class="a11y-row"><button type="button" data-act="read">Read this screen</button><button type="button" data-act="pause">Pause or resume</button><button type="button" data-act="stop">Stop</button></div>
<div class="a11y-row"><span>Voice</span><select data-x="voice" aria-label="Voice"><option value="">Default</option>${voices.map((v) => `<option value="${esc(v.name)}"${v.name === S.voice ? ' selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
<div class="a11y-row"><span>Speed: ${S.rate.toFixed(1)}×</span><button type="button" data-act="slower" aria-label="Slower">−</button><button type="button" data-act="faster" aria-label="Faster">+</button></div>
<p style="margin:0;font-size:13px">Reads selected text, or the open dialog or main area. Password boxes, secret values and hidden content are never read.</p>` : '<p style="margin:0;font-size:13px">Read-aloud is not available here: this window has no speech synthesis.</p>'}</div>
<div class="a11y-sep"><strong>Keyboard</strong><ul style="margin:4px 0;padding-left:18px;font-size:14px"><li><kbd>Tab</kbd> and <kbd>Shift+Tab</kbd> move between controls</li><li><kbd>Ctrl+Shift+F</kbd> opens the command palette</li><li><kbd>Ctrl+Shift+T</kbd> opens Tools</li><li><kbd>Shift+F10</kbd> or the Menu key opens a context menu</li><li><kbd>Alt+Shift+A</kbd> opens these tools</li><li><kbd>Escape</kbd> closes a menu or dialog</li></ul></div>
<div class="a11y-row a11y-sep"><button type="button" data-act="reset">Reset all</button><button type="button" data-act="close">Close</button></div>
<div class="a11y-sep">${confirming ? `<div class="a11y-confirm" role="alertdialog" aria-label="Hide the accessibility button?"><p style="margin:0">Hide the accessibility button? Your settings stay as they are. To bring it back, open <strong>Settings → Accessibility → Show accessibility button</strong>, or choose Reset all there.</p><div class="a11y-row"><button type="button" data-act="hide-cancel">Cancel</button><button type="button" data-act="hide-yes">Hide it</button></div></div>` : '<button type="button" data-act="hide">Hide accessibility button…</button>'}</div>`;
    if (confirming) panel.querySelector('[data-act="hide-cancel"]').focus();
  }
  // What read-aloud may speak: the selection, else the top dialog or main area, minus anything secret or hidden.
  function readableText() {
    const sel = String(window.getSelection ? window.getSelection() : '').trim();
    if (sel) { const node = window.getSelection().anchorNode; const el = node && (node.nodeType === 1 ? node : node.parentElement); if (el && el.closest('input[type=password], [data-secret], [aria-hidden=true], [hidden]')) return ''; return sel; }
    const scope = [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('main') || document.body;
    const clone = scope.cloneNode(true);
    for (const x of clone.querySelectorAll('input, textarea, select, script, style, [data-secret], [aria-hidden=true], [hidden], .a11y-panel, .a11y-fab, .sr-only, template')) x.remove();
    return clone.textContent.replace(/\s+/g, ' ').trim().slice(0, 20000);
  }
  function speak() {
    if (!speechOk()) return; speechSynthesis.cancel();
    const text = readableText(); if (!text) return;
    const u = new SpeechSynthesisUtterance(text); u.rate = S.rate;
    const v = speechSynthesis.getVoices().find((x) => x.name === S.voice); if (v) { u.voice = v; u.lang = v.lang; }
    speechSynthesis.speak(u);
  }
  document.addEventListener('click', (e) => {
    if (!panel || !panel.contains(e.target)) return;
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.set) return set({ [b.dataset.set]: b.dataset.val === 'true' ? true : b.dataset.val === 'false' ? false : b.dataset.val });
    const a = b.dataset.act; const i = SIZES.indexOf(S.size);
    if (a === 'bigger') set({ size: SIZES[Math.min(SIZES.length - 1, (i < 0 ? 1 : i) + 1)] });
    if (a === 'smaller') set({ size: SIZES[Math.max(0, (i < 0 ? 1 : i) - 1)] });
    if (a === 'read') speak();
    if (a === 'pause' && speechOk()) { if (speechSynthesis.paused) speechSynthesis.resume(); else speechSynthesis.pause(); }
    if (a === 'stop' && speechOk()) speechSynthesis.cancel();
    if (a === 'faster') set({ rate: Math.min(2, Math.round((S.rate + 0.1) * 10) / 10) });
    if (a === 'slower') set({ rate: Math.max(0.5, Math.round((S.rate - 0.1) * 10) / 10) });
    if (a === 'reset') { if (speechOk()) speechSynthesis.cancel(); set(Object.assign({}, DEF)); }
    if (a === 'close') close();
    if (a === 'hide') drawPanel(true);
    if (a === 'hide-cancel') { drawPanel(false); panel.querySelector('[data-act="hide"]').focus(); }
    if (a === 'hide-yes') { close(); set({ visible: false }); }
  });
  document.addEventListener('change', (e) => { if (panel && e.target.dataset.x === 'voice') set({ voice: e.target.value }); });
  document.addEventListener('keydown', (e) => { if (e.altKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) { e.preventDefault(); toggle(document.activeElement); } });

  // The restoration route: a Settings section that is always reachable, even with the entry hidden.
  function control() {
    const box = document.createElement('div'); box.className = 'a11y-control';
    box.innerHTML = '<label class="switch-row"><span>Show accessibility button<br><span class="small">The ♿ button on every screen and inside dialogs opens text size, contrast, motion, focus, larger targets, keyboard help and read-aloud. Alt+Shift+A also opens them.</span></span><input type="checkbox" role="switch" data-a11y-visible></label><div class="row"><button type="button" class="btn sm" data-a11y-open>Open accessibility tools</button><button type="button" class="btn sm" data-a11y-reset>Reset accessibility settings</button></div>';
    const sw = box.querySelector('[data-a11y-visible]'); const sync = () => { sw.checked = !!S.visible; }; sync(); listeners.add(sync);
    sw.addEventListener('change', () => set({ visible: sw.checked }));
    box.querySelector('[data-a11y-open]').addEventListener('click', (e) => open(e.currentTarget));
    box.querySelector('[data-a11y-reset]').addEventListener('click', () => set(Object.assign({}, DEF)));
    return box;
  }

  const style = document.createElement('style'); style.textContent = CSS; (document.head || document.documentElement).append(style);
  apply();
  // A page can ask for the Settings control by leaving an empty [data-a11y-control] (the site's Settings page does).
  const mountControls = () => { for (const m of document.querySelectorAll('[data-a11y-control]:empty')) m.append(control()); };
  const start = () => { syncFabs(); mountControls(); new MutationObserver(() => syncFabs()).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'], childList: true }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  if (speechOk() && speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', () => { if (panel) drawPanel(); });
  window.MVLA11y = { open, close, control, state: () => Object.assign({}, S), set, readableText };
})();
