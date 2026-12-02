'use strict';
(() => {
  const bridge = window.mvlStatusReport;
  if (!bridge) return;
  const words = {
    'Private reporting': '私人報告',
    'Allow reporting in this window': '允許喺呢個視窗提交報告',
    Destination: '目的地',
    'Operation ID': '操作識別碼',
    'Choose a destination': '揀目的地',
    'Expected host fingerprint': '預期主機指紋',
    Connect: '連線',
    Disconnect: '中斷連線',
    'Review report': '預覽報告',
    'Send report': '提交報告',
    'Check receipt': '查閱收據',
    Build: '建置',
    Release: '發佈',
    'Report source': '報告來源',
    'Reporting settings': '報告設定',
    'Private reporting is disconnected.': '私人報告未連線。',
    'Connect explicitly to the selected destination.': '請自行連線到揀選嘅目的地。',
    'No managed reporting destination is installed.': '未安裝受管理嘅報告目的地。',
    'Connected to the verified reporting destination.': '已連線到經核實嘅報告目的地。',
    'The official reporting client is unavailable on the server.': '伺服器未有可用嘅官方報告客戶端。',
    'Could not verify the connection. Check host identity and authentication.':
      '無法核實連線。請檢查主機身分同認證。',
    'No public record is available to report.': '冇可提交嘅公開紀錄。',
    'Review these public fields before sending.': '提交前請覆核以下公開欄位。',
    'Readback unavailable. No new submission confirmed.': '無法讀回紀錄，未能確認新報告。',
    'Review the report again before sending.': '請再次預覽報告先提交。',
    'Operation outcome unknown. Check its receipt before retrying.': '未知操作結果。重試前請先查閱收據。',
    'Report sent. An authoritative receipt is unavailable.': '報告已送出，暫時冇可核實嘅收據。',
    'This operation has no recorded submission.': '暫時冇呢次操作嘅提交紀錄。',
    'Report acknowledged': '報告已獲確認',
    'Sending report': '提交緊報告',
    'Checking receipt': '查閱緊收據',
    Connecting: '連線中',
    'Another operation is in progress.': '另一項操作進行中。',
    succeeded: '成功',
    failed: '失敗',
    cancelled: '已取消',
    skipped: '已略過',
    queued: '排隊中',
    running: '進行中',
    unknown: '未知',
    published: '已發佈',
    Record: '紀錄',
    State: '狀態',
    Revision: '版本',
    Updated: '更新時間',
    'Public record': '公開紀錄',
  };
  const states = {
    disconnected: 'Private reporting is disconnected.',
    ready: 'Connected to the verified reporting destination.',
    'configuration-unavailable': 'No managed reporting destination is installed.',
    'client-unavailable': 'The official reporting client is unavailable on the server.',
    'connection-failed': 'Could not verify the connection. Check host identity and authentication.',
    'no-record': 'No public record is available to report.',
    review: 'Review these public fields before sending.',
    'readback-unavailable': 'Readback unavailable. No new submission confirmed.',
    'review-required': 'Review the report again before sending.',
    unknown: 'Operation outcome unknown. Check its receipt before retrying.',
    'sent-unverified': 'Report sent. An authoritative receipt is unavailable.',
    'not-sent': 'This operation has no recorded submission.',
    acknowledged: 'Report acknowledged',
    busy: 'Another operation is in progress.',
  };
  const t = (key) => {
    const mode = window.MVLI18n?.mode() || 'en';
    return !words[key] || mode === 'en' ? key : mode === 'yue' ? words[key] : key + ' · ' + words[key];
  };
  const el = (tag, value) => {
    const n = document.createElement(tag);
    if (value) n.textContent = value;
    return n;
  };
  const active = new Set();
  function controls(compact = false) {
    const box = el('section');
    box.className = 'public-status private-reporting';
    box.dataset.i18nSkip = '';
    const h = el('h3'),
      optLabel = el('label'),
      opt = el('input'),
      optText = el('span');
    opt.type = 'checkbox';
    optLabel.append(opt, optText);
    const targetLabel = el('label'),
      targetText = el('span'),
      select = el('select');
    targetLabel.append(targetText, select);
    const fingerprint = el('p'),
      connect = el('button'),
      disconnect = el('button'),
      live = el('p');
    live.setAttribute('role', 'status');
    live.setAttribute('aria-atomic', 'true');
    let profileInfo = { profiles: [], opted: false, connected: null },
      last = 'disconnected',
      detail = '',
      ticket = '',
      reviewed = null,
      busy = false;
    const kind = el('select'),
      kindLabel = el('label'),
      kindText = el('span');
    kindLabel.append(kindText, kind);
    const prepare = el('button'),
      send = el('button'),
      check = el('button'),
      preview = el('dl');
    for (const b of [connect, disconnect, prepare, send, check]) {
      b.type = 'button';
      b.className = 'btn';
    }
    box.append(h, optLabel, targetLabel, fingerprint, connect, disconnect);
    if (!compact) box.append(kindLabel, prepare, preview, send, check);
    box.append(live);
    function draw() {
      h.textContent = t('Private reporting');
      optText.textContent = t('Allow reporting in this window');
      targetText.textContent = t('Destination');
      connect.textContent = t('Connect');
      disconnect.textContent = t('Disconnect');
      kindText.textContent = t('Report source');
      prepare.textContent = t('Review report');
      send.textContent = t('Send report');
      check.textContent = t('Check receipt');
      const value = kind.value || 'build';
      kind.replaceChildren(new Option(t('Build'), 'build'), new Option(t('Release'), 'release'));
      kind.value = value;
      opt.checked = profileInfo.opted;
      opt.disabled = busy;
      const selected = select.value || profileInfo.connected || '';
      select.replaceChildren(
        new Option(t('Choose a destination'), ''),
        ...profileInfo.profiles.map((p) => new Option(p.id, p.id)),
      );
      select.value = selected;
      const p = profileInfo.profiles.find((item) => item.id === select.value);
      select.disabled = busy || !profileInfo.opted || !!profileInfo.connected;
      fingerprint.textContent = p ? t('Expected host fingerprint') + ' ' + p.fingerprint : '';
      connect.disabled = busy || !profileInfo.opted || !p || !!profileInfo.connected;
      disconnect.disabled = busy || !profileInfo.connected;
      kind.disabled = prepare.disabled = busy || !profileInfo.connected;
      send.disabled = busy || !ticket || last !== 'review';
      check.disabled = busy || !ticket;
      const caption = states[last] || last;
      let message = t(caption) + (detail ? ' · ' + detail : '');
      if (!profileInfo.profiles.length && last === 'disconnected')
        message += ' ' + t(states['configuration-unavailable']);
      if (live.textContent !== message) live.textContent = message;
      preview.replaceChildren();
      if (reviewed) {
        for (const [key, v] of [
          ['Destination', reviewed.destination],
          ['Operation ID', reviewed.operation],
          ['Record', reviewed.row.id],
          ['State', t(reviewed.row.state)],
          ['Revision', reviewed.row.source],
          ['Updated', reviewed.row.updatedAt],
          ['Public record', reviewed.link],
        ]) {
          preview.append(el('dt', t(key)), el('dd', v));
        }
      }
    }
    async function sync() {
      const next = await bridge.list();
      if (profileInfo.connected && profileInfo.connected !== next.connected) {
        reviewed = null;
        ticket = '';
        last = next.connected ? 'ready' : 'disconnected';
        detail = '';
      }
      profileInfo = next;
      draw();
    }
    async function action(fn, activity) {
      if (busy) return;
      busy = true;
      detail = '';
      if (activity) {
        last = activity;
        detail = new Date().toISOString();
      }
      draw();
      try {
        const result = await fn();
        last = result.state;
        detail = '';
        if (result.state === 'review') {
          reviewed = result;
          ticket = result.ticket;
        }
        if (result.state === 'acknowledged') detail = result.receipt + ' · ' + result.at;
        if (['disconnected', 'ready'].includes(last)) {
          reviewed = null;
          ticket = '';
        }
      } catch {
        last = 'connection-failed';
      } finally {
        busy = false;
        for (const c of [...active]) {
          if (!c.box.isConnected) {
            active.delete(c);
            continue;
          }
          await c.sync();
        }
      }
    }
    opt.onchange = () => {
      const enabled = opt.checked;
      return action(() => bridge.optIn(enabled));
    };
    select.onchange = draw;
    connect.onclick = () => action(() => bridge.connect(select.value), 'Connecting');
    disconnect.onclick = () => action(() => bridge.disconnect());
    prepare.onclick = () => action(() => bridge.prepare(kind.value));
    send.onclick = () => action(() => bridge.send(ticket), 'Sending report');
    check.onclick = () => action(() => bridge.check(ticket), 'Checking receipt');
    kind.onchange = () => {
      ticket = '';
      reviewed = null;
      last = profileInfo.connected ? 'ready' : 'disconnected';
      draw();
    };
    const surface = { box, sync };
    active.add(surface);
    sync().catch(() => {
      last = 'connection-failed';
      draw();
    });
    return box;
  }
  window.MVLI18n?.onChange(() => {
    for (const c of [...active]) {
      if (c.box.isConnected) c.sync();
      else active.delete(c);
    }
  });
  window.MVLReporting = { controls };
})();
