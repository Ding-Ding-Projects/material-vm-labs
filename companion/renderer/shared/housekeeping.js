'use strict';
(() => {
  const api = window.mvlReminder;
  if (!api) return;
  const words = {
    title: ['Did you clean the mess yet?', '執咗啲嘢未？'],
    body: ["Your brother's expectations are sky high. Even an atom growing wrong will start a war!", '你兄弟要求高到上天，連一粒原子生錯咗都會開戰！'],
    cleaned: ['Cleaned', '執好咗'], off: ['Turn off', '關閉提醒'], dismiss: ['Dismiss', '略過'],
    enabled: ['Housekeeping reminders', '執拾提醒'], hours: ['Reminder interval (hours)', '提醒間隔（小時）'],
    quietStart: ['Quiet hours start', '靜音開始時間'], quietEnd: ['Quiet hours end', '靜音結束時間'],
    doNotDisturb: ['Do not disturb', '請勿打擾'], reset: ['Reset reminder settings', '重設提醒設定'],
    unavailable: ['Reminder settings unavailable', '暫時無法使用提醒設定']
  };
  function label(key, hours) {
    const pair = key === 'snooze' ? ['Remind me in ' + hours + ' hours', hours + ' 小時後再提我'] : words[key];
    const mode = window.MVLI18n?.mode() || 'en';
    return mode === 'bi' ? pair.join('\n') : pair[mode === 'yue' ? 1 : 0];
  }
  let row, timer, checking = false;
  const settings = new Set();
  const stateToControls = state => {
    for (const form of settings) {
      if (!form.isConnected) { settings.delete(form); continue; }
      for (const el of form.querySelectorAll('[data-field]')) {
        const value = state[el.dataset.field];
        if (el.type === 'checkbox') el.checked = value;
        else el.value = value;
      }
    }
  };
  const remove = () => { clearTimeout(timer); row?.remove(); row = null; };
  function expire() { clearTimeout(timer); timer = setTimeout(() => { if (!row?.contains(document.activeElement)) remove(); }, 30000); }
  function availability() {
    if (document.documentElement.dataset.adhdLowStimulation === 'on') return 'quiet';
    if (document.hidden || !document.hasFocus() || document.fullscreenElement) return 'busy';
    if (document.querySelector('[data-active-build="true"], [data-cancel]:not(:disabled):not([hidden])')) return 'busy';
    const interruptions = document.querySelectorAll('dialog[open], .takeover, [aria-modal="true"], [aria-busy="true"], [role="alertdialog"]');
    if ([...interruptions].some(el => el.getClientRects().length)) return 'busy';
    if ([...document.querySelectorAll('audio, video')].some(el => !el.paused && !el.ended)) return 'busy';
    return 'ready';
  }
  function buttons(actions, state, onDone) {
    for (const action of ['cleaned', 'snooze', 'off', 'dismiss']) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'btn sm';
      button.dataset.reminderAction = action;
      button.textContent = label(action, state.hours);
      button.onclick = async () => {
        try {
          if (action === 'off') stateToControls(await api.update('enabled', false));
          if (action === 'snooze') stateToControls(await api.update('snooze'));
          remove(); onDone();
        } catch { button.textContent = label('unavailable'); }
      };
      actions.append(button);
    }
  }
  function show(state) {
    const host = document.querySelector('.stage');
    if (!host || availability() !== 'ready') return;
    remove();
    row = document.createElement('section');
    row.className = 'housekeeping-row'; row.dataset.i18nSkip = ''; row.dataset.hours = state.hours;
    if (document.documentElement.dataset.schoolMode === 'on') row.dataset.vocabSkip = '';
    const message = document.createElement('div'); message.setAttribute('role', 'status'); message.setAttribute('aria-atomic', 'true');
    const icon = document.createElement('span');
    icon.className = 'housekeeping-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = '✦';
    row.append(icon, message);
    const actions = document.createElement('div'); actions.className = 'housekeeping-actions'; row.append(actions);
    buttons(actions, state, () => window.MVLNotify.dismissHousekeeping());
    row.addEventListener('focusin', () => clearTimeout(timer));
    row.addEventListener('focusout', expire);
    host.prepend(row);
    message.textContent = label('title') + '\n' + label('body');
    window.MVLNotify.push({ title: label('title'), body: label('body'), centreOnly: true, silent: true, housekeeping: true });
    expire();
  }
  async function check() {
    if (checking) return;
    checking = true;
    try {
      const condition = availability();
      const state = await api.update('claim', condition);
      stateToControls(state);
      if (!state.enabled || condition !== 'ready') remove();
      if (state.delivered) show(state);
    } catch { /* A later check can retry without showing an unclaimed message. */ }
    finally { checking = false; }
  }
  function control() {
    const form = document.createElement('fieldset'); form.dataset.i18nSkip = '';
    const legend = document.createElement('legend'); legend.textContent = label('enabled'); form.append(legend);
    for (const [key, type] of Object.entries({ enabled: 'checkbox', hours: 'select', quietStart: 'time', quietEnd: 'time', doNotDisturb: 'checkbox' })) {
      const wrap = document.createElement('label'); wrap.className = 'switch-row'; wrap.textContent = label(key);
      const input = document.createElement(type === 'select' ? 'select' : 'input'); input.dataset.field = key;
      if (type === 'select') for (const h of [3, 6, 12, 24]) input.add(new Option(String(h), String(h)));
      else input.type = type;
      wrap.append(input); form.append(wrap);
    }
    const search = window.MVL.makeSearch({
      label: label('enabled'), placeholder: label('enabled'), snippetKey: 'reminder-settings',
      onChange() {
        for (const row of form.querySelectorAll('.switch-row')) {
          const key = row.querySelector('[data-field]').dataset.field;
          row.hidden = search.active() && !search.test(words[key].concat(words.enabled).join(' '));
        }
      }
    });
    form.insertBefore(search.el, legend.nextSibling);
    const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'btn'; reset.textContent = label('reset'); form.append(reset);
    const status = document.createElement('span'); status.setAttribute('role', 'status'); form.append(status);
    const refresh = async (action, value) => {
      try { const state = await api.update(action, value); stateToControls(state); if (!state.enabled) remove(); status.textContent = ''; }
      catch { status.textContent = label('unavailable'); }
    };
    form.addEventListener('change', e => {
      const el = e.target;
      if (el.dataset.field) refresh(el.dataset.field, el.type === 'checkbox' ? el.checked : el.dataset.field === 'hours' ? Number(el.value) : el.value);
    });
    reset.onclick = () => refresh('reset');
    settings.add(form); refresh('read');
    return form;
  }
  window.MVLReminder = { control, async centreActions(slot, done) {
    try { const state = await api.update('read'); if (state.enabled && slot.isConnected) buttons(slot, state, done); }
    catch { slot.textContent = label('unavailable'); }
  } };
  document.addEventListener('DOMContentLoaded', () => {
    window.MVLPalette?.register({ id: 'housekeeping-reminders', title: label('enabled'), group: 'Settings', keywords: words.enabled.concat(words.title), run() {
      const btn = document.querySelector('#tab-settings, #settingsBtn');
      if (btn) btn.click(); else window.MVL.settingsDialog();
      const el = [...document.querySelectorAll('[data-field="enabled"]')].find(i => i.getClientRects().length);
      el?.focus();
    } });
    window.MVLI18n?.onChange(() => {
      if (row) {
        row.querySelector('[role="status"]').textContent = label('title') + '\n' + label('body');
        for (const button of row.querySelectorAll('[data-reminder-action]')) {
          button.textContent = label(button.dataset.reminderAction, row.dataset.hours);
        }
      }
      for (const form of [...settings]) {
        if (form.isConnected) form.replaceWith(control());
        settings.delete(form);
      }
    });
    check(); setInterval(check, 30000);
    window.addEventListener('focus', check); document.addEventListener('visibilitychange', check);
  });
})();
