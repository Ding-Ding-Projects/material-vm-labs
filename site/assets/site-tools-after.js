'use strict';
// Runs after the shared tool modules on every site page. It adds the site's own tools (playfulness,
// narrator, notifications, dim sum surprise, settings export), puts the notification bell in the
// header, gives the changelog viewer the site's copy of CHANGELOG.md, and replaces wording that
// only fits the desktop apps with the exact reason something cannot work on a static site.
(function (root) {
  // ---------- settings export (pure, tested in tests/site-tools.test.mjs) ----------
  // Every site setting is a localStorage key starting with "mvl". Credentials never leave: the toy
  // lock and authenticator secrets kept in local storage, and the hash of the School mode PIN.
  const SECRET = /^mvl-safety-local:|^mvl-auth|vault|secret|token|password/i;
  function exportableSettings(entries, now) {
    const out = {}, skipped = [];
    for (const [k, v] of entries) {
      if (!/^mvl/.test(k)) continue;
      if (SECRET.test(k)) { skipped.push(k); continue; }
      let value = v;
      try { value = JSON.parse(v); } catch { value = v; }
      if (k === 'mvl-school-shared' && value && typeof value === 'object' && 'cred' in value) { value = Object.assign({}, value, { cred: value.cred ? '(left out: unlock PIN or password hash)' : null }); skipped.push(k + ' unlock hash'); }
      out[k] = value;
    }
    return { schema: 'mvl.site-settings/1', exported: new Date(now).toISOString(), note: 'Settings of the Material VM Labs documentation site in one browser. Lock and authenticator secrets and the School mode unlock hash are left out.', settings: out, leftOut: skipped.sort() };
  }
  if (typeof module === 'object' && module.exports) { module.exports = { exportableSettings }; return; }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ROOT = document.body.dataset.root || '';
  const T = root.MVLTools;
  const STATIC = 'This is the static documentation site: there is no desktop app main process behind this page.';
  const RECOVER = (T && T.RECOVER) || 'Everything here is kept only in this browser. To start over, clear this site\'s data in your browser.';

  // Wording the shared safety modules show when the main process is missing.
  if (root.MVLSafety) root.MVLSafety.NO_BRIDGE = STATIC;

  const section = (title, body) => `<section class="site-tool-sec"><h3>${esc(title)}</h3>${body}</section>`;
  function wrap(el, nodes, note) {
    el.classList.add('mvl-ui');
    for (const n of nodes) if (n) el.append(n);
    if (note) { const p = document.createElement('p'); p.className = 'note site-recover'; p.textContent = note; el.append(p); }
  }

  if (T) {
    if (root.MVLFunny) T.register({ id: 'playfulness', title: 'Playfulness and emoji', group: 'Personal', summary: 'How playful messages read in English and Cantonese, and the dialog emoji.', mount(el) {
      wrap(el, [root.MVLFunny.control()]);
      const demo = document.createElement('div'); demo.className = 'card site-funny-demo';
      const draw = () => { demo.innerHTML = section('Preview', `<p>${root.MVLFunny.emojiHTML('success')}${root.MVLFunny.html('success', 'The settings were saved in this browser.')}</p><p>${root.MVLFunny.html('error', 'The page could not be found.')}</p>`); };
      draw(); root.MVLFunny.onChange(() => { if (demo.isConnected) draw(); }); el.append(demo);
    } });
    if (root.MVLNarrator) T.register({ id: 'narrator', title: 'Narrator and voices', group: 'Personal', summary: 'Read site messages aloud with a voice per language (your browser\'s speech voices).', mount(el) {
      const why = 'speechSynthesis' in root ? '' : 'This browser has no speech synthesis (Web Speech API), so the narrator cannot speak here.';
      wrap(el, [root.MVLNarrator.control()], why || 'The voices listed are the ones this browser and operating system provide; the site has none of its own.');
    } });
    if (root.MVLNotify) T.register({ id: 'notifications', title: 'Notifications', group: 'Records', summary: 'Every message the site showed, kept in this browser until you clear it.', mount(el) {
      const box = document.createElement('div');
      box.innerHTML = `<div class="row"><button type="button" class="btn primary" data-open-centre>Open the notification centre</button><button type="button" class="btn sm" data-sample>Add a sample notification</button></div><p class="small">Ctrl+Shift+N opens the centre from any page. The bell in the header shows the unread count.</p>`;
      box.querySelector('[data-open-centre]').addEventListener('click', () => root.MVLNotify.openCentre());
      box.querySelector('[data-sample]').addEventListener('click', () => root.MVLNotify.push({ kind: 'info', title: 'Sample notification', body: 'Added from the Tools page so you can see how the centre keeps messages.' }));
      const prefs = root.MVLNotify.control();
      for (const b of prefs.querySelectorAll('[data-demo]')) b.closest('.row')?.remove(); // install celebrations do not happen on the site
      const takeover = prefs.querySelector('[data-p="takeovers"]'); if (takeover) takeover.closest('label').remove();
      wrap(el, [box, prefs]);
    } });
    if (root.MVLDimsum) T.register({ id: 'dimsum', title: 'Dim sum surprise', group: 'Personal', summary: 'A dish from the public dim sum catalogue, now and then.', mount(el) { wrap(el, [root.MVLDimsum.control()]); } });
    T.register({ id: 'site-settings-export', title: 'Export site settings', group: 'Records', summary: 'Download every setting this site keeps in your browser as JSON.', mount(el) {
      const box = document.createElement('div');
      box.innerHTML = `<p>Saves a JSON file with every Material VM Labs setting in this browser: theme, language, playfulness, narrator, focus modes, colours, appearance edits, tabs, notifications and lock layout.</p><div class="row"><button type="button" class="btn primary" data-export>Download settings JSON</button><button type="button" class="btn sm" data-copy>Copy as text</button></div><p class="small" role="status" data-export-msg></p><pre class="log" data-export-preview tabindex="0" aria-label="Preview of the export"></pre>`;
      const build = () => { const e = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); e.push([k, localStorage.getItem(k)]); } } catch { /* storage blocked */ } return exportableSettings(e, Date.now()); };
      const text = () => JSON.stringify(build(), null, 2);
      const msg = box.querySelector('[data-export-msg]'), pre = box.querySelector('[data-export-preview]');
      const refresh = () => { const d = build(); pre.textContent = JSON.stringify(d, null, 2); msg.textContent = `${Object.keys(d.settings).length} settings${d.leftOut.length ? `, ${d.leftOut.length} secret entries left out` : ''}.`; };
      box.querySelector('[data-export]').addEventListener('click', () => {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text()], { type: 'application/json' })); a.download = 'material-vm-labs-site-settings.json';
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); refresh();
      });
      box.querySelector('[data-copy]').addEventListener('click', () => navigator.clipboard?.writeText(text()).then(() => { msg.textContent = 'Copied.'; }, () => { msg.textContent = 'The clipboard is not available here; use Download instead.'; }));
      refresh(); wrap(el, [box], RECOVER);
    } });
    // Shared tools that need wording or data from the site.
    if (root.MVLChangelog && root.MVL_SITE_CHANGELOG) T.register({ id: 'changelog', title: 'Changelog viewer', group: 'Help', summary: 'Every version and what changed, searchable by text and date.', mount(el) {
      el.classList.add('mvl-ui');
      root.MVLChangelog.mount(el, { api: { load: () => Promise.resolve(root.MVL_SITE_CHANGELOG), openExternal: (url) => root.open(url, '_blank', 'noopener') } });
    } });
    // Tools that are on the Tools page only: the palette still finds them from every page.
    if (document.body.dataset.page !== 'tools.html' && root.MVLPalette && root.MVLPalette.register) {
      for (const [id, title] of [['base64-tools', 'Base64 toolkit'], ['file-converter', 'File converter'], ['changelog', 'Changelog viewer']]) root.MVLPalette.register({ id: 'tool-' + id, title: 'Open ' + title, group: 'Tools', run: () => T.open(id) });
    }
  }

  // ---------- the reset that is true on the site ----------
  // The shared lock surfaces name the desktop app's data folder as the way back in. On the site the
  // locks live in this browser's storage, so those lines are replaced with the site's reset.
  const DESKTOP_RESET = [/^Forgotten it\? Close the app and delete its application-data folder/, /^Locked out of a toy lock\? The fix is to delete this app's application-data folder/];
  function siteReset(node) {
    if (node.nodeType !== 1) return;
    for (const el of [node, ...node.querySelectorAll('p, span, div')]) {
      if (el.children.length > 2) continue;
      const t = (el.textContent || '').trim();
      if (DESKTOP_RESET.some((re) => re.test(t))) { el.textContent = 'Locked out of a toy lock? ' + RECOVER; el.classList.add('site-recover'); }
    }
  }
  siteReset(document.body);
  new MutationObserver((list) => { for (const m of list) { for (const n of m.addedNodes) siteReset(n); if (m.type === 'characterData' || (m.target && m.addedNodes.length && m.target.nodeType === 1)) siteReset(m.target); } }).observe(document.body, { childList: true, subtree: true });

  // ---------- notification bell in the header ----------
  if (root.MVLNotify && root.MVLNotify.bell) {
    const at = document.querySelector('.topbar-row .theme-btn');
    if (at && !document.querySelector('.topbar-row .notify-bell')) { const b = root.MVLNotify.bell(); b.classList.add('icon-btn', 'mvl-ui'); at.before(b); }
  }
  root.MVLSiteTools = { RECOVER, STATIC, exportableSettings };
})(typeof window !== 'undefined' ? window : globalThis);
