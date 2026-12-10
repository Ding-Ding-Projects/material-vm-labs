'use strict';
// Scheduled settings: rules that change the theme, language, seed colour, motion, display name and
// ADHD modes during chosen weekday and time windows. The schema, the matching and the precedence live
// in personal-core.js (and are tested there). Scheduled values are temporary overrides: they are never
// saved as your base settings, which return as soon as no rule applies.
// External sources (an HTTPS JSON document with an "active" member, or a Home Assistant entity) make
// a rule apply only while the source says on. They are read in the main process (window.mvlSources)
// every minute while the rule's window is open; a token is sealed there with the operating-system
// credential store and never comes back. With no answer in the last 5 minutes, or a source that says
// off, the rule is skipped and says why, so the base setting or a lower rule stays in effect.
(function () {
  const C = window.MVLPersonalCore;
  const { esc, store, history } = C;
  const KEY = 'mvl-schedule';
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const bridge = () => window.mvlSources || null;
  const SOURCES = bridge() ? { local: 'This device', api: 'HTTPS API: applies while it says active', homeassistant: 'Home Assistant entity: applies while it is on' } : { local: 'This device', api: 'HTTPS API (desktop app only)', homeassistant: 'Home Assistant entity (desktop app only)' };
  const UNAVAILABLE = 'External sources are read by the desktop app. Here the rule is kept but skipped, so your base setting stays in effect.';
  const FRESH = 5 * 60 * 1000;
  const answers = new Map(); // rule id -> { ok, active, detail, error, at }
  const sourceOn = (src, r) => { const a = answers.get(r.id); return !!(a && a.ok && a.active && Date.now() - a.at < FRESH); };
  function why(r) {
    const a = answers.get(r.id);
    if (!bridge()) return 'source needs the desktop app';
    if (!a) return 'waiting for the source';
    if (!a.ok) return 'source unreachable: ' + a.error;
    if (Date.now() - a.at >= FRESH) return 'no answer from the source for 5 minutes';
    return a.active ? 'source on' : 'source off (' + a.detail + ')';
  }
  async function poll(r) {
    if (!bridge()) return null;
    const a = await bridge().check({ ruleId: r.id, kind: r.source, url: r.sourceUrl, entity: r.sourceEntity }).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
    const res = Object.assign({ at: Date.now() }, a);
    answers.set(r.id, res);
    return res;
  }
  // Polls the external rules whose window is open now, then evaluates again.
  async function pollOpen() {
    const now = new Date();
    const open = schedule.rules.filter((r) => (r.source || 'local') !== 'local' && r.enabled !== false && !C.validateRule(r).length && C.matches(r, now));
    if (!open.length) return;
    await Promise.all(open.map(poll));
    evaluate();
  }
  const listeners = new Set();
  let schedule = C.migrateSchedule(store.get(KEY, null));
  let applied = {}, lastReport = { values: {}, skipped: [] }, timer = null, started = false;
  const warned = new Set();

  const school = () => !!(window.MVLSchool && window.MVLSchool.active());
  const seeds = () => Object.keys(window.MVL_SCHEMES || { Lagoon: 1 });
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'the system timezone'; } catch { return 'the system timezone'; } };
  const newId = () => 'r' + Math.random().toString(36).slice(2, 10);
  const saved = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch { return d; } };
  function persist(action, summary) { store.set(KEY, schedule); history.add('scheduled-settings', action, summary); evaluate(); }

  // ---------- applying overrides ----------
  const appliers = {
    theme: { on: (v) => window.MVL && window.MVL.applyTheme(v), off: () => window.MVL && window.MVL.applyTheme(saved('mvl-theme', 'system')) },
    lang: {
      on: (v) => { if (window.MVLSchool && window.MVLSchool.active()) return; C.setLangQuiet(v); },
      off: () => { if (window.MVLSchool && window.MVLSchool.active()) return; C.setLangQuiet(saved('mvl-lang', 'en')); }
    },
    seed: {
      on: (v) => { document.documentElement.dataset.seed = v; if (window.MVL) window.MVL.applyTheme(document.documentElement.dataset.themePref || 'system'); },
      off: () => { document.documentElement.dataset.seed = saved('mvl-seed', 'Lagoon'); if (window.MVL) window.MVL.applyTheme(document.documentElement.dataset.themePref || 'system'); }
    },
    reduceMotion: { on: (v) => { if (v) document.documentElement.dataset.reduceMotion = 'true'; else delete document.documentElement.dataset.reduceMotion; }, off: () => { if (saved('mvl-reduce-motion', 'false') === 'true') document.documentElement.dataset.reduceMotion = 'true'; else delete document.documentElement.dataset.reduceMotion; } },
    displayName: { on: (v) => window.MVLPersonal.displayName && window.MVLPersonal.displayName.setOverride(v), off: () => window.MVLPersonal.displayName && window.MVLPersonal.displayName.setOverride(null) }
  };
  for (const k of ['lowStimulation', 'focus', 'timeAwareness']) appliers['adhd.' + k] = { on: (v) => window.MVLPersonal.adhd && window.MVLPersonal.adhd.setOverride(k, v), off: () => window.MVLPersonal.adhd && window.MVLPersonal.adhd.setOverride(k, null) };

  function evaluate() {
    const report = C.resolve(schedule, new Date(), sourceOn);
    for (const k of Object.keys(appliers)) {
      const want = report.values[k], had = applied[k];
      if (want && (!had || had.value !== want.value)) { try { appliers[k].on(want.value); } catch { /* the base setting stays */ } }
      else if (!want && had) { try { appliers[k].off(); } catch { /* ignore */ } }
    }
    applied = report.values;
    for (const id of report.skipped) if (!warned.has(id)) {
      warned.add(id);
      const r = schedule.rules.find((x) => x.id === id);
      if (window.MVLNotify && r && (!bridge() || (answers.get(id) && !answers.get(id).ok))) window.MVLNotify.push({ kind: 'warning', title: 'Scheduled rule skipped', body: (r.label ? r.label + ': ' : '') + (bridge() ? why(r) : UNAVAILABLE), silent: true });
    }
    lastReport = report;
    for (const f of listeners) { try { f(report); } catch { /* listener errors stay local */ } }
  }

  // ---------- UI ----------
  function valueOptions(setting, current) {
    const def = C.SETTINGS[setting];
    if (setting === 'seed') {
      const custom = C.isSeedHex(current) && !C.isRainbow(current) && !seeds().includes(current) ? `<option value="${esc(current.toUpperCase())}" selected>Custom colour ${esc(current.toUpperCase())}</option>` : '';
      return `<select data-f="value">${seeds().map((s) => `<option${s === current ? ' selected' : ''}>${esc(s)}</option>`).join('')}<option value="${C.RAINBOW}"${C.isRainbow(current) ? ' selected' : ''}>Animated rainbow</option>${custom}</select>`
        + (window.MVLColourPicker ? `<button type="button" class="btn" data-psc-anycolour aria-haspopup="dialog">Pick any colour</button>` : '');
    }
    if (setting === 'displayName') return `<input type="text" maxlength="40" data-f="value" value="${esc(current || '')}">`;
    const label = (v) => ({ system: 'System', light: 'Light', dark: 'Dark', en: 'English', yue: 'Cantonese', bi: 'Bilingual', true: 'On', false: 'Off' })[String(v)] || String(v);
    return `<select data-f="value">${def.values.map((v) => `<option value="${esc(String(v))}"${String(v) === String(current) ? ' selected' : ''}>${esc(label(v))}</option>`).join('')}</select>`;
  }
  function describe(r) {
    const days = r.every ? 'Every day' : (r.days || []).slice().sort().map((d) => DAYS[d].slice(0, 3)).join(', ');
    const set = C.SETTINGS[r.setting] ? C.SETTINGS[r.setting].label : r.setting;
    const v = typeof r.value === 'boolean' ? (r.value ? 'on' : 'off') : r.value;
    const cross = r.start > r.end ? ' (crosses midnight)' : r.start === r.end ? ' (all day)' : '';
    const dates = r.startDate || r.endDate ? ', ' + (r.startDate || 'any date') + ' to ' + (r.endDate || 'no end date') : '';
    return `${days}, ${r.start} to ${r.end}${cross}${dates}: ${set} ${v}`;
  }
  function control() {
    const box = document.createElement('section');
    box.className = 'personal-card personal-schedule';
    const id = 'psc-' + Math.random().toString(36).slice(2, 7);
    box.setAttribute('aria-labelledby', id);
    box.innerHTML = `<h3 id="${id}">Scheduled settings</h3>
<p class="small" data-psc-tz></p>
<div data-psc-search></div>
<ol class="personal-rules" data-psc-list aria-label="Schedule rules, highest priority first"></ol>
<p class="small" data-psc-empty hidden>No rules yet. Your settings stay exactly as you set them until you add one.</p>
<div class="row"><button type="button" class="btn primary" data-psc-add>Add a rule</button><button type="button" class="btn" data-psc-export>Export rules</button><label class="btn personal-file">Import rules<input type="file" accept="application/json,.json" data-psc-import></label></div>
<p class="small" role="status" data-psc-status></p>
<form class="personal-form" data-psc-form hidden novalidate aria-label="Edit rule">
  <label class="field"><span>Label</span><input type="text" maxlength="60" data-f="label"></label>
  <label class="field"><span>Setting</span><select data-f="setting"></select></label>
  <label class="field"><span>Value</span><span data-psc-value></span></label>
  <div class="row"><label class="field"><span>Start time</span><input type="time" data-f="start" required></label><label class="field"><span>End time</span><input type="time" data-f="end" required></label></div>
  <label class="switch-row"><span>Every day</span><input type="checkbox" role="switch" data-f="every"></label>
  <fieldset class="personal-days" data-psc-days><legend>Weekdays</legend>${DAYS.map((d, i) => `<label class="chipbtn personal-day"><input type="checkbox" value="${i}" data-day> ${d.slice(0, 3)}</label>`).join('')}</fieldset>
  <div class="row"><label class="field"><span>From date (optional)</span><input type="date" data-f="startDate"></label><label class="field"><span>Until date (optional)</span><input type="date" data-f="endDate"></label></div>
  <label class="field"><span>Value comes from</span><select data-f="source">${Object.entries(SOURCES).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
  <div class="personal-src" data-psc-src hidden>
    <p class="small" data-psc-src-help></p>
    <label class="field"><span data-psc-url-label>Address</span><input type="url" inputmode="url" spellcheck="false" autocomplete="off" data-f="sourceUrl" placeholder="https://"></label>
    <label class="field" data-psc-entity-row><span>Entity id</span><input type="text" spellcheck="false" autocomplete="off" data-f="sourceEntity" placeholder="input_boolean.focus_time"></label>
    <label class="field"><span data-psc-token-label>Token (optional)</span><input type="password" autocomplete="off" spellcheck="false" data-psc-token placeholder="Kept sealed on this computer; never shown again"></label>
    <div class="row"><button type="button" class="btn sm" data-psc-test>Test now</button><button type="button" class="btn sm" data-psc-forget>Forget the stored token</button><span class="small" role="status" data-psc-test-out></span></div>
  </div>
  <label class="switch-row"><span>Rule enabled</span><input type="checkbox" role="switch" data-f="enabled" checked></label>
  <p class="errbox" role="alert" data-psc-err hidden></p>
  <div class="row"><button type="submit" class="btn primary">Save rule</button><button type="button" class="btn" data-psc-cancel>Cancel</button></div>
</form>`;
    const $ = (s) => box.querySelector(s);
    const form = $('[data-psc-form]'), list = $('[data-psc-list]'), status = $('[data-psc-status]');
    const search = window.MVL && window.MVL.makeSearch ? window.MVL.makeSearch({ placeholder: 'Search rules', label: 'Search schedule rules', onChange: () => renderList() }) : null;
    if (search) $('[data-psc-search]').append(search.el);
    let editing = null;

    function renderList() {
      $('[data-psc-tz]').textContent = 'Times are wall-clock times in ' + tz() + '. When clocks go forward, a window that starts in the skipped hour begins once the clock passes its start; when clocks go back, the repeated hour counts as inside the window both times. A window whose end is earlier than its start crosses midnight and belongs to the day it started; equal start and end means all day. When two rules set the same thing, the one higher in this list wins.';
      const rules = schedule.rules.filter((r) => !(school() && r.setting === 'lang')).filter((r) => !search || !search.active() || search.test(r.label + ' ' + describe(r)));
      $('[data-psc-empty]').hidden = schedule.rules.length > 0;
      list.innerHTML = rules.map((r) => {
        const i = schedule.rules.indexOf(r), active = lastReport.values[r.setting] && lastReport.values[r.setting].ruleId === r.id;
        const skipped = lastReport.skipped.includes(r.id), errs = C.validateRule(r, seeds());
        const ext = (r.source || 'local') !== 'local';
        const st = errs.length ? 'Invalid: ' + errs[0] : skipped ? 'Skipped: ' + why(r) : active ? 'Applying now' + (ext ? ' (' + why(r) + ')' : '') : r.enabled === false ? 'Disabled' : 'Waiting' + (ext && answers.get(r.id) ? ' (' + why(r) + ')' : '');
        return `<li class="personal-rule${active ? ' is-active' : ''}"><div><strong>${esc(r.label || 'Untitled rule')}</strong><span class="small">${esc(describe(r))}</span><span class="chipst ${active ? 'lime' : skipped || errs.length ? 'amber' : ''}">${esc(st)}</span></div>
<div class="row"><button type="button" class="btn sm" data-act="edit" data-i="${i}" aria-label="Edit ${esc(r.label || 'rule')}">Edit</button><button type="button" class="btn sm" data-act="up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(r.label || 'rule')} up">Up</button><button type="button" class="btn sm" data-act="down" data-i="${i}" ${i === schedule.rules.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(r.label || 'rule')} down">Down</button><button type="button" class="btn sm danger" data-act="del" data-i="${i}" aria-label="Delete ${esc(r.label || 'rule')}">Delete</button></div></li>`;
      }).join('');
      if (search) search.setStatus(rules.length + ' of ' + schedule.rules.length + ' rules');
    }
    function fill(r) {
      editing = r;
      form.querySelector('[data-f="setting"]').innerHTML = Object.entries(C.SETTINGS).filter(([k]) => !(school() && k === 'lang')).map(([k, d]) => `<option value="${k}">${esc(d.label)}</option>`).join('');
      for (const el of form.querySelectorAll('[data-f]')) {
        const k = el.dataset.f; if (k === 'value') continue;
        if (el.type === 'checkbox') el.checked = k === 'enabled' ? r.enabled !== false : !!r[k]; else el.value = r[k] || (k === 'source' ? 'local' : '');
      }
      for (const d of form.querySelectorAll('[data-day]')) d.checked = (r.days || []).includes(Number(d.value));
      $('[data-psc-value]').innerHTML = valueOptions(r.setting, r.value);
      syncForm();
      $('[data-psc-err]').hidden = true; form.hidden = false; form.querySelector('[data-f="label"]').focus();
    }
    async function syncForm() {
      $('[data-psc-days]').disabled = form.querySelector('[data-f="every"]').checked;
      const src = form.querySelector('[data-f="source"]').value;
      $('[data-psc-src]').hidden = src === 'local';
      if (src === 'local') return;
      const ha = src === 'homeassistant';
      $('[data-psc-entity-row]').hidden = !ha;
      $('[data-psc-url-label]').textContent = ha ? 'Home Assistant address' : 'HTTPS address of the JSON document';
      form.querySelector('[data-f="sourceUrl"]').placeholder = ha ? 'http://homeassistant.local:8123' : 'https://example.com/focus.json';
      $('[data-psc-token-label]').textContent = ha ? 'Long-lived access token' : 'Bearer token (optional)';
      $('[data-psc-src-help]').textContent = !bridge() ? UNAVAILABLE : ha
        ? 'The rule applies inside its window while the entity is on (on, home, open, true, playing or active). Home Assistant on this network may use http; anywhere else it must be https. Create a token under your Home Assistant profile, Security.'
        : 'The rule applies inside its window while the document says {"active": true}. HTTPS only, at most 64 KB, read every minute while the window is open.';
      const out = $('[data-psc-test-out]');
      if (bridge() && editing) { const h = await bridge().hasToken(editing.id).catch(() => null); if (h && h.ok) { out.textContent = h.stored ? 'A token is stored for this rule.' : (h.vault ? 'No token stored.' : 'The credential store is not available, so a token cannot be kept.'); $('[data-psc-forget]').disabled = !h.stored; } }
      for (const b of [$('[data-psc-test]'), $('[data-psc-token]')]) b.disabled = !bridge();
    }
    async function saveToken() {
      const t = $('[data-psc-token]'); if (!t.value || !bridge()) return null;
      const r = await bridge().setToken({ ruleId: editing.id, token: t.value }).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
      t.value = '';
      return r;
    }
    function read() {
      const r = { id: editing.id, label: form.querySelector('[data-f="label"]').value.trim(), enabled: form.querySelector('[data-f="enabled"]').checked, every: form.querySelector('[data-f="every"]').checked, days: [...form.querySelectorAll('[data-day]:checked')].map((d) => Number(d.value)), start: form.querySelector('[data-f="start"]').value, end: form.querySelector('[data-f="end"]').value, startDate: form.querySelector('[data-f="startDate"]').value, endDate: form.querySelector('[data-f="endDate"]').value, setting: form.querySelector('[data-f="setting"]').value, source: form.querySelector('[data-f="source"]').value };
      if (r.source !== 'local') { r.sourceUrl = form.querySelector('[data-f="sourceUrl"]').value.trim(); if (r.source === 'homeassistant') r.sourceEntity = form.querySelector('[data-f="sourceEntity"]').value.trim(); }
      const v = form.querySelector('[data-f="value"]').value;
      r.value = C.SETTINGS[r.setting].values && C.SETTINGS[r.setting].values.includes(true) ? v === 'true' : v;
      if (r.every) r.days = [];
      return r;
    }
    form.addEventListener('click', async (e) => {
      if (e.target.closest('[data-psc-test]')) {
        e.preventDefault();
        const r = read(), out = $('[data-psc-test-out]');
        const errs = C.validateRule(r, seeds()).filter((x) => /source|Home Assistant|entity/i.test(x));
        if (errs.length) { out.textContent = errs[0]; return; }
        out.textContent = 'Asking the source...';
        const t = await saveToken(); if (t && !t.ok) { out.textContent = t.error; return; }
        const a = await poll(r);
        out.textContent = a.ok ? 'The source answered: ' + a.detail + (a.active ? '. The rule would apply now inside its window.' : '. The rule would be skipped.') : 'No answer: ' + a.error;
        evaluate(); return;
      }
      if (e.target.closest('[data-psc-forget]')) {
        e.preventDefault();
        if (bridge() && editing) { await bridge().forgetToken(editing.id); $('[data-psc-test-out]').textContent = 'The stored token was removed.'; $('[data-psc-forget]').disabled = true; }
        return;
      }
      const b = e.target.closest('[data-psc-anycolour]'); if (!b) return;
      e.preventDefault();
      const sel = form.querySelector('[data-f="value"]'), all = window.MVL_SCHEMES || {};
      const cur = all[sel.value] ? all[sel.value].seed : sel.value;  // a hex or the rainbow sentinel
      const v = await window.MVLColourPicker.open({ title: 'Seed colour for this rule', value: cur, presets: seeds().map((k) => ({ name: k, value: all[k] ? all[k].seed : '#0B7DA3' })), anchor: b, note: window.MVL && window.MVL.seedNote });
      if (!v) return;
      const preset = seeds().find((k) => all[k] && String(all[k].seed).toUpperCase() === v);
      $('[data-psc-value]').innerHTML = valueOptions('seed', preset || v);
      status.textContent = 'Rule colour: ' + (preset || (C.isRainbow(v) ? 'Animated rainbow' : 'Custom colour ' + v)) + '. Save the rule to keep it.';
    });
    form.addEventListener('change', (e) => { if (e.target.dataset.f === 'setting') $('[data-psc-value]').innerHTML = valueOptions(e.target.value, ''); syncForm(); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const r = read(), errs = C.validateRule(r, seeds());
      if (errs.length) { const err = $('[data-psc-err]'); err.textContent = errs.join(' '); err.hidden = false; return; }
      if ((r.source || 'local') !== 'local') { const t = await saveToken(); if (t && !t.ok) { const err = $('[data-psc-err]'); err.textContent = t.error; err.hidden = false; return; } answers.delete(r.id); setTimeout(pollOpen, 0); }
      else if (bridge()) bridge().forgetToken(r.id).catch(() => {});
      const i = schedule.rules.findIndex((x) => x.id === r.id);
      if (i >= 0) schedule.rules[i] = r; else { if (schedule.rules.length >= C.MAX_RULES) { status.textContent = 'A schedule holds at most ' + C.MAX_RULES + ' rules.'; return; } schedule.rules.push(r); }
      persist(i >= 0 ? 'edit' : 'add', (i >= 0 ? 'Rule edited: ' : 'Rule added: ') + (r.label || describe(r)));
      form.hidden = true; status.textContent = 'Saved. ' + describe(r) + '.'; renderList(); $('[data-psc-add]').focus();
    });
    $('[data-psc-cancel]').addEventListener('click', () => { form.hidden = true; $('[data-psc-add]').focus(); });
    $('[data-psc-add]').addEventListener('click', () => fill({ id: newId(), label: '', enabled: true, every: true, days: [], start: '22:00', end: '07:00', startDate: '', endDate: '', setting: 'theme', value: 'dark', source: 'local' }));
    list.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const i = Number(b.dataset.i), r = schedule.rules[i]; if (!r) return;
      if (b.dataset.act === 'edit') fill(JSON.parse(JSON.stringify(r)));
      if (b.dataset.act === 'up' && i > 0) { schedule.rules.splice(i - 1, 0, schedule.rules.splice(i, 1)[0]); persist('reorder', 'Rule moved up'); renderList(); }
      if (b.dataset.act === 'down' && i < schedule.rules.length - 1) { schedule.rules.splice(i + 1, 0, schedule.rules.splice(i, 1)[0]); persist('reorder', 'Rule moved down'); renderList(); }
      if (b.dataset.act === 'del') {
        const ok = window.MVLSuperConfirm ? await C.confirm({ action: 'Delete the rule "' + (r.label || describe(r)) + '"', affected: 'This schedule rule. Your base settings are not changed.' }) : true;
        if (ok) { schedule.rules.splice(i, 1); persist('delete', 'Rule deleted'); status.textContent = 'Rule deleted.'; renderList(); }
      }
    });
    $('[data-psc-export]').addEventListener('click', () => { C.download('mvl-schedule.json', JSON.stringify(schedule, null, 2)); status.textContent = 'Exported ' + schedule.rules.length + ' rules. No credentials are ever part of a schedule.'; });
    $('[data-psc-import]').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      try {
        const data = C.migrateSchedule(JSON.parse(await C.readTextFile(f)));
        const bad = data.rules.map((r) => C.validateRule(r, seeds())).findIndex((x) => x.length);
        if (bad >= 0) throw new Error('Rule ' + (bad + 1) + ' is invalid: ' + C.validateRule(data.rules[bad], seeds())[0]);
        if (new Set(data.rules.map((r) => r.id)).size !== data.rules.length) throw new Error('Two rules share an id.');
        schedule = data; persist('import', 'Imported ' + data.rules.length + ' rules'); status.textContent = 'Imported ' + data.rules.length + ' rules.'; renderList();
      } catch (ex) { status.textContent = 'Nothing was imported: ' + ex.message; }
    });
    listeners.add(renderList);
    renderList();
    return box;
  }

  function init() {
    if (started) return; started = true;
    const go = () => { evaluate(); pollOpen(); timer = setInterval(() => { evaluate(); pollOpen(); }, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) evaluate(); }); };
    if (document.readyState === 'complete') setTimeout(go); else window.addEventListener('load', () => setTimeout(go), { once: true });
    if (window.MVLTools) window.MVLTools.register({ id: 'personal-schedule', title: 'Scheduled settings', group: 'Personal', summary: 'Change theme, language and more on a weekly schedule.', mount(el) { const c = control(); c.classList.add('in-tool'); el.append(c); } });
  }

  // Settings history integration. Temporary values (a schedule rule or School mode) are not changes by
  // the person, so overridesActive() lets the history skip them; the personal settings that are real
  // choices join the history as fields when MVLHistory is present.
  function overridesActive() { return Object.keys(applied).length > 0 || !!(window.MVLSchool && window.MVLSchool.active()); }
  function joinHistory() {
    const H = window.MVLHistory; if (!H || typeof H.field !== 'function') return;
    const P = window.MVLPersonal;
    H.field('displayName', { label: 'App name', read: () => (P.displayName ? (store.get('mvl-display-name', '') || '') : undefined), apply: (v) => { if (!P.displayName) return; if (v) P.displayName.set(v); else P.displayName.reset(); } });
    if (P.adhd) for (const m of P.adhd.modes) H.field('adhd.' + m.id, { label: m.label, read: () => !!(store.get('mvl-adhd', {}) || {})[m.id], apply: (v) => P.adhd.set(m.id, !!v), fmt: (v) => (v ? 'On' : 'Off') });
    H.field('accent', { label: 'App accent', read: () => store.get('mvl-accent', '') || '', apply: () => { throw new Error('Set the accent again in the Colour picker tool; history keeps only which accent was chosen.'); }, fmt: (v) => (C.isRainbow(v) ? 'Animated rainbow' : v || 'Follows the seed colour') });
    H.field('rainbowLevel', { label: 'Rainbow speed level', read: () => store.get('mvl-rainbow-level', 3), apply: (v) => P.color && P.color.setRainbowLevel(v) });
    H.field('logo', { label: 'App logo', read: () => { const v = store.get('mvl-logo', null); return v && v.kind === 'custom' ? 'custom image' : (v && v.id) || 'shipped'; }, apply: () => { throw new Error('A logo image is never kept in history. Choose the logo again in the App logo tool.'); } });
    H.field('schedule', { label: 'Schedule rules', read: () => schedule.rules.length, apply: () => { throw new Error('Schedule rules are restored by importing an exported rules file.'); }, fmt: (v) => v + ' rules' });
  }
  if (document.readyState === 'complete') setTimeout(joinHistory); else window.addEventListener('load', () => setTimeout(joinHistory), { once: true });

  window.MVLPersonal = window.MVLPersonal || {};
  window.MVLPersonal.overridesActive = overridesActive;
  window.MVLPersonal.schedule = { init, control, evaluate, report: () => lastReport, rules: () => schedule.rules.slice(), onChange: (f) => listeners.add(f), _stop: () => clearInterval(timer) };
  init();
})();
