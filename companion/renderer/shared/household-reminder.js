'use strict';
// The read and write occur in one IndexedDB transaction shared by this browser profile.
(function () {
  const hour = 3600000;
  const defaults = { enabled: true, hours: 3, quietStart: '', quietEnd: '', paused: false };
  function advance(state, now, suppressed) {
    const interval = Math.max(3, Number(state.hours) || 3) * hour;
    if (!state.enabled || now < state.last + interval) return false;
    state.last = now;
    return !suppressed;
  }
  function quiet(state, date) {
    if (!state.quietStart || !state.quietEnd) return false;
    const time = String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    return state.quietStart < state.quietEnd
      ? time >= state.quietStart && time < state.quietEnd
      : time >= state.quietStart || time < state.quietEnd;
  }
  if (typeof document === 'undefined') {
    module.exports = { advance, quiet };
    return;
  }
  const labels = {
    title: ['Did you clean the mess yet?', '執咗啲嘢未？'],
    reason: ["Your brother's expectations are sky high. Even an atom growing wrong will start a war!", '你兄弟要求高到上天，連一粒原子生錯咗都會開戰！'],
    done: ['Cleaned', '執好咗'], snooze: ['Remind me in 3 hours', '三個鐘後提醒'], off: ['Turn off', '關閉'],
    header: ['Household reminder', '家居提醒'], enabled: ['Enable reminder', '啟用提醒'],
    hours: ['Interval in hours', '相隔時數'], quietStart: ['Quiet hours start', '靜音開始時間'],
    quietEnd: ['Quiet hours end', '靜音結束時間'], reset: ['Reset reminder settings', '重設提醒設定'],
    paused: ['Do not disturb (including presentations and recording)', '請勿打擾（包括簡報同錄影）']
  };
  function label(key) {
    const [en, yue] = labels[key];
    const mode = document.documentElement.dataset.lang || document.documentElement.lang;
    if (mode === 'bi') return en + ' / ' + yue;
    return /^(yue|zh)/i.test(mode) ? yue : en;
  }
  const db = new Promise((resolve, reject) => {
    const request = indexedDB.open('material-vm-labs-reminders', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('preferences');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  async function change(fn) {
    const database = await db;
    return new Promise((resolve, reject) => {
      const tx = database.transaction('preferences', 'readwrite');
      const store = tx.objectStore('preferences');
      const read = store.get('household');
      let result;
      read.onsuccess = () => {
        const state = Object.assign({ last: Date.now() }, defaults, read.result);
        result = fn(state);
        store.put(state, 'household');
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
    });
  }
  function show() {
    const box = document.createElement('aside');
    box.dataset.i18nSkip = '';
    box.setAttribute('aria-label', label('header'));
    box.className = 'panel household-notice';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    box.append(message);
    (document.querySelector('main, [role="main"]') || document.body).prepend(box);
    message.textContent = label('title') + ' ' + label('reason');
    for (const key of ['done', 'snooze', 'off']) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn'; b.textContent = label(key);
      b.onclick = () => {
        if (key !== 'done') change(s => {
          if (key === 'off') s.enabled = false;
          else s.last = Date.now();
        }).catch(() => {});
        box.remove();
      };
      box.append(b);
    }
    setTimeout(() => { if (!box.contains(document.activeElement)) box.remove(); }, 20000);
    box.addEventListener('focusout', () => setTimeout(() => { if (!box.contains(document.activeElement)) box.remove(); }));
  }
  async function tick() {
    if (document.hidden) return;
    const due = await change(s => {
      if (document.fullscreenElement || document.querySelector('dialog[open], .takeover, [role="alertdialog"], [aria-busy="true"]')) return false;
      return advance(s, Date.now(), s.paused || quiet(s, new Date()) || document.documentElement.dataset.adhdLowStimulation === 'on');
    });
    if (due && !document.hidden) show();
  }
  function control() {
    const el = document.createElement('fieldset');
    el.dataset.i18nSkip = '';
    async function draw() {
      const s = await change(state => ({ ...state }));
      const legend = document.createElement('legend'); legend.textContent = label('header');
      el.replaceChildren(legend);
      for (const [key, type] of Object.entries({enabled: 'checkbox', hours: 'number', quietStart: 'time', quietEnd: 'time', paused: 'checkbox'})) {
        const row = document.createElement('label'), input = document.createElement('input');
        row.className = 'switch-row';
        row.append(label(key) + ' ', input); input.type = type;
        if (type === 'checkbox') input.checked = s[key];
        else input.value = s[key];
        if (type === 'number') { input.min = 3; input.max = 8760; input.required = true; }
        input.onchange = () => {
          if (!input.reportValidity()) return;
          const value = type === 'checkbox' ? input.checked : type === 'number' ? input.valueAsNumber : input.value;
          change(state => { state[key] = value; }).catch(() => { input.disabled = true; });
        };
        el.append(row);
      }
      const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = label('reset');
      reset.onclick = () => change(state => Object.assign(state, defaults)).then(draw);
      el.append(reset);
    }
    draw().catch(() => { el.disabled = true; }); return el;
  }
  window.MVLHouseholdReminder = { control };
  function start() {
    document.querySelector('[data-household-settings]')?.append(control());
    tick().catch(() => {});
    setInterval(() => tick().catch(() => {}), 60000);
    document.addEventListener('visibilitychange', () => tick().catch(() => {}));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
