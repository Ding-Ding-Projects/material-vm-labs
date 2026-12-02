'use strict';
(() => {
  const labels = {
    'Public build and release evidence': '公開建置同發佈紀錄',
    'Refresh public evidence': '重新讀取公開紀錄',
    'No verified build information is available.': '暫時冇已核實嘅建置資料。',
    'No verified release information is available.': '暫時冇已核實嘅發佈資料。',
    Build: '建置',
    Release: '發佈',
    State: '狀態',
    'Source revision': '來源版本',
    Started: '開始時間',
    'Record updated': '紀錄更新時間',
    'Last observed': '最後核實時間',
    'Public record': '公開紀錄',
    'Open build record': '開啟建置紀錄',
    'Open release record': '開啟發佈紀錄',
    'Past snapshot': '舊有快照',
    'Dated offline baseline': '已註明日期嘅離線紀錄',
    'Public collection unavailable': '暫時無法取得最新公開紀錄',
    'Same revision as this copy': '同呢份副本相同版本',
    'Different revision from this copy': '同呢份副本嘅版本唔同',
    'This copy has no recorded revision': '呢份副本冇記錄來源版本',
    Refreshing: '讀取緊',
    'Public snapshot loaded': '已讀取公開快照',
    'Refresh unavailable. Showing the last observation.': '暫時無法更新，顯示最後核實嘅紀錄。',
    'Observed within 24 hours': '過去 24 小時內核實',
    'Clock differs from the recorded time': '本機時鐘同紀錄時間唔一致',
    'minutes ago': '分鐘前',
    'hours ago': '小時前',
    'days ago': '日前',
    succeeded: '成功',
    failed: '失敗',
    cancelled: '已取消',
    skipped: '已略過',
    queued: '排隊中',
    running: '進行中',
    unknown: '未知',
    published: '已發佈',
  };
  const text = (key) => {
    const mode = window.MVLI18n?.mode() || 'en',
      translation = labels[key];
    return !translation || mode === 'en' ? key : mode === 'bi' ? key + ' · ' + translation : translation;
  };
  const elem = (tag, contents) => {
    const node = document.createElement(tag);
    if (contents != null) node.textContent = contents;
    return node;
  };
  function ageLabel(stamp) {
    const delta = Date.now() - Date.parse(stamp);
    if (delta < 0) return text('Clock differs from the recorded time');
    const unit =
      delta >= 86400000
        ? ['days ago', 86400000]
        : delta >= 3600000
          ? ['hours ago', 3600000]
          : ['minutes ago', 60000];
    return Math.floor(delta / unit[1]) + ' ' + text(unit[0]);
  }
  const views = new Set();
  let timer;
  function redrawVisible() {
    for (const item of views) {
      if (!item.root.isConnected) {
        views.delete(item);
        continue;
      }
      if (!document.hidden) item.draw();
    }
    if (!views.size) {
      clearInterval(timer);
      timer = null;
    }
  }
  window.MVLI18n?.onChange(redrawVisible);
  document.addEventListener('visibilitychange', redrawVisible);
  // Keep links, focus and selected text in place while refreshing timestamps.
  function reconcile(parent, children) {
    for (let index = 0; index < children.length; index++) {
      const next = children[index],
        current = parent.childNodes[index];
      if (!current) {
        parent.append(next);
        continue;
      }
      if (current.nodeName !== next.nodeName) {
        current.replaceWith(next);
        continue;
      }
      if (current.nodeType === Node.TEXT_NODE) {
        if (current.data !== next.data) current.data = next.data;
        continue;
      }
      for (const name of current.getAttributeNames()) if (!next.hasAttribute(name)) current.removeAttribute(name);
      for (const name of next.getAttributeNames())
        if (current.getAttribute(name) !== next.getAttribute(name))
          current.setAttribute(name, next.getAttribute(name));
      reconcile(current, [...next.childNodes]);
    }
    while (parent.childNodes.length > children.length) parent.lastChild.remove();
  }
  function mount(root, { initial, read, openLink }) {
    const model = window.MVLPublicStatusModel;
    let data = model.snapshot(initial?.sourceRevision, initial),
      failed = false,
      pending = false;
    root.classList.add('public-status');
    root.setAttribute('data-i18n-skip', '');
    const heading = elem('h2'),
      content = elem('div'),
      refresh = elem('button'),
      live = elem('p');
    refresh.type = 'button';
    refresh.className = 'btn';
    live.setAttribute('role', 'status');
    live.setAttribute('aria-atomic', 'true');
    root.replaceChildren(heading, content, refresh, live);
    function link(url, caption) {
      const a = elem('a', caption);
      a.href = url;
      if (openLink)
        a.onclick = (event) => {
          event.preventDefault();
          openLink(a.href);
        };
      return a;
    }
    function draw() {
      heading.textContent = text('Public build and release evidence');
      refresh.textContent = text('Refresh public evidence');
      const base = 'https://github.com/' + model.repository;
      for (const kind of ['build', 'release']) {
        let section = content.querySelector('[data-record="' + kind + '"]');
        if (!section) {
          section = elem('section');
          section.dataset.record = kind;
          content.append(section);
        }
        const title = elem('h3', text(kind === 'build' ? 'Build' : 'Release'));
        const row = data.records.find((r) => r.kind === kind);
        if (!row) {
          reconcile(section, [
            title,
            elem(
              'p',
              text(
                kind === 'build'
                  ? 'No verified build information is available.'
                  : 'No verified release information is available.',
              ),
            ),
          ]);
          continue;
        }
        const dl = elem('dl');
        const add = (name, value) => {
          const dd = elem('dd');
          dd.append(value);
          dl.append(elem('dt', text(name)), dd);
        };
        const stamp = (iso) => {
          const t = elem('time', iso.replace('T', ' ').replace(/(?:\.\d{3})?Z$/, ' UTC'));
          t.dateTime = iso;
          return t;
        };
        add('State', text(row.state));
        if (row.startedAt) add('Started', stamp(row.startedAt));
        add('Record updated', stamp(row.updatedAt));
        const observed = elem('span');
        observed.append(stamp(row.observedAt), ' (' + ageLabel(row.observedAt) + ')');
        add('Last observed', observed);
        add('Source revision', link(base + '/commit/' + row.source, row.source));
        const url = kind === 'build' ? base + '/actions/runs/' + row.id : base + '/releases/tag/' + row.id;
        add(
          'Public record',
          link(url, text(kind === 'build' ? 'Open build record' : 'Open release record') + ' (' + row.id + ')'),
        );
        const recency =
          failed || Date.now() - Date.parse(row.observedAt) > 86400000
            ? 'Past snapshot'
            : Date.now() < Date.parse(row.observedAt)
              ? 'Clock differs from the recorded time'
              : 'Observed within 24 hours';
        const scope = !data.sourceRevision
          ? 'This copy has no recorded revision'
          : data.sourceRevision === row.source
            ? 'Same revision as this copy'
            : 'Different revision from this copy';
        const availability = data.availability[kind];
        const origin =
          availability === 'baseline'
            ? 'Dated offline baseline'
            : availability === 'unavailable'
              ? 'Public collection unavailable'
              : '';
        reconcile(section, [
          title,
          elem('p', (origin ? text(origin) + '. ' : '') + text(recency) + '. ' + text(scope) + '.'),
          dl,
        ]);
      }
    }
    async function load(announce) {
      if (pending) return;
      pending = true;
      refresh.setAttribute('aria-disabled', 'true');
      if (announce) live.textContent = text('Refreshing');
      try {
        const incoming = await read();
        if (incoming?.version !== 1 || !Array.isArray(incoming.records)) throw new Error('Invalid snapshot');
        const next = model.snapshot(incoming.sourceRevision, incoming);
        if (next.records.length !== incoming.records.length) throw new Error('Invalid records');
        data = next;
        failed = false;
        if (announce) live.textContent = text('Public snapshot loaded');
      } catch {
        failed = true;
        live.textContent = text('Refresh unavailable. Showing the last observation.');
      } finally {
        pending = false;
        refresh.removeAttribute('aria-disabled');
        draw();
      }
    }
    refresh.onclick = () => load(true);
    draw();
    if (!initial) load(false);
    views.add({ root, draw });
    if (!timer) timer = setInterval(redrawVisible, 60000);
  }
  window.MVLPublicStatus = { mount };
})();
