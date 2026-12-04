'use strict';
// Media page cards, drawn from design/canvases/10-soft-glass (OperationsMedia, "Media and golden
// images"): one rich card per kind of media with an icon tile, a status chip, the verified file and
// its SHA-256 when there is one, progress while this app is really working on it, and its actions.
//
// Every status comes from real data: the media folder (mvl:media-info), the Server ISO inspection,
// `mvl golden status`, and the operations running in this app's Running operations panel. When a
// value is not known the card says so instead of guessing.
//
// app.js keeps the behaviour (the element ids and handlers are unchanged); this file draws.
//   MVLMediaView.markup()                      the page's cards as HTML
//   MVLMediaView.evaluation(page, media)       Windows 11 card from mvl:media-info
//   MVLMediaView.server(page, result)          Server 2025 card after an inspection
//   MVLMediaView.golden(page, status)          golden image and builder cards from mvl golden status
//   MVLMediaView.watch(page, activityBox)      follows this app's running operations
(function () {
  const icon = (name, o) => (window.MVLIcon ? window.MVLIcon.html(name, o) : '');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KINDS = { configmgr: 'Configuration Manager', exchange: 'Exchange Server', test: 'Test image' };

  // [icon, tone] for every chip state. Tones: ok, busy, warn, bad, off.
  const CHIP = {
    'Reading the media folder': ['hourglass_empty', 'off'], 'Verified': ['verified', 'ok'], 'Not checked yet': ['warning', 'warn'],
    'Not downloaded': ['cloud_download', 'off'], 'Checking': ['progress_activity', 'busy'], 'Not inspected yet': ['pending', 'off'],
    'Inspecting': ['progress_activity', 'busy'], 'Inspection failed': ['error', 'bad'], 'Checking the builder': ['hourglass_empty', 'off'],
    'Status unavailable': ['warning', 'warn'], 'Builder not set up': ['pending', 'off'], 'Ready': ['check_circle', 'ok'],
    'Needs a refresh': ['warning', 'warn'], 'Building on GitHub': ['progress_activity', 'busy'], 'Downloading to this PC': ['progress_activity', 'busy'],
    'Last build succeeded': ['check_circle', 'ok'], 'No build yet': ['hourglass_empty', 'off'], 'Setting up': ['progress_activity', 'busy']
  };
  function chip(el, text, tone) {
    if (!el) return;
    const c = CHIP[text] || ['error', tone || 'bad'];
    el.className = 'mg-chip t-' + (tone || c[1]);
    el.innerHTML = `<span class="ms${c[0] === 'progress_activity' ? ' op-spin' : ''}" data-icon="${c[0]}" aria-hidden="true"></span><span></span>`;
    el.lastChild.textContent = text;
  }

  const card = (key, tile, shape, title, sub, body, acts) => `<section class="card mg-card" data-media="${key}" aria-labelledby="mg-${key}-t">
  <div class="mg-top"><span class="mg-tile hue-${key} sh-${shape}" aria-hidden="true">${icon(tile, { fill: true })}</span><div class="mg-id"><h2 id="mg-${key}-t">${title}</h2><span class="small">${sub}</span></div></div>
  <span class="mg-chip t-off" data-chip role="status"></span>
  ${body}
  <div class="mg-prog" data-prog hidden><div class="bar run"><i></i></div><span class="small" data-prog-t></span></div>
  <div class="mg-acts">${acts}</div>
</section>`;
  const btn = (id, ic, label, cls, aria) => `<button type="button" class="btn ${cls || 'tonal'}"${id ? ` id="${id}"` : ''}${aria ? ` aria-label="${aria}"` : ''}>${icon(ic)}${label}</button>`;
  const follow = (kind) => `<button type="button" class="btn tonal" data-follow-op="${kind}" hidden>${icon('visibility')}Follow the build</button>`;
  const run = '<div class="mg-file" data-run hidden></div>';

  function markup() {
    return `<div class="mg-grid">
${card('win', 'album', 'soft', 'Windows 11 evaluation', 'Official Microsoft evaluation media for unattended installs',
    '<div id="mList" class="mg-files"></div>',
    btn('mCheck', 'fact_check', 'Check media', 'primary') + btn('mFolder', 'folder_open', 'Open media folder'))}
${card('server', 'dns', 'round', 'Windows Server 2025', 'Installation media for domain controllers',
    '<div class="mg-file" data-file hidden></div><p class="small mg-note" role="status" id="serverMediaStatus">Inspect an ISO you already have to see its editions and SHA-256.</p><div class="mg-files" id="serverMediaEditions"></div>',
    btn('serverMakeDc', 'add_circle', 'Create a domain controller', 'primary') + btn('serverMediaChoose', 'search', 'Inspect Server ISO'))}
${card('configmgr', 'deployed_code', 'leaf', 'Configuration Manager', 'Golden image, encrypted on GitHub',
    run + '<p class="small mg-note">Windows Server 2025 (evaluation) with SQL Server, the Windows ADK and Configuration Manager in place. Two to four hours to build; about 15 GB to download.</p>',
    btn('goldenDownloadCm', 'download', 'Download', 'primary', 'Download the Configuration Manager image') + btn('goldenBuildCm', 'construction', 'Build', 'tonal', 'Build the Configuration Manager image') + follow('configmgr'))}
${card('exchange', 'mail', 'leaf2', 'Exchange Server', 'Golden image, encrypted on GitHub',
    run + '<p class="small mg-note">Windows Server 2025 (evaluation) with every Windows update, the features and runtimes Exchange needs, and the Exchange media in place.</p>',
    btn('goldenDownloadEx', 'download', 'Download', 'primary', 'Download the Exchange image') + btn('goldenBuildEx', 'construction', 'Build', 'tonal', 'Build the Exchange image') + follow('exchange'))}
${card('test', 'science', 'soft', 'Test image', 'Seeded bytes that prove the build and download path',
    run + '<p class="small mg-note">Built in minutes, then downloaded, decrypted and compared byte for byte with its seed.</p>',
    btn('goldenDownload', 'download', 'Download and check', 'primary', 'Download and check the test image') + btn('goldenBuild', 'construction', 'Build', 'tonal', 'Build a test image') + follow('test'))}
${card('builder', 'rocket_launch', 'round', 'Golden image builder', 'A public repository in your GitHub account',
    `<p class="small mg-note">Each image is encrypted to a key that never leaves this PC, so only ciphertext is published and only this PC can open it.</p>
  <p class="small mg-note" role="status" id="goldenStatus">Reading the golden image setup…</p>
  <label class="field">Repository name<input id="goldenRepo" value="material-vm-labs-golden" autocomplete="off" spellcheck="false"></label>
  <p class="small mg-note">Each image build generates its own temporary guest setup credential.</p>
  <label class="mg-check"><input type="checkbox" id="goldenCheckHashes" checked> Check download hashes</label>
  <p class="small mg-note" id="goldenHashNote"></p>`,
    btn('goldenSetup', 'rocket_launch', 'Set up golden image builds', 'primary') + btn('goldenRefresh', 'refresh', 'Refresh builder status') + btn('goldenOpenFiles', 'folder_open', 'Open downloaded files'))}
</div>
<section class="card media-golden" aria-labelledby="mg-reports-t">
  <div class="mg-top"><span class="mg-tile hue-reports sh-soft" aria-hidden="true">${icon('description', { fill: true })}</span><div class="mg-id"><h2 id="mg-reports-t">Build reports</h2><span class="small">Every detail, log and problem of a build, decrypted on this PC</span></div></div>
  <p class="small" style="margin:0">Open a neutral report on loopback on this PC, or use the private desktop viewer. Authenticated HTTPS is required for LAN reporting and is currently unavailable.</p>
  <div id="goldenReports" class="mg-reports"></div>
  <h3 style="margin:0">Your own wording in the report</h3>
  <p class="small" style="margin:0">Selected wording is protected on this PC and applied after decryption when the private desktop report opens. The container report and downloads keep their original wording.</p>
  <div class="row">${btn('goldenWords', 'translate', 'Use a vocabulary file')}${btn('goldenWordsClear', 'delete', 'Remove it')}</div>
</section>`;
  }

  const q = (page, key) => page.querySelector(`[data-media="${key}"]`);
  const short = (h) => /^[0-9a-f]{64}$/i.test(String(h || '')) ? h.slice(0, 8) + '…' + h.slice(-4) : '';
  function size(n) {
    n = Number(n); if (!Number.isFinite(n) || n < 0) return '';
    const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return (i ? n.toFixed(1) : String(n)) + ' ' + u[i];
  }

  // Windows 11 evaluation: receipts are verified files; other files are on disk but not checked.
  function evaluation(page, m) {
    const c = q(page, 'win'), list = page.querySelector('#mList');
    const st = live.media ? 'Checking' : null;
    if (!m) { chip(c.querySelector('[data-chip]'), st || 'Reading the media folder'); list.innerHTML = ''; return; }
    const receipts = Array.isArray(m.receipts) ? m.receipts : [], files = Array.isArray(m.files) ? m.files : [];
    const known = new Set(receipts.map((r) => r.file));
    const rows = receipts.map((r) => {
      const f = files.find((x) => x.name === r.file);
      const h = short(r.sha256);
      return `<div class="mg-file ok"><span class="mg-fn" title="${esc(r.file || r.name)}">${esc(r.file || r.name)}</span><span class="mg-fh mono"${h ? ` title="SHA-256 ${esc(r.sha256)}"` : ''}>${h ? 'SHA-256 ' + esc(h) : 'SHA-256 not recorded'}${f ? ' · ' + esc(size(f.bytes)) : ''}${r.host ? ' · from ' + esc(r.host) : ''}</span></div>`;
    });
    for (const f of files) if (!known.has(f.name) && !/^media-.*\.json$/i.test(f.name)) rows.push(`<div class="mg-file"><span class="mg-fn" title="${esc(f.name)}">${esc(f.name)}</span><span class="mg-fh mono">${esc(size(f.bytes))} · not checked</span></div>`);
    list.innerHTML = rows.length ? rows.join('') : `<p class="small mg-note">No media downloaded yet in ${esc(m.dir || 'the media folder')}.</p>`;
    chip(c.querySelector('[data-chip]'), st || (receipts.some((r) => short(r.sha256)) ? 'Verified' : rows.length ? 'Not checked yet' : 'Not downloaded'));
    const b = page.querySelector('#mCheck'); if (b) b.lastChild.textContent = receipts.length ? 'Check again' : 'Check media';
  }

  // Windows Server 2025: 'idle' | 'busy' | { ok, path, sha256 } | { error }
  function server(page, r) {
    const c = q(page, 'server'), file = c.querySelector('[data-file]');
    if (r === 'busy') { chip(c.querySelector('[data-chip]'), 'Inspecting'); return; }
    if (r && r.ok && /^[0-9a-f]{64}$/i.test(String(r.sha256 || ''))) {
      chip(c.querySelector('[data-chip]'), 'Verified');
      const name = String(r.path || '').split(/[\\/]/).pop();
      file.hidden = false;
      file.innerHTML = `<span class="mg-fn" title="${esc(name)}">${esc(name)}</span><span class="mg-fh mono" title="SHA-256 ${esc(r.sha256)}">SHA-256 ${esc(short(r.sha256))}</span>`;
      return;
    }
    if (r && r.error) { chip(c.querySelector('[data-chip]'), 'Inspection failed'); return; }
    if (!c.querySelector('[data-chip]').textContent) chip(c.querySelector('[data-chip]'), 'Not inspected yet');
  }

  // Golden images: status = { ok, registered, ready, setup } from mvl golden status, or null while reading.
  let lastGolden = null;
  function golden(page, s) {
    if (s !== undefined) lastGolden = s;
    s = lastGolden;
    const b = q(page, 'builder');
    chip(b.querySelector('[data-chip]'), live.setup ? 'Setting up' : !s ? 'Checking the builder' : !s.ok ? 'Status unavailable' : !s.registered ? 'Builder not set up' : s.ready ? 'Ready' : 'Needs a refresh');
    for (const kind of Object.keys(KINDS)) {
      const c = q(page, kind), runEl = c.querySelector('[data-run]');
      const setup = s && s.ok && s.registered ? s.setup : null;
      const active = setup && setup.builds && setup.builds[kind], last = setup && setup.lastBuilds && setup.lastBuilds[kind];
      const busy = live.build.has(kind), down = live.download.has(kind);
      const conc = last && /^[a-z_ ]{1,24}$/.test(String(last.conclusion || '')) ? last.conclusion : '';
      const text = down ? 'Downloading to this PC' : busy || active ? 'Building on GitHub' : !s ? 'Checking the builder' : !s.ok ? 'Status unavailable' : !setup ? 'Builder not set up' :
        conc === 'success' ? 'Last build succeeded' : conc ? 'Last build: ' + conc : 'No build yet';
      chip(c.querySelector('[data-chip]'), text, text.startsWith('Last build: ') ? 'bad' : undefined);
      const id = active ? active.runId : last ? last.runId : null;
      runEl.hidden = !/^\d{1,20}$/.test(String(id == null ? '' : id));
      runEl.innerHTML = runEl.hidden ? '' : `<span class="mg-fn">${active ? 'Running on GitHub' : 'Last run on GitHub'}</span><span class="mg-fh mono">Run ${esc(String(id))}</span>`;
      const prog = c.querySelector('[data-prog]');
      prog.hidden = !(busy || down);
      prog.querySelector('[data-prog-t]').textContent = down ? 'Downloading in Running operations' : busy ? 'Followed in Running operations' : '';
      c.querySelector('[data-follow-op]').hidden = !(busy || down);
    }
  }

  // What this app is running right now, read from the Running operations panel.
  const live = { media: false, setup: false, build: new Set(), download: new Set() };
  function watch(page, box, onMedia) {
    const scan = () => {
      const on = [...box.querySelectorAll('.opcard:not([data-final])')];
      live.media = on.some((c) => c.dataset.op === 'media');
      live.setup = on.some((c) => c.dataset.op === 'golden-setup');
      live.build = new Set(on.filter((c) => /^golden-(build|follow)$/.test(c.dataset.op)).map((c) => c.dataset.kind));
      live.download = new Set(on.filter((c) => /^golden-(download|open)$/.test(c.dataset.op)).map((c) => c.dataset.kind));
      const w = q(page, 'win'); w.querySelector('[data-prog]').hidden = !live.media;
      w.querySelector('[data-prog-t]').textContent = live.media ? 'Checking in Running operations' : '';
      golden(page); if (onMedia) onMedia();
    };
    new MutationObserver(scan).observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-final'] });
    page.addEventListener('click', (e) => {
      const b = e.target.closest('[data-follow-op]'); if (!b) return;
      const op = box.querySelector(`.opcard:not([data-final])[data-kind="${b.dataset.followOp}"]`);
      if (op) { op.scrollIntoView({ block: 'nearest' }); op.querySelector('.log').focus(); }
    });
    scan();
  }

  const api = { markup, evaluation, server, golden, watch, chip };
  window.MVLMediaView = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
