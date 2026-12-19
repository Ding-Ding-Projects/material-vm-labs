'use strict';
// Notification centre, action sounds and install takeovers.
//  - MVLNotify.push({ kind: 'info'|'success'|'error', title, body }) adds a non-blocking toast and
//    keeps the message in the centre (a bell button opens it) until it is cleared.
//  - MVLNotify.success({...}) / MVLNotify.failure({...}) show the full-screen install takeovers:
//    success celebrates and leaves on a click, Escape or after a few seconds; a failure stays until
//    it is dismissed. Both carry real values only. Settings can swap takeovers for notifications.
//  - Action sounds: MVLNotify.cue(name) plays one short synthesized cue (success, error, info, confirm,
//    refused, copy, save, undo) through one path that obeys the sound switch, the volume and focus mode.
(function () {
  const KEY = 'mvl-notify';
  const PREF = 'mvl-notify-prefs';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be unavailable */ } } };
  let items = store.get(KEY, []);
  let prefs = Object.assign({ takeovers: true, sounds: true }, store.get(PREF, {}));
  const listeners = new Set();
  const emit = () => { store.set(KEY, items.slice(0, 200)); for (const f of listeners) { try { f(); } catch { /* ignore */ } } };

  // ---------- sounds ----------
  // One shared, non-blocking playback path for every action cue. Each cue is a short synthesized
  // phrase (no audio files). It obeys the Action sounds switch, the Sound volume slider and the
  // low-stimulation focus mode, never overlaps itself, and fails silently when audio is unavailable:
  // the visible result and the screen-reader message never depend on it.
  // name: [waveform, [[frequency Hz, start s, length s], ...]]
  const CUES = {
    success: ['sine', [[523, 0, 0.18], [659, 0.11, 0.18], [784, 0.22, 0.24]]],
    error: ['triangle', [[392, 0, 0.2], [311, 0.11, 0.26]]],
    info: ['sine', [[660, 0, 0.2]]],
    confirm: ['sine', [[440, 0, 0.12], [880, 0.09, 0.2]]],
    refused: ['triangle', [[330, 0, 0.16]]],
    copy: ['sine', [[1046, 0, 0.08]]],
    save: ['sine', [[587, 0, 0.12], [784, 0.08, 0.16]]],
    undo: ['sine', [[784, 0, 0.1], [587, 0.07, 0.14]]],
  };
  let ctx = null; const last = {};
  function cue(name) {
    const c = CUES[name] || CUES.info;
    if (!prefs.sounds) return 'off';
    if (document.documentElement.dataset.adhdLowStimulation === 'on') return 'quiet';
    const vol = Math.max(0, Math.min(100, Number(prefs.volume == null ? 60 : prefs.volume)));
    if (!vol) return 'muted';
    const now = Date.now(); if (last[name] && now - last[name] < 120) return 'skipped'; last[name] = now;
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const peak = 0.2 * (vol / 100);
      for (const [f, at, len] of c[1]) {
        const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
        o.type = c[0]; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.03);
      }
      return 'played';
    } catch { return 'unavailable'; }
  }
  const tone = (kind) => cue(kind === 'success' ? 'success' : kind === 'error' ? 'error' : 'info');

  // ---------- centre ----------
  function push(n) {
    // GitHub Actions switched off for an account gets its own reveal (actions-disabled.js), as well as this entry.
    if (n && n.kind === 'error' && window.MVLActionsDisabled) window.MVLActionsDisabled.check(String(n.title || '') + '\n' + String(n.body || ''), '', { doing: n.title });
    const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind: n.kind || 'info', title: String(n.title || ''), body: String(n.body || ''), at: new Date().toISOString(), read: false };
    if (n.housekeeping) {
      item.housekeeping = true;
      items = items.filter(i => !i.housekeeping);
    }
    items.unshift(item); emit();
    if (!n.centreOnly && window.MVL && window.MVL.toast) window.MVL.toast(item.title + (item.body ? ': ' + item.body.split('\n')[0] : ''), item.kind);
    if (!n.silent) tone(item.kind);
    return item.id;
  }
  const unread = () => items.filter((i) => !i.read).length;

  function bell() {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'iconbtn notify-bell'; b.setAttribute('aria-haspopup', 'dialog');
    const draw = () => { const n = unread(); b.setAttribute('aria-label', n ? `Notifications, ${n} unread` : 'Notifications'); b.title = b.getAttribute('aria-label'); b.innerHTML = window.MVLIcon.html('notifications') + '<span class="rail-lbl" aria-hidden="true">Notices</span>' + (n ? `<span class="notify-badge" aria-hidden="true">${n > 99 ? '99+' : n}</span>` : ''); };
    listeners.add(draw); draw();
    b.addEventListener('click', openCentre);
    return b;
  }

  function openCentre() {
    let dlg = document.getElementById('notifyCentre');
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'notifyCentre'; dlg.className = 'm3-dialog side-sheet notify-centre'; dlg.setAttribute('aria-labelledby', 'notifyTitle');
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
        const a = e.target.closest('[data-n-act]'); if (!a) return;
        if (a.dataset.nAct === 'close') dlg.close();
        if (a.dataset.nAct === 'read') { items.forEach((i) => { i.read = true; }); emit(); render(); }
        if (a.dataset.nAct === 'clear') { items = []; emit(); render(); }
        if (a.dataset.nAct === 'drop') { items = items.filter((i) => i.id !== a.dataset.id); emit(); render(); }
      });
      document.body.append(dlg);
    }
    function render() {
      dlg.innerHTML = `<div class="row"><h2 id="notifyTitle" class="grow">Notifications</h2><button type="button" class="iconbtn" data-n-act="close" aria-label="Close notifications">${window.MVLIcon.html('close')}</button></div>
<div class="row"><button type="button" class="btn sm" data-n-act="read" ${unread() ? '' : 'disabled'}>Mark all read</button><button type="button" class="btn sm danger" data-n-act="clear" ${items.length ? '' : 'disabled'}>Clear all</button></div>
${items.length ? `<ul class="notify-list">${items.map((i) => `<li class="notify-item ${i.read ? '' : 'unread'} k-${esc(i.kind)}"><span class="dot ${i.kind === 'success' ? 'lime' : i.kind === 'error' ? 'red' : 'cyan'}" aria-hidden="true"></span><div class="grow"><strong>${esc(i.title)}</strong>${i.body ? `<p>${esc(i.body)}</p>` : ''}${i.housekeeping ? '<div data-reminder-actions></div>' : ''}<time datetime="${esc(i.at)}">${esc(new Date(i.at).toLocaleString())}</time></div><button type="button" class="iconbtn" data-n-act="drop" data-id="${esc(i.id)}" aria-label="Remove ${esc(i.title)}">&times;</button></li>`).join('')}</ul>` : '<p class="empty-note">No notifications yet. Finished and failed operations show up here.</p>'}`;
      const slot = dlg.querySelector('[data-reminder-actions]');
      if (slot) window.MVLReminder?.centreActions(slot, () => {
        items = items.filter(i => !i.housekeeping); emit(); render();
      });
    }
    render();
    if (!dlg.open) dlg.showModal();
    items.forEach((i) => { i.read = true; }); emit();
  }

  // ---------- takeovers ----------
  let lastFocus = null;
  function fmtTime(ms) { if (!Number.isFinite(ms)) return 'not recorded'; const s = Math.round(ms / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; }
  function closeTakeover(el) {
    if (!el || !el.isConnected) return;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), window.MVLMotion && window.MVLMotion.reduced() ? 0 : 320);
    if (lastFocus && lastFocus.isConnected) lastFocus.focus();
  }
  function takeover(kind, d) {
    if (kind === 'failure' && d && window.MVLActionsDisabled) window.MVLActionsDisabled.check([d.title, d.error, ...(Array.isArray(d.lines) ? d.lines : [])].filter(Boolean).join('\n'), [d.command, d.where].filter(Boolean).join(' '), { doing: d.what || d.title, onRetry: d.onRetry });
    if (!prefs.takeovers) return push({ kind: kind === 'success' ? 'success' : 'error', title: d.title, body: [d.command, d.code != null ? 'exit code ' + d.code : '', d.ms != null ? fmtTime(d.ms) : ''].filter(Boolean).join(' · ') });
    lastFocus = document.activeElement;
    const el = document.createElement('div');
    el.className = 'takeover ' + kind; el.setAttribute('role', kind === 'success' ? 'status' : 'alertdialog'); el.setAttribute('aria-modal', kind === 'success' ? 'false' : 'true');
    el.setAttribute('aria-labelledby', 'tk-title'); el.tabIndex = -1;
    const shapes = kind === 'success' ? Array.from({ length: 18 }, (_, i) => `<i class="tk-shape s${i % 6}" style="--a:${i * 20}deg;--d:${80 + (i % 5) * 34}px"></i>`).join('') : '';
    const facts = [['What', d.what], ['Where', d.where], ['Command', d.command], ['Exit code', d.code != null ? String(d.code) : 'not recorded'], ['Time taken', fmtTime(d.ms)]].filter(([, v]) => v);
    el.innerHTML = `<div class="tk-backdrop" aria-hidden="true">${shapes}</div>
<div class="tk-card">
  <span class="tk-icon" aria-hidden="true">${window.MVLIcon.html(kind === 'success' ? 'check_circle' : 'warning', { fill: true, cls: 'tk-ms' })}</span>
  <span class="tk-over">${kind === 'success' ? 'Install finished' : 'Install stopped'}</span>
  <h2 id="tk-title">${window.MVLFunny ? window.MVLFunny.emojiHTML('takeover-' + kind) + window.MVLFunny.html(kind === 'success' ? 'success' : 'error', d.title) : esc(d.title)}</h2>
  <dl class="kv tk-facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd${k === 'Command' ? ' class="mono"' : ''}>${esc(v)}</dd>`).join('')}</dl>
  ${kind === 'failure' && d.lines && d.lines.length ? `<pre class="log tk-log" aria-label="Last lines of output">${esc(d.lines.join('\n'))}</pre>` : ''}
  <div class="row tk-actions">${kind === 'failure' ? `${d.onRetry ? '<button type="button" class="btn primary" data-tk="retry">Retry</button>' : ''}${d.onOpenLog ? '<button type="button" class="btn" data-tk="log">Open the full log</button>' : ''}<button type="button" class="btn light" data-tk="close">Dismiss</button>` : '<button type="button" class="btn primary" data-tk="close">Keep going</button><span class="small">Closes by itself in a few seconds.</span>'}</div>
</div>`;
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tk]');
      if (b && b.dataset.tk === 'retry') { closeTakeover(el); d.onRetry(); }
      else if (b && b.dataset.tk === 'log') d.onOpenLog();
      else if (b && b.dataset.tk === 'close') closeTakeover(el);
      else if (kind === 'success' && !e.target.closest('.tk-card')) closeTakeover(el);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeTakeover(el); }
      if (e.key === 'Tab' && kind === 'failure') { const f = [...el.querySelectorAll('button')]; if (!f.length) return; const i = f.indexOf(document.activeElement); if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); } }
    });
    document.body.append(el);
    if (window.MVLNarrator) window.MVLNarrator.say(kind === 'success' ? 'success' : 'error', d.title);
    requestAnimationFrame(() => el.classList.add('in'));
    (el.querySelector('[data-tk]') || el).focus();
    tone(kind === 'success' ? 'success' : 'error');
    push({ kind: kind === 'success' ? 'success' : 'error', title: d.title, body: [d.command, d.code != null ? 'exit code ' + d.code : ''].filter(Boolean).join(' · '), silent: true });
    if (kind === 'success') setTimeout(() => closeTakeover(el), 6000);
    return el;
  }

  // Settings: takeovers on or off, sounds on or off.
  function control() {
    const box = document.createElement('div');
    box.className = 'notify-control';
    box.innerHTML = `<label class="switch-row"><span>Full-screen install celebrations and alarms<br><span class="small">Off shows a notification instead.</span></span><input type="checkbox" role="switch" data-p="takeovers"></label>
<label class="switch-row"><span>Action sounds<br><span class="small">Short sounds when something finishes, fails, is confirmed, copied, saved or undone. Everything is also shown and announced.</span></span><input type="checkbox" role="switch" data-p="sounds"></label>
<label class="field">Sound volume <input type="range" min="0" max="100" step="5" data-v="volume" aria-label="Sound volume"></label><div class="row"><button type="button" class="btn sm" data-try="success">Try the sounds</button></div>
<div class="row"><button type="button" class="btn sm" data-demo="success">Preview the celebration</button><button type="button" class="btn sm" data-demo="failure">Preview the alarm</button></div>`;
    const sync = () => { for (const i of box.querySelectorAll('[data-p]')) i.checked = !!prefs[i.dataset.p]; const v = box.querySelector('[data-v]'); if (v) v.value = String(prefs.volume == null ? 60 : prefs.volume); };
    box.addEventListener('input', (e) => { if (e.target.dataset.v !== 'volume') return; prefs.volume = Number(e.target.value); store.set(PREF, prefs); });
    box.addEventListener('change', (e) => { const p = e.target.dataset.p; if (!p) return; prefs[p] = e.target.checked; store.set(PREF, prefs); window.MVLDataLocations?.remember({sounds:!!prefs.sounds,takeovers:!!prefs.takeovers}); });
    box.addEventListener('click', (e) => {
      const tr = e.target.closest('[data-try]'); if (tr) { let i = 0; for (const n of ['success', 'error', 'confirm', 'copy', 'save', 'undo']) setTimeout(() => cue(n), 450 * i++); return; }
      const b = e.target.closest('[data-demo]'); if (!b) return;
      const sample = { title: 'Preview: nothing was installed', what: 'Example only', where: 'Example only', command: 'mvl install example --file Setup.exe', code: b.dataset.demo === 'success' ? 0 : 1603, ms: 42000, lines: ['Example output line 1', 'Example output line 2'] };
      takeover(b.dataset.demo, sample);
    });
    if (window.MVLReminder) box.append(window.MVLReminder.control());
    if (window.MVLReporting) box.append(window.MVLReporting.controls(true));
    sync();
    return box;
  }

  function restorePreferences(value) {
    for (const key of ['sounds','takeovers']) if (typeof value[key] === 'boolean') prefs[key] = value[key];
    if (Number.isFinite(value.volume)) prefs.volume = Math.max(0, Math.min(100, value.volume));
    store.set(PREF,prefs);
    for (const input of document.querySelectorAll('.notify-control [data-p]')) input.checked = Boolean(prefs[input.dataset.p]);
  }
  // Sets one preference from elsewhere (the command palette's quick toggles) and keeps every open control in step.
  function setPreference(key, value) {
    if (!['sounds', 'takeovers'].includes(key)) return;
    prefs[key] = !!value; store.set(PREF, prefs); window.MVLDataLocations?.remember({sounds:!!prefs.sounds,takeovers:!!prefs.takeovers});
    for (const input of document.querySelectorAll('.notify-control [data-p]')) input.checked = Boolean(prefs[input.dataset.p]);
  }
  window.MVLNotify = { restorePreferences, setPreference, preferences: () => ({sounds:!!prefs.sounds,takeovers:!!prefs.takeovers,volume:prefs.volume == null ? 60 : prefs.volume}), cue, cues: () => Object.keys(CUES), push, dismissHousekeeping() { items = items.filter(i => !i.housekeeping); emit(); }, success: (d) => takeover('success', d), failure: (d) => takeover('failure', d), bell, openCentre, control, tone, onChange: (f) => listeners.add(f), list: () => items.slice() };
})();
