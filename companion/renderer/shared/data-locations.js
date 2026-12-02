'use strict';

(function () {
  const names = {
    export: ['Export current appearance', '匯出目前外觀設定'],
    exported: ['Appearance saved to', '外觀設定已儲存至'],
    strategy: ['When changing location', '更改位置時'],
    copy: ['Copy the appearance record and keep its history', '複製外觀紀錄並保留歷史'],
    move: ['Move the appearance record after restart verification', '重新啟動驗證後移動外觀紀錄'],
    fresh: ['Use this location without copying records', '使用此位置，不複製紀錄'],
    cancel: ['Cancel pending transfer', '取消待辦傳送'],
    remove: ['Remove the verified previous appearance record', '刪除已驗證嘅舊外觀紀錄'],
    removed: ['Previous appearance record removed.', '已刪除舊外觀紀錄。'],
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
  function control() {
    const box = document.createElement('section');
    box.className = 'card dlg-sec data-locations';
    box.setAttribute('data-i18n-skip', '');
    if (!window.mvlLocations) return box;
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
  window.MVLDataLocations = { control, changed };
  document.addEventListener('DOMContentLoaded', () => { restore().catch(error => window.MVL?.toast(error.message)); });
})();
