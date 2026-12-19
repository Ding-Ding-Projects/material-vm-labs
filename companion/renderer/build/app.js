'use strict';
(function () {
  MVL.initTheme();
  const api = window.mvlBuild;
  MvlBuildPanel.mount(document.getElementById('bayRoot'), api, { rail: document.getElementById('rail') });
  const esc = MVL.esc;

  // The build wizard listens to the same build state stream as the panel; the panel keeps working underneath.
  const stateListeners = new Set();
  api.onState((s) => { for (const f of stateListeners) f(s); });

  const setup = window.MVLOnboarding.create({
    id: 'build', app: 'Material VM Labs Build', subtitle: 'First-run setup', finishLabel: 'Open the build view',
    skipHint: () => 'Skipped. Start a build any time from the rail.',
    steps: [
      { id: 'welcome', label: 'Welcome', note: 'What it does', info: true, title: 'Real builds from your checkout',
        intro: 'This runs the root build.bat and build-installer.bat of the checkout, shows each phase as it reports, and keeps the full log. Nothing is simulated.',
        render(body) { body.innerHTML = '<div class="onb-tiles"><div class="onb-tile"><span class="onb-ticon t1">' + window.MVLIcon.html('construction', { fill: true }) + '</span><strong>Build</strong><span class="small">Runs build.bat /s.</span></div><div class="onb-tile"><span class="onb-ticon t2">' + window.MVLIcon.html('play_circle', { fill: true }) + '</span><strong>Build and run</strong><span class="small">Builds, then opens mvl.bat tui.</span></div><div class="onb-tile"><span class="onb-ticon t3">' + window.MVLIcon.html('install_desktop', { fill: true }) + '</span><strong>Installer</strong><span class="small">Makes an unsigned Squirrel.Windows installer.</span></div></div>'; } },
      { id: 'repo', label: 'Repository', note: 'Required check', title: 'Confirm the repository',
        intro: 'Builds run in the checkout this app found. Make sure it is the one you mean.',
        render(body, ctx) {
          body.innerHTML = '<div class="onb-rows" data-rows><div><span class="pill cyan">Checking</span><span class="grow small">Looking for the checkout...</span></div></div><div class="row"><button type="button" class="btn primary" data-ok disabled>This is the right checkout</button><button type="button" class="btn" data-again>Check again</button></div>';
          const rows = body.querySelector('[data-rows]'), ok = body.querySelector('[data-ok]');
          const check = async () => {
            ok.disabled = true;
            rows.innerHTML = '<div><span class="pill cyan">Checking</span><span class="grow small">Looking for the checkout...</span></div>';
            let i;
            try { i = await api.info(); } catch (e) { i = { repo: '', repoNote: (e && e.message) || String(e) }; }
            ctx.data.repo = i.repo || ''; ctx.save();
            if (!rows.isConnected) return;
            if (i.repo) {
              rows.innerHTML = `<div><span class="pill lime">Found</span><span class="grow"><strong class="mono">${esc(i.repo)}</strong><br><span class="small">${esc(i.repoNote || '')}${i.embedded ? esc(' This app embeds ' + i.embedded.files + ' tracked files of commit ' + String(i.embedded.commit).slice(0, 12) + '.') : ''}</span></span></div>`;
              ok.disabled = false;
              if (ctx.result && ctx.result.status === 'ok' && ctx.data.confirmed !== i.repo) ctx.setResult('stale', 'The checkout changed since you confirmed it. Confirm it again.');
            } else {
              rows.innerHTML = `<div><span class="pill red">Not found</span><span class="grow small">${esc('No checkout is available, so builds are disabled. ' + (i.repoNote || ''))}</span></div>`;
              ctx.setResult('fail', 'No checkout found: ' + (i.repoNote || 'builds are disabled') + '. Open this app from a checkout, then check again.');
            }
          };
          ok.addEventListener('click', () => { ctx.data.confirmed = ctx.data.repo; ctx.save(); ctx.setResult('ok', 'Builds run in ' + ctx.data.repo + '.'); });
          body.querySelector('[data-again]').addEventListener('click', check);
          check();
        } },
      { id: 'first', label: 'First build', optional: true, title: 'Run a first build',
        intro: 'Runs build.bat /s in the confirmed checkout. It can take several minutes; you can finish setup while it runs and watch it in the build view.',
        render(body, ctx) {
          body.innerHTML = '<div class="row"><button type="button" class="btn primary mvl-shine" data-go>Start the build</button></div>';
          const go = body.querySelector('[data-go]');
          const r = ctx.result;
          if (r && r.status === 'run') go.disabled = true;
          if (r && (r.status === 'fail' || r.status === 'stale')) go.textContent = 'Try again';
          if (r && r.status === 'ok') go.textContent = 'Build again';
          go.addEventListener('click', async () => {
            go.disabled = true;
            ctx.setResult('run', 'Starting build.bat /s...');
            const onState = (s) => {
              if (s.state === 'running') { ctx.setResult('run', 'Building. The live log is in the build view underneath.'); return; }
              stateListeners.delete(onState);
              const msg = (s.message || '') + ' (exit ' + (s.code == null ? 'none' : s.code) + ' after ' + s.seconds + ' s)';
              ctx.setResult(s.state === 'succeeded' ? 'ok' : 'fail', s.state === 'succeeded' ? 'The build succeeded. ' + msg : s.state === 'cancelled' ? 'The build was cancelled and is incomplete. ' + msg : 'The build failed. ' + msg);
              if (go.isConnected) { go.disabled = false; go.textContent = s.state === 'succeeded' ? 'Build again' : 'Try again'; }
            };
            stateListeners.add(onState);
            let res;
            try { res = await api.start('build'); } catch (e) { res = { ok: false, error: (e && e.message) || String(e) }; }
            if (!res || !res.ok) {
              stateListeners.delete(onState);
              ctx.setResult('fail', 'The build could not start: ' + ((res && res.error) || 'no detail'));
              go.disabled = false; go.textContent = 'Try again';
            }
          });
        } }
    ],
    onFinish: () => { const g = document.querySelector('[data-go]'); if (g) g.focus(); }
  });

  document.getElementById('settingsBtn').addEventListener('click', () => {
    MVL.settingsDialog();
    const dlg = document.getElementById('settingsDialog');
    if (dlg && !dlg.querySelector('[data-setup-again]')) {
      const sec = document.createElement('section');
      sec.className = 'dlg-sec';
      sec.innerHTML = '<h3>Setup</h3><p class="small">Confirm the checkout again or run a first build.</p><button type="button" class="btn sm" data-setup-again>Run setup again</button>';
      sec.querySelector('[data-setup-again]').addEventListener('click', () => { dlg.close(); setup.start(true); });
      const closeRow = dlg.querySelector('[data-close]');
      const at = closeRow && closeRow.closest('.row, div');
      if (at && at.parentElement === dlg) dlg.insertBefore(sec, at); else dlg.append(sec);
      // History, exports and the changelog (shared/tools/manager-p1-*.js), when this build loads them.
      if (window.MVLHistory || window.MVLChangelog) {
        const more = document.createElement('section');
        more.className = 'dlg-sec';
        more.innerHTML = '<h3>History, exports and changelog</h3><p class="small">Every settings change is kept on this device with undo, redo and restore. Export your settings, or read what changed in each version.</p><div class="row"><button type="button" class="btn sm" data-p1="history">Settings history</button><button type="button" class="btn sm" data-p1="export">Export settings</button><button type="button" class="btn sm" data-p1="changelog">Changelog</button></div>';
        for (const b of more.querySelectorAll('[data-p1]')) b.hidden = b.dataset.p1 === 'changelog' ? !window.MVLChangelog : !window.MVLHistory;
        more.addEventListener('click', (e) => {
          const b = e.target.closest('[data-p1]'); if (!b) return;
          dlg.close(); // the sheets open above the page, so the modal settings dialog steps aside first
          if (b.dataset.p1 === 'export') window.MVLHistory.exportSettings();
          else if (b.dataset.p1 === 'history') window.MVLHistory.open(); else window.MVLChangelog.open();
        });
        dlg.insertBefore(more, sec);
      }
    }
  });
  // ---------- Build logs in an external editor ----------
  // Every run is also saved as a log file by the main process (src/build/build-log.js). These open the
  // newest one, or any recent one from Tools, External editor, through editor-ipc.js.
  const editorReport = (r) => (window.MVLEditor ? window.MVLEditor.report(r) : MVL.toast(r.ok ? 'Opened.' : 'Could not open it: ' + (r.error || 'no detail'), r.ok ? 'success' : 'error'));
  async function recentLogs() { const r = api.logs ? await api.logs() : { logs: [] }; return (r && r.logs) || []; }
  async function openNewestLog(editorKey) {
    if (!window.mvlEditor) { MVL.toast('External editors are unavailable in this window: the editor channel is not connected.', 'error'); return; }
    const logs = await recentLogs();
    if (!logs.length) { MVL.toast('There is no build log yet. Start a build first.', 'info'); return; }
    editorReport(await window.mvlEditor.open(logs[0].path, editorKey));
  }
  (window.MVLEditorTargets = window.MVLEditorTargets || []).push({
    id: 'build-logs', label: 'Build logs', summary: 'Every build run is saved as a log file. The 20 newest are kept.', empty: 'There are no build logs yet. Start a build first.',
    list: async () => (await recentLogs()).map((l) => ({ label: `${l.name}${l.running ? ' (running)' : ''} · ${Math.max(1, Math.round(l.bytes / 1024))} KB`, path: l.path }))
  });
  const bbtns = document.querySelector('#bayRoot .bbtns');
  if (bbtns && window.mvlEditor) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn sm'; b.dataset.reachLogs = ''; b.textContent = 'Open the log in VS Code';
    b.addEventListener('click', () => openNewestLog('vscode'));
    bbtns.append(b);
  }
  if (window.MVLContext && window.mvlEditor) {
    window.MVLContext.register('#bayRoot [data-log]', () => [
      { label: 'Open the newest build log in VS Code', shortcut: '', run: () => openNewestLog('vscode') },
      { label: 'Open the newest build log in your editor', shortcut: '', run: () => openNewestLog(null) }
    ]);
  }
  if (window.MVLPalette && window.mvlEditor) window.MVLPalette.register({ title: 'Open the newest build log in VS Code', hint: 'External editor', keywords: ['log', 'editor', 'vscode'], run: () => openNewestLog('vscode') });

  // A pointer at the Language setting, with its quick add beside it (guidance-forms.js).
  const phasesCard = document.querySelector('#bayRoot .bphases');
  if (phasesCard) {
    const p = document.createElement('p');
    p.className = 'small'; p.dataset.reachPointer = 'language';
    p.textContent = 'Buttons, phases and messages can show in Hong Kong Cantonese. Log lines stay as the build prints them.';
    phasesCard.append(p);
  }

  if (window.MVLPalette) window.MVLPalette.register({ title: 'Run setup again', hint: 'First-run setup', keywords: ['onboarding', 'wizard', 'setup'], run: () => setup.start(true) });
  setup.startIfNeeded();
})();
