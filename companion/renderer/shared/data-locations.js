'use strict';

(function () {
  const names = {
    history: ['Local history','本機歷史'],
    filter: ['Filter revisions by date or identifier','按日期或識別碼篩選紀錄'],
    restore: ['Restore selected revision','還原所選紀錄'],
    restored: ['The selected revision was restored. Earlier history is retained.','已還原所選紀錄，舊有歷史繼續保留。'],
    currentRevision: ['Current','目前'],
    revisions: ['Revisions','歷史版本'],
    emptyHistory: ['No matching revisions.','冇相符嘅歷史版本。'],
    export: ['Export current appearance', '匯出目前外觀設定'],
    exported: ['Appearance saved to', '外觀設定已儲存至'],
    strategy: ['When changing location', '更改位置時'],
    copy: ['Copy supported records and keep their history', '複製支援嘅紀錄並保留歷史'],
    move: ['Move supported records after restart verification', '重新啟動驗證後移動支援嘅紀錄'],
    fresh: ['Use this location without copying records', '使用此位置，不複製紀錄'],
    cancel: ['Cancel pending transfer', '取消待辦傳送'],
    remove: ['Remove the verified previous record', '刪除已驗證嘅舊外觀紀錄'],
    removed: ['Previous record removed.', '已刪除舊外觀紀錄。'],
    restart: ['Reopen after normal quit', '正常結束後重新開啟'],
    restartSet: ['The companion will reopen after you finish your work and quit normally.', '完成工作並正常結束後，工具會重新開啟。'],
    title: ['Data locations', '資料位置'],
    profile: ['Profile folder', '個人設定資料夾'],
    save: ['Save folder', '儲存資料夾'],
    current: ['Current', '使用中'],
    defaults: ['Default', '預設'],
    next: ['After restart', '重新啟動後'],
    choose: ['Choose folder', '選擇資料夾'],
    reset: ['Reset to default', '還原預設'],
    note: ['The new folder opens next time. Existing files stay in place.', '新位置會喺下次啟動時使用。現有檔案會保留喺原位。'],
    canceled: ['Selection cancelled.', '已取消選擇。'],
    saved: ['Selection saved for the next launch.', '已儲存設定，下次啟動時生效。']
  };
  function label(key) {
    const mode = window.MVLI18n?.mode() || 'en';
    const [en, yue] = names[key];
    return mode === 'en' ? en : mode === 'bi' ? en + ' · ' + yue : yue;
  }
  function element(tag, content) {
    const el = document.createElement(tag);
    el.textContent = content;
    return el;
  }
  function historyView(kind, status) {
    const panel = document.createElement('details');
    const toggle = element('summary',label('history') + ' · ' + label(kind));
    panel.append(toggle);
    panel.addEventListener('toggle',async () => {
      if (!panel.open) return;
      panel.replaceChildren(toggle);
      try {
        const rows = await window.mvlLocations.history(kind);
        const select = document.createElement('select');
        select.setAttribute('aria-label',label('revisions'));
        const restore = element('button', label('restore'));
        restore.className = 'btn'; restore.type='button';
        const search = window.MVL.makeSearch({label:label('filter'),placeholder:label('filter'),onChange:filter});
        function filter() {
          const visible = rows.filter(row => !search.active() || search.test(row.date+' '+row.id));
          select.replaceChildren(...visible.map(row => {
            const option = element('option',row.date+' · '+row.id.slice(0,12)+(row===rows[0]?' · '+label('currentRevision'):''));
            option.value=row.id; return option;
          }));
          restore.disabled = !select.value || select.value === rows[0]?.id;
          search.setStatus(visible.length ? '' : label('emptyHistory'));
        }
        select.addEventListener('change',()=>{ restore.disabled=!select.value || select.value===rows[0]?.id; });
        restore.addEventListener('click',async () => {
          restore.disabled=true;
          try {
            const data = await window.mvlLocations.restore(kind,select.value);
            if (kind==='profile') {
              Object.assign(portable,data.preferences);
              window.MVL.applyTheme(data.theme,data.reduceMotion);
              if (data.preferences.seed) window.MVL.setSeed(data.preferences.seed);
              if (data.preferences.language) window.MVLI18n?.setMode(data.preferences.language);
              window.MVLNotify?.restorePreferences(data.preferences);
            }
            status.textContent=label('restored');
            panel.open=false; toggle.focus();
          } catch (error) { status.textContent=error.message; restore.disabled=false; }
        });
        panel.append(search.el,select,restore); filter();
      } catch (error) { status.textContent=error.message; }
    });
    return panel;
  }
  function control() {
    const box = document.createElement('section');
    box.className = 'card dlg-sec data-locations';
    box.setAttribute('data-i18n-skip', '');
    // Without the locations bridge there is nothing to show, so the card is not rendered (no empty glass card).
    if (!window.mvlLocations) { box.hidden = true; return box; }
    const status = element('p', '');
    status.setAttribute('role', 'status');
    async function render(restoreFocus) {
      try {
        const state = await window.mvlLocations.read();
        box.replaceChildren(element('h3', label('title')), element('p', label('note')));
        const strategyLabel = element('label', label('strategy') + ' ');
        const strategy = document.createElement('select');
        for (const mode of ['copy', 'move', 'fresh']) {
          const option = element('option', label(mode)); option.value = mode; strategy.append(option);
        }
        strategyLabel.append(strategy);
        box.append(strategyLabel);
        for (const kind of ['profile', 'save']) {
          box.append(element('h4', label(kind)));
          for (const [caption, path] of [['current', state.current[kind]], ['defaults', state.defaults[kind]], ['next', state.next[kind]]]) {
            if (caption === 'next' && path === state.current[kind]) continue;
            const line = element('p', label(caption) + ': ' + (caption === 'defaults' ? state.symbolic[kind] + ' · ' : '') + path);
            line.className = 'location-path';
            box.append(line);
          }
          box.append(historyView(kind,status));
          const actions = document.createElement('div'); actions.className = 'location-actions'; box.append(actions);
          for (const action of ['choose', 'reset']) {
            const b = element('button', label(action));
            b.type = 'button';
            b.className = 'btn';
            b.style.minHeight = '48px';
            b.setAttribute('aria-label', label(action) + ' · ' + label(kind));
            actions.append(b);
            if (restoreFocus === kind + action) b.focus();
            b.addEventListener('click', async () => {
              try {
                if (kind === 'profile') {
                  const settings = window.MVLNotify?.preferences?.() || {};
                  if (document.documentElement.dataset.seed) settings.seed = document.documentElement.dataset.seed;
                  if (window.MVLI18n) settings.language = window.MVLI18n.mode();
                  await window.mvlLocations.savePreferences(settings);
                }
                const result = await window.mvlLocations[action](kind, strategy.value, window.MVLI18n?.mode() || 'en');
                if (result?.canceled) { status.textContent = label('canceled'); b.focus(); return; }
                status.textContent = label('saved');
                await render(kind + action);
              } catch (err) { status.textContent = err.message; }
            });
          }
        }
        for (const [action, available] of [['cancel', state.pending], ['remove', state.canRemovePrevious]]) {
          if (!available) continue;
          const button = element('button', label(action));
          button.type = 'button'; button.className = 'btn';
          button.addEventListener('click', async () => {
            try {
              if (action === 'cancel') await window.mvlLocations.cancel();
              else await window.mvlLocations.removePrevious();
              status.textContent = label(action === 'cancel' ? 'canceled' : 'removed');
              await render();
            } catch (error) { status.textContent = error.message; }
          });
          box.append(button);
        }
        if (state.next.profile !== state.current.profile || state.next.save !== state.current.save) {
          const restart = element('button', label('restart'));
          restart.className = 'btn'; restart.type = 'button';
          restart.addEventListener('click', async () => {
            try { if (await window.mvlLocations.restartOnClose()) status.textContent = label('restartSet'); }
            catch (error) { status.textContent = error.message; }
          });
          box.append(restart);
        }
        if (state.notice) status.textContent = state.notice;
        const download = element('button', label('export'));
        download.className = 'btn';
        download.type = 'button';
        download.addEventListener('click', async () => {
          try {
            const file = await window.mvlLocations.exportAppearance(snapshot());
            status.textContent = label('exported') + ' ' + file;
          } catch (error) { status.textContent = error.message; }
        });
        if (state.historyError) status.textContent = state.historyError;
        box.append(download, status);
      } catch (err) { box.append(status); status.textContent = err.message; }
    }
    render();
    window.MVLI18n?.onChange(() => render());
    return box;
  }
  function snapshot() {
    return { version: 1, theme: document.documentElement.dataset.themePref || 'system',
      reduceMotion: document.documentElement.dataset.reduceMotion === 'true' };
  }
  async function restore() {
    if (!window.mvlLocations || !window.MVL) return;
    const data = await window.mvlLocations.readAppearance();
    if (data) window.MVL.applyTheme(data.theme, data.reduceMotion);
  }
  function changed() {
    if (window.mvlLocations) window.mvlLocations.saveAppearance(snapshot()).catch(error => window.MVL.toast(error.message));
  }
  const portable = window.mvlLocations?.initialPreferences?.() || {};
  const remember = update => {
    Object.assign(portable, update);
    window.mvlLocations?.savePreferences?.(update).catch(error => window.MVL?.toast(error.message));
  };
  // A native record seeds only the two exact preference keys on a new browser profile.
  try {
    if (portable.seed && localStorage.getItem('mvl-seed') === null) localStorage.setItem('mvl-seed', portable.seed);
    if (portable.language && localStorage.getItem('mvl-lang') === null) localStorage.setItem('mvl-lang', portable.language);
    if (localStorage.getItem('mvl-notify-prefs') === null && ('sounds' in portable || 'takeovers' in portable)) {
      localStorage.setItem('mvl-notify-prefs', JSON.stringify({sounds:portable.sounds ?? true,takeovers:portable.takeovers ?? true}));
    }
  } catch { /* an unavailable browser store retains the normal in-memory defaults */ }
  async function workspace(role, identity, fixedIds) {
    if (!window.mvlLocations || !window.crypto?.subtle) return null;
    // Bind to the current workspace without retaining its path, custom panels or names.
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity));
    const scope = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
    const saved = portable.workspace;
    const initial = saved?.scope === scope && saved.role === role ? saved : null;
    return { initial, watch(api) {
      let queued = false;
      function record() {
        if (queued) return;
        queued = true;
        queueMicrotask(() => {
          queued = false;
          const open = api.panels.map(panel => panel.id).filter(id => fixedIds.includes(id));
          const active = open.includes(api.activePanel?.id) ? api.activePanel.id : '';
          const next = { role, scope, open, active };
          if (JSON.stringify(next) !== JSON.stringify(portable.workspace)) remember({workspace:next});
        });
      }
      api.onDidActivePanelChange(record); api.onDidAddPanel(record); api.onDidRemovePanel(record); record();
    } };
  }
  window.MVLDataLocations = { control, changed, portable, remember, workspace };
  document.addEventListener('DOMContentLoaded', () => { restore().catch(error => window.MVL?.toast(error.message)); });
})();
