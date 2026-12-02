'use strict';

(function () {
  const names = {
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
        for (const kind of ['profile', 'save']) {
          box.append(element('h4', label(kind)));
          for (const [caption, path] of [['current', state.current[kind]], ['defaults', state.defaults[kind]], ['next', state.next[kind]]]) {
            const line = element('p', label(caption) + ': ' + path);
            line.style.overflowWrap = 'anywhere';
            box.append(line);
          }
          for (const action of ['choose', 'reset']) {
            const b = element('button', label(action));
            b.type = 'button';
            b.className = 'btn';
            b.style.minHeight = '48px';
            b.setAttribute('aria-label', label(action) + ' · ' + label(kind));
            box.append(b);
            if (restoreFocus === kind + action) b.focus();
            b.addEventListener('click', async () => {
              try {
                const result = await window.mvlLocations[action](kind);
                if (result?.canceled) { status.textContent = label('canceled'); b.focus(); return; }
                status.textContent = label('saved');
                await render(kind + action);
              } catch (err) { status.textContent = err.message; }
            });
          }
        }
        box.append(status);
      } catch (err) { box.append(status); status.textContent = err.message; }
    }
    render();
    window.MVLI18n?.onChange(() => render());
    return box;
  }
  window.MVLDataLocations = { control };
})();
