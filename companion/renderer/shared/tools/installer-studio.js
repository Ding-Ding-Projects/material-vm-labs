'use strict';
// Installer Studio (feature installer-builder): the Tools entry. The studio itself is the reference
// Installer Studio, vendored at a pinned commit and opened in its own sandboxed window through
// window.mvlInstallerStudio (companion/src/shared/installer-studio-ipc.js). Built from the
// InstallerStudio board on the design canvas.
(function () {
  if (!window.MVLTools) return;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (t, kind) => { if (window.MVL && window.MVL.toast) window.MVL.toast(t, kind); };
  const CAN = [
    'One project builds Inno Setup, NSIS, WiX MSI, Squirrel.Windows, a 7-Zip self-extractor and a portable zip',
    'Toolchains are fetched on first use, pinned by version and SHA-256, installed for you only',
    'Payload explorer with drag and drop from File Explorer, a drive browser and a virtual disk',
    'Setup flow canvas, prerequisites, launch conditions, shortcuts, registry and PATH',
    'Converters turn an existing installer into a project for every other format',
    'Install test: installs each output for you, checks it, uninstalls it and checks it is gone',
    'Unsigned is the default and always allowed; signing is optional and never stores a password',
  ];

  function mount(root) {
    root.classList.add('is-root');
    const api = window.mvlInstallerStudio;
    if (!api) {
      root.innerHTML = '<p class="is-note">Installer Studio needs the desktop app: it builds installers with programs on this computer, which a web page cannot run. Download Material VM Labs to use it.</p>';
      return () => {};
    }
    root.innerHTML = `
<p class="small">Build every installer from one project. This is the same Installer Studio as the stand-alone app, opened in its own window, with the same project files.</p>
<div class="is-actions"><button type="button" class="btn filled" data-a="open">Open Installer Studio</button><button type="button" class="btn" data-a="refresh">Check the toolchains again</button></div>
<div class="is-cols">
  <section class="is-card" aria-label="Toolchains"><p class="is-h">Toolchains</p><div data-x="tools" aria-live="polite"><p class="small">Reading…</p></div></section>
  <section class="is-card" aria-label="What it does"><p class="is-h">What it does</p><ul class="is-list">${CAN.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><p class="small" data-x="pin"></p></section>
</div>`;
    const $ = (s) => root.querySelector(s);
    let alive = true;
    async function refresh() {
      let st;
      try { st = await api.status(); } catch (e) { $('[data-x="tools"]').innerHTML = `<p class="is-note">Could not read the toolchains: ${esc(e.message)}</p>`; return; }
      if (!alive) return;
      const rows = (st.toolchains || []).map((t) => `<div class="is-row"><span>${esc(t.name)}</span><span class="is-mono">${esc(t.version)}</span><span class="is-chip" data-ok="${t.ready ? 'true' : 'false'}">${t.ready ? 'Ready' : 'Not installed'}</span><small>${esc(t.purpose)}</small></div>`).join('');
      $('[data-x="tools"]').innerHTML = (st.canBuild ? '' : `<p class="is-note">${esc(st.reason)}</p>`) + (rows || `<p class="small">${esc(st.toolchainsError || 'No toolchains listed.')}</p>`) + '<p class="small">Missing toolchains are fetched inside Installer Studio, from its Tools view.</p>';
      $('[data-x="pin"]').innerHTML = st.commit ? `Embedded from ${esc(st.source)} at <span class="is-mono">${esc(st.commit.slice(0, 12))}</span>.` : 'The embedded copy has no pin record.';
    }
    root.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      if (a.dataset.a === 'refresh') refresh();
      if (a.dataset.a === 'open') {
        try { const r = await api.open(); toast(r.focused ? 'Installer Studio is already open.' : 'Installer Studio opened in its own window.'); } catch (err) { toast('Could not open Installer Studio: ' + err.message, 'error'); }
      }
    });
    refresh();
    return () => { alive = false; };
  }

  let cleanup = null;
  window.MVLTools.register({ id: 'installer-studio', title: 'Installer Studio', group: 'Developer tools', summary: 'Build Inno Setup, NSIS, WiX MSI, Squirrel, self-extractor and zip installers from one project, convert installers and test them', mount(el) { cleanup = mount(el); }, unmount() { if (typeof cleanup === 'function') cleanup(); cleanup = null; } });
})();
