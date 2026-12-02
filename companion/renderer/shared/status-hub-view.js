/* The renderer receives only the connection state and the local operation outcome. */
(() => {
  'use strict';
  const english = {
    heading: 'Status Hub', disabled: 'Reporting is off', connecting: 'Connecting…',
    connected: 'The hub accepted a status update', unavailable: 'Hub reporting is unavailable',
    idle: 'No operation recorded', running: 'Operation running', succeeded: 'Operation finished',
    cancelled: 'Operation canceled', failed: 'Operation failed'
  };
  const cantonese = {
    heading: '狀態中心', disabled: '狀態回報已停用', connecting: '連線中…',
    connected: '狀態中心已接收更新', unavailable: '暫時無法回報狀態',
    idle: '未有操作記錄', running: '操作進行中', succeeded: '操作已完成',
    cancelled: '操作已取消', failed: '操作失敗'
  };

  const card = document.createElement('details');
  card.className = 'status-hub-card';
  const summary = document.createElement('summary');
  const content = document.createElement('p');
  content.setAttribute('role', 'status');
  card.append(summary, content);
  const stage = document.querySelector('.stage') || document.body;
  stage.prepend(card);

  function label(key) {
    const language = document.documentElement.dataset.lang;
    if (language === 'yue') return cantonese[key];
    if (language === 'bi') return english[key] + ' / ' + cantonese[key];
    return english[key];
  }

  async function refresh() {
    try {
      const status = await window.mvlStatus.snapshot();
      if (!status) return;
      const title = '📡 ' + label('heading') + ' · ' + label(status.state);
      const detail = label(status.latest);
      if (summary.textContent !== title) summary.textContent = title;
      if (content.textContent !== detail) content.textContent = detail;
    } catch {
      summary.textContent = '📡 ' + label('heading') + ' · ' + label('unavailable');
    }
  }

  refresh();
  setInterval(refresh, 3000);
})();
