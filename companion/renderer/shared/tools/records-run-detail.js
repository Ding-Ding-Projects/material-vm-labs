'use strict';
// "Update coming soon" build detail for the Updates tool: the whole-run bar, job counts, job and step
// rows, the Problems list and the live console. It only shows what the main process read from the
// public GitHub Actions record (companion/src/shared/update-run-detail.js) and sends back the
// person's choices (watch, select a job, refresh, open a link by its key). Nothing here touches the
// network, and no log text is ever turned into HTML: lines are built with textContent.
(function () {
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const clock = (iso) => { const d = new Date(iso); return !iso || Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const clockMs = (t) => (Number.isFinite(t) ? clock(new Date(t).toISOString()) : '');
  function duration(msv) {
    if (!Number.isFinite(msv) || msv < 0) return '';
    const s = Math.round(msv / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h} h ${pad(m)} min` : m ? `${m} min ${pad(r)} s` : `${r} s`;
  }
  const reduced = () => document.documentElement.dataset.reduceMotion === 'true' || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const MAX_LINES = 3000;

  const P = {
    done: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 12l3 3 5-6', running: 'M12 3a9 9 0 1 0 9 9', waiting: 'M7 3h10M7 21h10M8 3v3l4 6-4 6v3M16 3v3l-4 6 4 6v3',
    failed: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v6M12 16.5v.5', skipped: 'M6 6l8 6-8 6zM18 6v12', head: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10',
    clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', warning: 'M12 3l10 18H2zM12 10v5M12 18v.5', notice: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5',
    terminal: 'M3 5h18v14H3zM7 9l3 3-3 3M12 15h5', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', jump: 'M5 4h14M12 20V8M7 13l5-5 5 5', refresh: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5', chev: 'M6 9l6 6 6-6',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', log: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5'
  };
  const icon = (d, cls) => `<svg class="rd-ic${cls ? ' ' + cls : ''}" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
  const WORD = { waiting: 'Waiting', running: 'Running', done: 'Done', failed: 'Failed', skipped: 'Skipped' };
  const LEVEL = { failure: ['Error', P.failed], warning: ['Warning', P.warning], notice: ['Notice', P.notice] };
  const PHASE = {
    building: 'Being built now.', publishing: 'Built. Waiting for the release to be published.',
    failed: 'This build failed, so it will not be offered. The version you have keeps working.',
    replaced: 'A newer build replaced this one.', unknown: 'Its state is unknown.'
  };
  const HEADLINE = { building: 'Being built now', publishing: 'Waiting to be published', failed: 'Failed', replaced: 'Replaced', unknown: 'State unknown' };

  function create(opts) {
    const api = opts.api;
    const announce = opts.announce || (() => {});
    const el = document.createElement('section');
    el.className = 'ru-coming rd';
    el.setAttribute('aria-labelledby', 'rdTitle');
    el.innerHTML = `<div data-rd-main></div>
      <div class="rd-grid" data-rd-grid hidden>
        <div class="rd-col" data-rd-jobs></div>
        <div class="rd-col">
          <section class="rd-card rd-problems" aria-labelledby="rdProbT" data-rd-problems></section>
          <section class="rd-console" aria-labelledby="rdConT" data-rd-console>
            <div class="rd-con-bar">
              ${icon(P.terminal, 'rd-con-ic')}
              <h4 id="rdConT" class="rd-con-title"><span>Live console</span><span class="rd-con-where" data-i18n-skip data-rd-where></span></h4>
              <span class="rd-live" data-rd-live data-status="none"><span class="rd-live-dot" aria-hidden="true"></span><span data-rd-live-word></span></span>
              <div class="rd-con-tools">
                <button type="button" class="iconbtn rd-tool" data-rd="search" aria-expanded="false" aria-controls="rdConSearch" aria-label="Search the log" title="Search the log">${icon(P.search)}</button>
                <button type="button" class="iconbtn rd-tool" data-rd="jump" aria-label="Jump to the first problem" title="Jump to the first problem">${icon(P.jump)}</button>
                <button type="button" class="iconbtn rd-tool" data-rd="copy" aria-label="Copy the log" title="Copy the log">${icon(P.copy)}</button>
                <button type="button" class="rd-follow" data-rd="follow" aria-pressed="true">Following</button>
              </div>
            </div>
            <div class="rd-con-search" id="rdConSearch" hidden>
              <div data-rd-search-slot></div>
              <div class="rd-con-nav"><span class="rd-con-count" role="status" data-rd-count></span>
                <button type="button" class="iconbtn rd-tool" data-rd="prev" aria-label="Previous match" title="Previous match">${icon(P.up)}</button>
                <button type="button" class="iconbtn rd-tool" data-rd="next" aria-label="Next match" title="Next match">${icon(P.down)}</button></div>
            </div>
            <div class="rd-con-banners" data-rd-banners></div>
            <div class="rd-con-body" role="log" aria-live="off" aria-label="Log lines" tabindex="0" data-i18n-skip data-rd-body></div>
          </section>
        </div>
      </div>
      <p class="ru-muted rd-source" data-rd-source></p>`;
    const main = el.querySelector('[data-rd-main]');
    const grid = el.querySelector('[data-rd-grid]');
    const jobsEl = el.querySelector('[data-rd-jobs]');
    const probEl = el.querySelector('[data-rd-problems]');
    const conEl = el.querySelector('[data-rd-console]');
    const body = el.querySelector('[data-rd-body]');
    const banners = el.querySelector('[data-rd-banners]');
    const source = el.querySelector('[data-rd-source]');
    const followBtn = el.querySelector('[data-rd="follow"]');
    const searchBox = el.querySelector('#rdConSearch');
    const countEl = el.querySelector('[data-rd-count]');

    const st = { coming: null, info: {}, detail: null, expanded: new Set(), touched: new Set(), openProblems: new Set(), follow: true, unseen: 0, rendered: { key: '', lines: [] }, parsed: [], hits: [], hit: -1, lastAnnounce: '' };
    let programmatic = false;

    // ---------- search with the shared regex builder ----------
    let search = null;
    if (window.MVL && typeof window.MVL.makeSearch === 'function') {
      search = window.MVL.makeSearch({ placeholder: 'Search the log', label: 'Search the log', snippetKey: 'update-console', onChange: () => markHits() });
      el.querySelector('[data-rd-search-slot]').append(search.el);
      search.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } });
    } else el.querySelector('[data-rd-search-slot]').innerHTML = '<p class="ru-muted">Search is not available in this window.</p>';

    function markHits() {
      const rows = body.children;
      st.hits = [];
      const on = search && search.active() && !search.invalid();
      for (let i = 0; i < rows.length; i++) {
        const hit = on && search.test(rows[i].dataset.plain || '');
        rows[i].classList.toggle('rd-hit', !!hit);
        if (hit) st.hits.push(i);
      }
      if (st.hit >= st.hits.length) st.hit = st.hits.length - 1;
      countEl.textContent = !on ? '' : st.hits.length === 1 ? '1 matching line' : `${st.hits.length} matching lines`;
    }
    function step(dir) {
      if (!st.hits.length) return;
      st.hit = (st.hit + dir + st.hits.length) % st.hits.length;
      const row = body.children[st.hits[st.hit]];
      for (const r of body.querySelectorAll('.rd-current')) r.classList.remove('rd-current');
      row.classList.add('rd-current');
      reveal(row);
      countEl.textContent = `Match ${st.hit + 1} of ${st.hits.length}`;
    }
    function setFollow(on) {
      st.follow = on;
      if (on) st.unseen = 0;
      followBtn.setAttribute('aria-pressed', String(on));
      followBtn.textContent = on ? 'Following' : st.unseen ? `Paused · ${st.unseen} new lines` : 'Paused';
      if (on) toBottom();
    }
    function toBottom() { programmatic = true; body.scrollTop = body.scrollHeight; requestAnimationFrame(() => { programmatic = false; }); }
    function reveal(row) {
      setFollow(false);
      programmatic = true;
      body.scrollTop = Math.max(0, row.offsetTop - body.clientHeight / 3);
      requestAnimationFrame(() => { programmatic = false; });
      row.setAttribute('tabindex', '-1');
      row.focus({ preventScroll: true });
    }
    // Scrolling up pauses following; scrolling back to the bottom resumes it. The console never
    // pulls the view away from someone who is reading.
    body.addEventListener('scroll', () => {
      if (programmatic) return;
      const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 24;
      if (!atBottom && st.follow) setFollow(false);
      else if (atBottom && !st.follow) setFollow(true);
    });
    body.addEventListener('keydown', (e) => {
      if (e.key === 'End') { e.preventDefault(); setFollow(true); }
      if (e.key === 'Home') { e.preventDefault(); setFollow(false); body.scrollTop = 0; }
    });

    // ---------- console lines ----------
    const RL = () => window.MVLRunLog;
    function lineEl(l, animate) {
      const row = document.createElement('div');
      row.className = 'rd-line';
      row.dataset.kind = l.kind;
      row.dataset.plain = l.plain;
      if (animate) row.classList.add('rd-new');
      const ts = document.createElement('span');
      ts.className = 'rd-ts';
      ts.textContent = l.ts === null ? '' : clockMs(l.ts);
      row.append(ts);
      const text = document.createElement('span');
      text.className = 'rd-text';
      if (l.kind === 'error' || l.kind === 'warning' || l.kind === 'notice') {
        const b = document.createElement('span');
        b.className = 'rd-mark';
        b.textContent = l.kind === 'error' ? 'Error' : l.kind === 'warning' ? 'Warning' : 'Notice';
        text.append(b);
      }
      if (l.kind === 'group') { const g = document.createElement('span'); g.className = 'rd-group-mark'; g.setAttribute('aria-hidden', 'true'); g.textContent = '▸ '; text.append(g); }
      for (const seg of l.segments) text.append(segEl(seg));
      row.append(text);
      return row;
    }
    function segEl(seg) {
      const s = document.createElement('span');
      s.textContent = seg.text;
      const cls = [];
      let fg = seg.fg, bg = seg.bg;
      if (seg.inverse) { const t = fg; fg = bg === null ? 'inv' : bg; bg = t === null ? 'inv' : t; }
      if (typeof fg === 'number') cls.push(`ansi-fg-${fg}`); else if (fg === 'inv') cls.push('ansi-fg-inv'); else if (typeof fg === 'string') s.style.color = fg;
      if (typeof bg === 'number') cls.push(`ansi-bg-${bg}`); else if (bg === 'inv') cls.push('ansi-bg-inv'); else if (typeof bg === 'string') s.style.backgroundColor = bg;
      if (seg.bold) cls.push('ansi-b');
      if (seg.dim) cls.push('ansi-dim');
      if (seg.italic) cls.push('ansi-i');
      if (seg.underline) cls.push('ansi-u');
      if (cls.length) s.className = cls.join(' ');
      return s;
    }
    function paintLines(c) {
      const text = c && c.text ? c.text : '';
      const key = c ? `${c.jobId}` : '';
      if (!RL()) { body.textContent = ''; return; }
      const parsed = RL().parseLog(text, MAX_LINES).lines.filter((l) => l.kind !== 'endgroup');
      const prev = st.rendered;
      const sameJob = prev.key === key;
      const n = prev.lines.length;
      const appendable = sameJob && n && parsed.length >= n && parsed[n - 1].plain === prev.lines[n - 1].plain && parsed[0].plain === prev.lines[0].plain;
      const animate = !reduced();
      if (appendable && parsed.length === n) { st.parsed = parsed; return; }
      if (appendable) {
        const frag = document.createDocumentFragment();
        for (const l of parsed.slice(n)) frag.append(lineEl(l, animate));
        body.append(frag);
        if (!st.follow) { st.unseen += parsed.length - n; setFollow(false); }
      } else {
        body.textContent = '';
        const frag = document.createDocumentFragment();
        for (const l of parsed) frag.append(lineEl(l, false));
        body.append(frag);
        if (!sameJob) { st.follow = true; st.unseen = 0; followBtn.setAttribute('aria-pressed', 'true'); followBtn.textContent = 'Following'; }
      }
      st.parsed = parsed;
      st.rendered = { key, lines: parsed };
      markHits();
      if (st.follow) toBottom();
    }

    // ---------- console header and banners ----------
    const LIVE = { live: 'Live', delayed: 'Delayed', 'not-published': 'Waiting for GitHub', complete: 'Finished', unavailable: 'Unavailable', loading: 'Loading', waiting: 'Not started', skipped: 'Skipped', none: 'No job selected' };
    function paintConsoleChrome(c, jobs) {
      const where = el.querySelector('[data-rd-where]');
      where.textContent = c && c.jobName ? ` · ${c.jobName}${c.stepName && c.jobState === 'running' ? ` › ${c.stepName}` : ''}` : '';
      const live = el.querySelector('[data-rd-live]');
      const status = c ? c.status : 'none';
      live.dataset.status = status;
      el.querySelector('[data-rd-live-word]').textContent = LIVE[status] || status;
      const b = [];
      const openJob = (word) => (c && c.link ? `<button type="button" class="btn sm" data-rd-open="${esc(c.link)}">${icon(P.open)}${word}</button>` : '');
      const lastDone = jobs.filter((j) => (j.state === 'done' || j.state === 'failed') && (!c || j.id !== c.jobId)).sort((a, b) => Date.parse(b.completedAt || 0) - Date.parse(a.completedAt || 0))[0];
      const showDone = lastDone ? `<button type="button" class="btn sm" data-rd-select="${lastDone.id}">${icon(P.log)}<span><span>Show the finished log of</span> <span data-i18n-skip>${esc(lastDone.name)}</span></span></button>` : '';
      if (status === 'not-published') b.push(['info', `<p>GitHub publishes a job's log through its public record only when the job finishes, so this console fills in then. The job and step rows update while it runs.</p><div class="ru-actions">${openJob('Watch this job live on GitHub')}${showDone}</div>`]);
      if (status === 'delayed' && c.jobState === 'running') b.push(['warn', `<p>The log is about ${esc(duration(c.behindMs))} behind the run: GitHub publishes it in chunks. Nothing here is invented.</p>`]);
      if (status === 'delayed' && c.jobState !== 'running') b.push(['warn', `<p>This job finished at ${esc(clock(c.completedAt))}. GitHub has not published its log yet; it usually appears within a minute.</p>`]);
      if (status === 'unavailable') b.push(['err', `<p>The log is unavailable: ${esc(c.reason || 'GitHub did not return it.')}</p><div class="ru-actions">${openJob('Open the job on GitHub')}</div>`]);
      if (status === 'loading') b.push(['info', '<p>Reading the log…</p>']);
      if (status === 'waiting') b.push(['info', '<p>This job has not started, so it has no log yet.</p>']);
      if (status === 'skipped') b.push(['info', '<p>This job was skipped, so it has no log.</p>']);
      if (status === 'none') b.push(['info', '<p>No job is selected. Choose Show log on a job.</p>']);
      if (c && c.truncated) b.push(['info', `<p>Showing the last ${Math.round((c.keptBytes || 0) / 1024)} KB of the log. Earlier lines are on GitHub.</p>`]);
      // A finished job that is not the running one: offer the running job's state honestly.
      const running = jobs.find((j) => j.state === 'running');
      if (c && running && c.jobId !== running.id) b.push(['info', `<p>This is the log of ${esc(c.jobName)}. <button type="button" class="linkbtn" data-rd-select="${running.id}">Show the running job</button></p>`]);
      banners.innerHTML = b.map(([k, h]) => `<div class="rd-banner" data-kind="${k}">${h}</div>`).join('');
      const hasText = !!(c && c.text);
      body.hidden = !hasText;
      el.querySelector('[data-rd="jump"]').disabled = !hasText || !st.parsed.some((l) => l.kind === 'error' || l.kind === 'warning');
      el.querySelector('[data-rd="copy"]').disabled = !hasText;
      followBtn.disabled = !hasText;
      el.querySelector('[data-rd="search"]').disabled = !hasText;
    }

    // ---------- jobs ----------
    function jobMeta(j) {
      const parts = [j.runner || (j.state === 'waiting' ? 'Waiting for a runner' : j.state === 'skipped' ? 'No runner' : 'Runner not named')];
      if (j.current && (j.state === 'running' || j.state === 'failed')) parts.push(`Step ${j.current.position} of ${j.current.of}: ${j.current.name}`);
      else if (j.progress && j.state === 'done') parts.push(j.progress.total === 1 ? '1 step' : `${j.progress.total} steps`);
      return parts;
    }
    function barHtml(state, fill, label) {
      const pct = Math.round(Math.max(0, Math.min(1, fill)) * 100);
      return `<div class="rd-bar" data-state="${esc(state)}"><span class="rd-fill" style="width:${pct}%"></span>${state === 'running' ? `<span class="rd-wave" style="left:${pct}%"></span>` : ''}<span class="ru-sr">${esc(label)}</span></div>`;
    }
    function jobHtml(j) {
      const open = st.expanded.has(j.id);
      const fill = j.state === 'done' || j.state === 'failed' ? 1 : j.progress ? j.progress.finished / j.progress.total : 0;
      const label = j.progress ? `${j.progress.finished} of ${j.progress.total} steps finished` : 'No steps listed yet';
      const meta = jobMeta(j);
      const steps = j.steps.map((s) => `<li class="rd-step" data-state="${esc(s.state)}">${icon(P[s.state], s.state === 'running' ? 'rd-spin' : '')}<span class="rd-step-n">${esc(s.number)}</span><span class="rd-step-name" data-i18n-skip>${esc(s.name)}</span><span class="rd-chip sm" data-state="${esc(s.state)}">${esc(WORD[s.state])}</span><span class="rd-dur"${s.state === 'running' && s.startedAt ? ` data-rd-since="${esc(s.startedAt)}"` : ''}>${esc(s.durationMs === null ? '' : duration(s.durationMs))}</span></li>`).join('');
      const canLog = j.state !== 'waiting' && j.state !== 'skipped';
      return `<li class="rd-job" data-state="${esc(j.state)}"${j.selected ? ' data-selected="true"' : ''}>
        <button type="button" class="rd-job-row" data-rd-toggle="${j.id}" aria-expanded="${open}" aria-controls="rdSteps${j.id}">
          <span class="rd-tile" data-state="${esc(j.state)}">${icon(P[j.state], j.state === 'running' ? 'rd-spin' : '')}</span>
          <span class="rd-job-text"><strong data-i18n-skip>${esc(j.name)}</strong><span class="rd-job-meta"><span${j.runner ? ' data-i18n-skip' : ''}>${esc(meta[0])}</span>${meta[1] ? ` · <span>${esc(meta[1])}</span>` : ''}</span></span>
          <span class="rd-chip" data-state="${esc(j.state)}">${esc(WORD[j.state])}</span>
          <span class="rd-dur"${j.state === 'running' && j.startedAt ? ` data-rd-since="${esc(j.startedAt)}"` : ''}>${esc(j.durationMs === null ? '' : duration(j.durationMs))}</span>
          ${icon(P.chev, 'rd-chev')}
        </button>
        ${barHtml(j.state, fill, label)}
        <div class="rd-job-more" id="rdSteps${j.id}" ${open ? '' : 'hidden'}>
          ${j.steps.length ? `<ol class="rd-steps" aria-label="Steps">${steps}</ol>` : '<p class="ru-muted">GitHub has not listed this job\'s steps yet.</p>'}
          <div class="ru-actions">${canLog && !j.selected ? `<button type="button" class="btn sm" data-rd-select="${j.id}">${icon(P.log)}Show log</button>` : ''}${j.link ? `<button type="button" class="btn sm" data-rd-open="${esc(j.link)}">${icon(P.open)}Open the job on GitHub</button>` : ''}</div>
        </div>
      </li>`;
    }

    // ---------- problems ----------
    function problemsHtml(d) {
      const list = d.problems || [];
      const rows = list.map((p, i) => {
        const [word, path] = LEVEL[p.level] || LEVEL.notice;
        const k = `${p.jobId}:${p.message.slice(0, 60)}:${i}`;
        const open = st.openProblems.has(k);
        const where = [p.jobName, p.stepName].filter(Boolean).join(' › ');
        const openWord = p.precision === 'line' ? 'Open this line on GitHub' : p.precision === 'step' ? 'Open this step on GitHub' : 'Open the job on GitHub';
        return `<li class="rd-prob" data-level="${esc(p.level)}">
          <details data-rd-prob="${esc(k)}" ${open ? 'open' : ''}><summary>${icon(path, 'rd-prob-ic')}<span class="rd-prob-text"><span class="ru-sr">${esc(word)}: </span>${p.first ? '<span class="rd-chip sm" data-state="failed">First problem</span> ' : ''}<strong data-i18n-skip>${esc(p.message.split('\n')[0])}</strong><span class="rd-prob-where"><span data-i18n-skip>${esc(where)}</span>${p.line ? ` · <span>Line ${esc(p.line)}</span>` : ''}</span></span></summary>
            <div class="rd-prob-more">${p.excerpt.length ? `<div class="rd-excerpt" data-i18n-skip data-rd-excerpt="${i}" aria-label="Log excerpt"></div>` : '<p class="ru-muted">The log lines for this problem are not in the part of the log read so far.</p>'}${p.path && p.path !== '.github' ? `<p class="ru-muted" data-i18n-skip>${esc(p.path)}${p.startLine ? `:${esc(p.startLine)}` : ''}</p>` : ''}</div>
          </details>
          ${p.link ? `<button type="button" class="iconbtn rd-tool" data-rd-open="${esc(p.link)}" aria-label="${esc(openWord)}" title="${esc(openWord)}">${icon(P.open)}</button>` : ''}
        </li>`;
      }).join('');
      return `<div class="rd-card-head">${icon(P.warning, 'rd-prob-head')}<h4 id="rdProbT">Problems (${list.length})</h4><span class="ru-muted">newest first</span></div>
        ${list.length ? `<ol class="rd-probs">${rows}</ol>` : '<p class="ru-muted">No errors or warnings recorded in this run yet.</p>'}`;
    }
    function paintExcerpts(d) {
      if (!RL()) return;
      for (const box of probEl.querySelectorAll('[data-rd-excerpt]')) {
        const p = d.problems[Number(box.dataset.rdExcerpt)];
        if (!p) continue;
        box.textContent = '';
        for (const raw of p.excerpt) {
          const l = RL().parseLine(raw);
          const seg = RL().parseAnsi(l.body).segments;
          box.append(lineEl({ ts: null, kind: l.kind, plain: '', segments: seg }, false));
        }
      }
    }

    // ---------- the summary (always) ----------
    function headHtml(c, d) {
      const counts = d && d.jobs.length ? d.counts : null;
      const headIcon = c.phase === 'failed' ? P.failed : P.head;
      const runningFor = c.phase === 'building' ? `<span class="rd-chip big" data-rd-elapsed-chip>${icon(P.clock)}<span>Running for <span data-ru-elapsed="${esc(c.startedAt || '')}">${esc(c.elapsedMs != null ? duration(c.elapsedMs) : '')}</span></span></span>` : '';
      const est = c.estimate ? `Estimate: about ${duration(c.estimate.leftMs)} left, from the median of the last ${c.estimate.from} successful builds (${duration(c.estimate.typicalMs)}). It is an estimate, not a promise.` : c.phase === 'building' ? 'Estimate: not available yet: there are no earlier successful builds to compare with.' : '';
      const segs = d && d.segments && d.jobs.length ? d.segments : (c.stages || []).map((s) => ({ key: s.name, name: s.name, state: s.state, fill: s.state === 'done' || s.state === 'failed' ? 1 : 0 }));
      const fin = segs.filter((s) => s.state === 'done' || s.state === 'failed' || s.state === 'skipped').length;
      const run = segs.filter((s) => s.state === 'running').length;
      const failedSeg = segs.find((s) => s.state === 'failed');
      const barLabel = failedSeg ? `Run failed at ${failedSeg.name}` : `${fin} of ${segs.length} stages finished, ${run} running`;
      const chips = counts ? ['done', 'running', 'waiting', 'failed', 'skipped'].map((k) => `<li class="rd-chip big" data-state="${k}">${icon(P[k])}<span>${counts[k]} ${k}</span></li>`).join('') : '';
      let detailNote = '';
      if (d && d.status === 'limited') detailNote = `GitHub's hourly request limit for this app is used up${d.rate && d.rate.resetAt ? `; the detail updates again after ${clock(d.rate.resetAt)}` : ''}. The rows below are from ${clock(d.checkedAt)}.`;
      else if (d && d.status === 'offline') detailNote = `The build detail could not be read while offline. ${d.reason || ''}`.trim();
      else if (d && d.status === 'error') detailNote = `The build detail could not be read: ${d.reason || 'unknown reason.'}`;
      // The headline already says "Being built now"; the sentence is shown only when it adds something.
      const phaseLine = c.phase === 'building' ? (c.stalled ? 'Taking much longer than usual; it may be stalled.' : c.replacedFrom ? 'Being built now.' : '') : PHASE[c.phase] || '';
      const stagesFallback = !(d && d.jobs.length) ? `<ol class="ru-stages" aria-label="Build stages">${(c.stages || []).map((x) => `<li class="ru-stage" data-state="${esc(x.state)}"><span class="ru-dot" aria-hidden="true"></span><span class="ru-sname">${esc(x.name)}</span><span class="ru-sstate">${esc(WORD[x.state] || x.state)}</span></li>`).join('')}</ol>${d && d.status === 'loading' ? '<p class="ru-muted">Reading every job and step of this build…</p>' : ''}` : '';
      return `<header class="rd-head">
          <span class="rd-head-tile" data-phase="${esc(c.phase)}">${icon(headIcon)}</span>
          <div class="rd-head-text"><span class="rd-eyebrow">Update coming soon</span><h3 id="rdTitle"><span>Build ${esc(c.build)}</span> · <span>${esc(HEADLINE[c.phase] || c.phase)}</span></h3></div>
          ${runningFor}
        </header>
        ${phaseLine ? `<p class="ru-phase">${esc(phaseLine)}${c.replacedFrom ? ` <span>It replaced build ${esc(c.replacedFrom)}.</span>` : ''}</p>` : ''}
        <div class="rd-segs" role="img" aria-label="${esc(barLabel)}">${segs.map((s) => `<span class="rd-seg" data-state="${esc(s.state)}" title="${esc(s.name)}: ${esc(WORD[s.state] || s.state)}"><span class="rd-fill" style="width:${Math.round((s.fill || 0) * 100)}%"></span>${s.state === 'running' ? `<span class="rd-wave" style="left:${Math.round((s.fill || 0) * 100)}%"></span>` : ''}</span>`).join('')}</div>
        ${chips ? `<ul class="rd-counts" aria-label="Jobs by state">${chips}</ul>` : ''}
        <p class="ru-muted rd-meta"><span>Started</span> <span data-i18n-skip>${esc(clock(c.startedAt) || '–')}</span>. ${est ? `<span>${esc(est)}</span>` : ''}</p>
        ${detailNote ? `<p class="rd-note" role="status">${esc(detailNote)}</p>` : ''}
        ${stagesFallback}`;
    }

    function actionsHtml(c, d) {
      const contains = (c.contains || []).length ? `<details class="ru-contains"><summary>What it will contain (${c.contains.length})</summary><ul>${c.contains.map((m) => `<li data-i18n-skip>${esc(m)}</li>`).join('')}</ul></details>` : '';
      return `${contains}<div class="ru-actions"><button type="button" class="btn primary" data-ru="coming-refresh">${icon(P.refresh)}Refresh build progress</button>${c.url ? `<button type="button" class="btn" data-ru="open-build">${icon(P.open)}Open the run on GitHub</button>` : ''}</div>`;
    }

    // ---------- paint ----------
    function keepFocus(fn) {
      const a = document.activeElement;
      const key = a && el.contains(a) ? (a.dataset.rdToggle && `[data-rd-toggle="${a.dataset.rdToggle}"]`) || (a.dataset.rdSelect && `[data-rd-select="${a.dataset.rdSelect}"]`) || (a.dataset.rdOpen && `[data-rd-open="${a.dataset.rdOpen}"]`) || (a.dataset.ru && `[data-ru="${a.dataset.ru}"]`) || (a.closest('[data-rd-prob]') && `[data-rd-prob="${CSS.escape(a.closest('[data-rd-prob]').dataset.rdProb)}"] summary`) : null;
      fn();
      if (key && !el.contains(document.activeElement)) { const f = el.querySelector(key); if (f) f.focus({ preventScroll: true }); }
    }
    function paint() {
      const c = st.coming, d = st.detail;
      if (!c) return;
      el.dataset.phase = c.phase;
      keepFocus(() => {
        main.innerHTML = headHtml(c, d);
        const rich = !!(d && d.jobs && d.jobs.length);
        grid.hidden = !rich;
        el.toggleAttribute('data-rich', rich);
        if (rich) {
          for (const j of d.jobs) if (!st.touched.has(j.id) && (j.state === 'running' || j.state === 'failed')) st.expanded.add(j.id);
          jobsEl.innerHTML = `<div class="rd-card-head">${icon(P.head, 'rd-jobs-head')}<h4>Jobs and steps</h4></div><ol class="rd-jobs" aria-label="Jobs">${d.jobs.map(jobHtml).join('')}</ol>`;
          probEl.innerHTML = problemsHtml(d);
          paintExcerpts(d);
          paintConsoleChrome(d.console, d.jobs);
          paintLines(d.console);
        }
        main.insertAdjacentHTML('beforeend', actionsHtml(c, d));
        const when = st.info && st.info.checkedAt ? ` at ${clock(st.info.checkedAt)}` : '';
        const next = d && d.nextPollAt ? ` Next read at ${clock(d.nextPollAt)}${d.rate && d.rate.remaining !== null ? `, paced by GitHub's hourly limit (${d.rate.remaining} requests left)` : ''}.` : '';
        source.textContent = `Read from the public GitHub Actions record${when}, without signing in.${next} Nothing is downloaded or installed until the build is published.`;
      });
      const run = d && d.jobs ? d.jobs.find((j) => j.state === 'running') : null;
      const sayKey = run && run.current ? `${run.id}:${run.current.number}` : d && d.counts && d.counts.failed ? 'failed' : '';
      if (sayKey && sayKey !== st.lastAnnounce) { st.lastAnnounce = sayKey; announce(run ? `Build ${c.build}: ${run.name}, step ${run.current.position} of ${run.current.of}: ${run.current.name}.` : `Build ${c.build} failed.`); }
    }

    el.addEventListener('click', (e) => {
      const t = e.target.closest('button');
      if (!t || !el.contains(t)) return;
      if (t.dataset.rdToggle) {
        const id = Number(t.dataset.rdToggle);
        st.touched.add(id);
        if (st.expanded.has(id)) st.expanded.delete(id); else st.expanded.add(id);
        const open = st.expanded.has(id);
        t.setAttribute('aria-expanded', String(open));
        const more = el.querySelector(`#rdSteps${id}`); if (more) more.hidden = !open;
      } else if (t.dataset.rdSelect) {
        const id = Number(t.dataset.rdSelect);
        if (api && api.selectJob) api.selectJob(id).then((d) => { if (d) update({ detail: d }); }).catch(() => {});
      } else if (t.dataset.rdOpen) {
        if (api && api.openDetailLink) api.openDetailLink(t.dataset.rdOpen).catch(() => {});
      } else if (t.dataset.rd === 'follow') setFollow(!st.follow);
      else if (t.dataset.rd === 'search') {
        const open = searchBox.hidden;
        searchBox.hidden = !open;
        t.setAttribute('aria-expanded', String(open));
        if (open && search) search.input.focus();
      } else if (t.dataset.rd === 'prev') step(-1);
      else if (t.dataset.rd === 'next') step(1);
      else if (t.dataset.rd === 'jump') {
        const i = RL() ? RL().firstProblem(st.parsed) : -1;
        if (i >= 0 && body.children[i]) { reveal(body.children[i]); announce('Moved to the first problem in the log.'); }
      } else if (t.dataset.rd === 'copy') copy();
    });
    el.addEventListener('toggle', (e) => {
      const d = e.target.closest && e.target.closest('[data-rd-prob]');
      if (!d) return;
      if (d.open) st.openProblems.add(d.dataset.rdProb); else st.openProblems.delete(d.dataset.rdProb);
    }, true);

    async function copy() {
      const text = st.parsed.map((l) => `${l.ts === null ? '' : clockMs(l.ts) + ' '}${l.kind === 'error' ? 'Error: ' : l.kind === 'warning' ? 'Warning: ' : ''}${l.plain}`).join('\n');
      let ok = false;
      try { await navigator.clipboard.writeText(text); ok = true; } catch {
        const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.append(ta); ta.select(); try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove();
      }
      announce(ok ? `Copied ${st.parsed.length} log lines.` : 'The log could not be copied here.');
      if (window.MVL && window.MVL.toast) window.MVL.toast(ok ? `Copied ${st.parsed.length} log lines.` : 'The log could not be copied here.');
    }

    function update(p) {
      if ('coming' in p) st.coming = p.coming;
      if ('info' in p) st.info = p.info || {};
      if ('detail' in p) st.detail = p.detail || null;
      // Detail for a different run than the summary (a newer build just started) is not shown.
      if (st.detail && st.coming && st.detail.runId !== st.coming.runId) st.detail = null;
      paint();
    }
    return { el, update, conEl };
  }

  window.MVLRunDetail = { create, duration, clock };
})();
