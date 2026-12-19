'use strict';
// Path drop helper (feature path-drop-helper): a drop target beside every folder and file path box.
// Mark a box with data-path-kind="folder", "file" or "save" (a new file: a dropped folder gets the
// file name added), and optionally data-path-ext=".vhdx .vhd" for the extensions a file box takes.
// A helper appears beside each marked box, including boxes added later. Exactly one item of the
// right kind is accepted; the real path comes from the preload (webUtils.getPathForFile) and the
// main process confirms it exists and whether it is a folder before the box changes. Anything else
// is refused with the reason and the box keeps its value. Browse and typing stay as they were.
// A window-wide drop target (the vocabulary file drop) steps aside over the helper.
(function () {
  const api = () => window.mvlPathDrop || null;
  const T = (s) => (window.MVLI18n && window.MVLI18n.t ? window.MVLI18n.t(s) : s);
  const CSS = `.pd-wrap{display:flex;gap:8px;align-items:stretch;flex-wrap:wrap}.pd-wrap>input,.pd-wrap>.gd-clearwrap{flex:1 1 220px;min-width:0}
.pd-zone{flex:0 0 auto;display:flex;align-items:center;gap:6px;min-height:44px;padding:0 12px;border:2px dashed color-mix(in srgb,currentColor 35%,transparent);border-radius:12px;font-size:13px;cursor:copy;user-select:none;max-width:100%;min-width:0;box-sizing:border-box;transition:transform .15s,background .15s,border-color .15s}
.pd-zone[data-state=over]{border-style:solid;border-color:var(--md-sys-color-primary,#0B7DA3);background:color-mix(in srgb,var(--md-sys-color-primary,#0B7DA3) 14%,transparent);transform:translateY(-2px)}
.pd-zone[data-state=ok]{border-style:solid;border-color:#0f7f5a;background:rgba(15,127,90,.12)}
.pd-zone[data-state=bad]{border-style:solid;border-color:#c2410c;background:rgba(194,65,12,.12)}
.pd-zone .pd-ic{--ms-size:20px;flex:none;width:20px;height:20px;overflow:hidden}
.pd-zone .pd-t{min-width:0;overflow-wrap:anywhere}
@media (max-width:560px){.pd-zone{flex-basis:100%}}
@media (prefers-reduced-motion: reduce){.pd-zone{transition:none}.pd-zone[data-state=over]{transform:none}}
:root.reduce-motion .pd-zone,[data-motion=reduce] .pd-zone{transition:none;transform:none}`;
  let styled = false;
  function style() { if (styled) return; styled = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }

  const exts = (input) => String(input.dataset.pathExt || '').toLowerCase().split(/[\s,]+/).filter(Boolean).map((e) => (e.startsWith('.') ? e : '.' + e));
  const sep = (p) => (/^[A-Za-z]:\\|\\\\/.test(p) ? '\\' : '/');
  const baseName = (p) => String(p || '').split(/[\\/]/).pop();

  // Decides what a drop of these items means for this box. Pure, so the node tests can use it.
  // items: [{ path, exists, isDir }] already read; returns { ok, value, reason }.
  function decide(kind, items, opts) {
    opts = opts || {};
    if (!items.length) return { ok: false, reason: 'Nothing was dropped that has a path on this computer.' };
    if (items.length > 1) return { ok: false, reason: `Drop one ${kind === 'file' ? 'file' : 'folder'}, not ${items.length} items.` };
    const it = items[0];
    if (!it.path) return { ok: false, reason: 'That item has no path on this computer (it may come from a browser or a phone).' };
    if (!it.exists) return { ok: false, reason: 'That path does not exist any more.' };
    if (kind === 'folder') return it.isDir ? { ok: true, value: it.path } : { ok: false, reason: 'That is a file; this box takes a folder.' };
    if (kind === 'file') {
      if (it.isDir) return { ok: false, reason: 'That is a folder; this box takes a file.' };
      const want = opts.ext || [];
      if (want.length && !want.some((e) => it.path.toLowerCase().endsWith(e))) return { ok: false, reason: `This box takes ${want.join(', ')} files; that is ${(/\.[^.\\/]+$/.exec(it.path) || ['a file without an extension'])[0]}.` };
      return { ok: true, value: it.path };
    }
    if (kind === 'save') {
      if (it.isDir) { const name = baseName(opts.current) || opts.defaultName || 'new'; return { ok: true, value: it.path.replace(/[\\/]+$/, '') + sep(it.path) + name }; }
      return { ok: false, reason: 'This box names a new file: drop the folder it should go in. An existing file is never overwritten.' };
    }
    return { ok: false, reason: 'This box does not take dropped items.' };
  }

  function attach(input) {
    if (!input || input.dataset.pathDrop === 'on' || !api()) return null;
    const kind = input.dataset.pathKind;
    if (!['folder', 'file', 'save'].includes(kind)) return null;
    style();
    input.dataset.pathDrop = 'on';
    const zone = document.createElement('div');
    zone.className = 'pd-zone';
    zone.setAttribute('data-path-drop-for', input.id || '');
    const idle = kind === 'file' ? 'Drop a file' : 'Drop a folder';
    zone.innerHTML = `<span class="ms pd-ic" aria-hidden="true" data-icon="${kind === 'file' ? 'upload' : 'folder_open'}"></span><span class="pd-t"></span><span class="pd-live" role="status" aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)"></span>`;
    const label = zone.querySelector('.pd-t'), live = zone.querySelector('.pd-live');
    const show = (state, text, say) => { zone.dataset.state = state; label.textContent = T(text); if (say) live.textContent = T(say); };
    show('idle', idle);
    zone.title = T(kind === 'file' ? 'Drop one file here to fill the box. Browse and typing still work.' : 'Drop one folder here to fill the box. Browse and typing still work.');
    // The helper sits right beside the box; a narrow window stacks it under the box.
    // When the clear-button helper already wrapped the box, wrap that wrapper instead, so the clear
    // button stays centred on the box and never on the box plus the drop target.
    const host = input.parentElement && input.parentElement.classList.contains('gd-clearwrap') ? input.parentElement : input;
    const wrap = document.createElement('span'); wrap.className = 'pd-wrap';
    host.parentNode.insertBefore(wrap, host); wrap.append(host, zone);
    let timer = null;
    const isFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    zone.addEventListener('dragenter', (e) => { if (!isFiles(e)) return; e.preventDefault(); e.stopPropagation(); show('over', kind === 'file' ? 'Let go to use this file' : 'Let go to use this folder'); });
    zone.addEventListener('dragover', (e) => { if (!isFiles(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; document.documentElement.classList.remove('vocab-drop'); });
    zone.addEventListener('dragleave', (e) => { if (!zone.contains(e.relatedTarget)) show('idle', idle); });
    zone.addEventListener('drop', async (e) => {
      e.preventDefault(); e.stopPropagation(); document.documentElement.classList.remove('vocab-drop');
      const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
      const items = [];
      for (const f of files.slice(0, 2)) { const p = api().pathFor(f); let st = { exists: false, isDir: false }; if (p) { try { st = await api().stat(p); } catch { /* treated as missing */ } } items.push({ path: p, exists: !!st.exists, isDir: !!st.isDir }); }
      const r = decide(kind, files.length > 2 ? new Array(files.length).fill({}) : items, { ext: exts(input), current: input.value, defaultName: input.dataset.pathDefaultName });
      clearTimeout(timer);
      if (window.MVLNotify && window.MVLNotify.cue) window.MVLNotify.cue(r.ok ? 'confirm' : 'refused');
      if (!r.ok) { show('bad', 'Refused', 'Refused: ' + r.reason + ' The box was not changed.'); zone.title = T(r.reason); }
      else { input.value = r.value; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); show('ok', 'Set', 'Path set to ' + r.value); zone.title = r.value; }
      timer = setTimeout(() => show('idle', idle), 4000);
    });
    return zone;
  }
  function scan(root) { for (const el of (root || document).querySelectorAll('input[data-path-kind]:not([data-path-drop])')) attach(el); }
  function start() { if (!api()) return; scan(document); new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches && n.matches('input[data-path-kind]')) attach(n); else if (n.querySelectorAll) scan(n); } }).observe(document.body, { childList: true, subtree: true }); }
  if (typeof window === 'undefined') { module.exports = { decide }; return; }
  window.MVLPathDrop = { attach, scan, decide };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
