'use strict';
// Ollama models tool. Everything that touches Ollama goes through window.mvlOllama (main process,
// fixed loopback endpoint). This page never reaches the network itself. When Ollama is missing or
// stopped it says so and offers the next step; it never shows invented models.
(function () {
  const S = window.MVLSys;
  const { esc, fmtBytes } = S;
  const CHAT_KEY = 'mvl.ollama.chats.v1';
  const PARAMS = [['temperature', 'Temperature', 0.8, 0, 2, 0.1, 'Higher is more varied, lower is more focused.'], ['top_p', 'Top P', 0.9, 0, 1, 0.05, 'Only sample from the most likely words that add up to this share.'], ['top_k', 'Top K', 40, 1, 1000, 1, 'Only sample from this many likely words.'], ['num_ctx', 'Context window', 4096, 256, 131072, 256, 'How many tokens the model keeps in mind. More uses more memory.'], ['seed', 'Seed', '', -2147483648, 2147483647, 1, 'Leave empty for a different answer each time; set it to repeat one.']];

  function mount(el, ctx) {
    const api = window.mvlOllama;
    el.classList.add('sys-root');
    if (!api) { el.innerHTML = S.unavailable('Ollama tools are not connected', 'This window was opened without the Ollama bridge, so nothing here can reach Ollama.'); return; }
    let status = null, models = [], sys = null, caps = new Map();
    const pulls = new Map(); // id -> item
    let queue = store('mvl.ollama.queue.v1', []);
    let chats = S.store.get(CHAT_KEY, []);
    let chatId = chats[0] ? chats[0].id : null, chatJob = null;
    let tabs = null, offEvent = null;
    // Guided install state: one run at a time, each phase with its state, detail or error.
    const PHASES = [['check', 'Check this PC'], ['find', 'Find the latest release on GitHub'], ['download', 'Download OllamaSetup.exe'], ['verify', 'Check its SHA-256 and signature'], ['install', 'Install for you, no administrator'], ['start', 'Start Ollama and check its API']];
    let inst = null;
    function installCard() {
      const running = inst && !inst.end;
      const rows = PHASES.map(([id, label]) => {
        const ph = (inst && inst.phases[id]) || {};
        const st = ph.state || 'waiting';
        const pct = id === 'download' && inst && inst.total ? Math.min(100, Math.round(inst.completed / inst.total * 100)) : null;
        const extra = st === 'failed' || (inst && inst.end === 'error' && inst.failedAt === id) ? `<span class="errbox">${esc(ph.error || inst.error || '')}</span>` : ph.detail ? `<span class="sys-meta">${esc(ph.detail)}</span>` : '';
        return `<li class="sys-istep is-${st}" data-phase="${id}"><span class="sys-imark" aria-hidden="true">${st === 'done' ? '✓' : st === 'failed' ? '!' : PHASES.findIndex((x) => x[0] === id) + 1}</span><div><strong>${esc(label)}</strong>${st === 'running' && pct != null ? `<div class="sys-ibar" role="progressbar" aria-label="Download" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><span class="sys-meta">${pct}% of ${(inst.total / 1048576).toFixed(0)} MB</span>` : ''}${extra}</div><span class="sys-ist">${({ waiting: "Waiting", running: "Working", done: "Done", failed: "Failed" })[st] || st}</span></li>`;
      }).join('');
      const end = inst && inst.end ? `<p class="${inst.end === 'done' ? 'note' : 'errbox'}" role="status">${inst.end === 'done' ? 'Ollama is installed and running.' : inst.end === 'cancelled' ? 'Install cancelled. Nothing was left behind.' : esc(inst.error || 'The install stopped.')}</p>` : '';
      return `<ol class="sys-isteps" aria-label="Guided install">${rows}</ol>${end}<div class="sys-row">${running ? '<button type="button" class="btn" data-act="install-cancel">Cancel</button>' : `<button type="button" class="btn primary" data-act="install">${inst && inst.end && inst.end !== 'done' ? 'Try again' : 'Install Ollama'}</button>`}<button type="button" class="btn" data-act="download">Get Ollama in the browser instead</button><button type="button" class="btn" data-act="recheck">Check again</button></div>`;
    }
    function store(k, d) { return S.store.get(k, d); }

    el.innerHTML = `<section class="sys-status" aria-live="polite" data-status><h3>Checking for Ollama...</h3></section><div data-tabs></div>`;
    const statusEl = el.querySelector('[data-status]');
    tabs = S.subtabs([{ id: 'installed', label: 'Installed' }, { id: 'pull', label: 'Pull' }, { id: 'chat', label: 'Chat' }, { id: 'running', label: 'Running' }, { id: 'store', label: 'Model Store' }, { id: 'more', label: 'Hardware and profiles' }], (id, panel) => draw(id, panel), 'Ollama sections');
    el.querySelector('[data-tabs]').append(tabs.el);

    function renderStatus() {
      const s = status;
      if (!s) return;
      if (s.ok === false) { statusEl.innerHTML = `<h3>Ollama status unknown</h3><p class="errbox">${esc(s.error)}</p><button type="button" class="btn" data-act="recheck">Check again</button>`; return; }
      if (s.running) { statusEl.innerHTML = `<span class="pill lime"><span class="dot"></span>Running</span><h3>Ollama ${esc(s.version)} on 127.0.0.1:11434</h3><button type="button" class="btn sm" data-act="recheck">Check again</button>`; return; }
      statusEl.innerHTML = s.installed
        ? `<span class="pill amber"><span class="dot"></span>Installed, not running</span><h3>Ollama is installed but not answering</h3><p class="sys-meta">${esc(s.reason || '')} Start it to list, pull and chat with models.</p><div class="sys-row"><button type="button" class="btn primary" data-act="start">Start Ollama</button><button type="button" class="btn" data-act="recheck">Check again</button></div>`
        : `<span class="pill red"><span class="dot"></span>Not installed</span><h3>Ollama was not found on this computer</h3><p class="sys-meta">${esc(s.reason || '')} ${s.platform === 'win32' ? 'Install it here in six checked steps: the official OllamaSetup.exe comes from Ollama\u2019s latest GitHub release, runs only if its SHA-256 matches the digest GitHub publishes and its signature is Ollama\u2019s, and installs for you without an administrator prompt.' : 'The guided installer is for Windows. Get Ollama opens the official download page; after installing, press Check again.'}</p>${s.platform === 'win32' ? installCard() : '<div class="sys-row"><button type="button" class="btn primary" data-act="download">Get Ollama</button><button type="button" class="btn" data-act="recheck">Check again</button></div>'}`;
    }
    statusEl.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-act]'); if (!a) return;
      if (a.dataset.act === 'recheck') return refresh();
      if (a.dataset.act === 'install') {
        a.disabled = true;
        const r = await api.install();
        if (!r.ok) { inst = { id: null, phases: {}, end: 'error', error: r.error }; renderStatus(); return; }
        inst = { id: r.id, phases: {}, completed: 0, total: 0, end: null };
        renderStatus(); return;
      }
      if (a.dataset.act === 'install-cancel') { if (inst && inst.id) { a.disabled = true; a.textContent = 'Cancelling...'; await api.cancel(inst.id); } return; }
      if (a.dataset.act === 'download') { const r = await api.openDownload(); ctx.toast(r.ok ? 'Opened ' + r.url + ' in your browser.' : 'Could not open the browser.', r.ok ? undefined : 'error'); }
      if (a.dataset.act === 'start') { a.disabled = true; a.textContent = 'Starting...'; const r = await api.start(); ctx.toast(r.ok ? 'Ollama ' + r.version + ' is running.' : r.error, r.ok ? undefined : 'error'); refresh(); }
    });

    async function refresh() {
      status = await api.status(); renderStatus();
      sys = await api.system().catch(() => null);
      if (status.running) { const l = await api.list(); models = l.ok ? l.models : []; if (!l.ok) ctx.toast(l.error, 'error'); } else models = [];
      draw(tabs.current || 'installed', tabs.panel);
    }
    const notRunning = () => S.unavailable(status && status.installed ? 'Ollama is not running' : 'Ollama is not installed', status && status.installed ? 'Start Ollama with the button above, then this section fills in.' : 'Install Ollama with Get Ollama above, then press Check again.');

    function draw(id, panel) {
      if (id === 'installed') return drawInstalled(panel);
      if (id === 'pull') return drawPull(panel);
      if (id === 'chat') return drawChat(panel);
      if (id === 'running') return drawRunning(panel);
      if (id === 'store') return drawStore(panel);
      return drawMore(panel);
    }

    // ---- Installed ----
    let instSearch = null, fitFilter = 'all', sortBy = 'name';
    function drawInstalled(panel) {
      if (!status || !status.running) { panel.innerHTML = notRunning(); return; }
      panel.innerHTML = `<div data-search></div><div class="sys-row"><div class="seg sm" role="group" aria-label="Filter by fit">${['all', 'Runs well', 'Runs with limits', 'Unlikely', 'Unknown'].map((f) => `<button type="button" data-fit="${esc(f)}" aria-pressed="${fitFilter === f}">${esc(f === 'all' ? 'All' : f)}</button>`).join('')}</div>${S.sel('sort', 'Sort by', sortBy, [['name', 'Name'], ['size', 'Size'], ['modified', 'Last changed']])}</div>
        <details class="sys-details"><summary>How the fit verdict is worked out</summary><p class="sys-meta">Each verdict uses the model's real file size from Ollama, its published parameter count and quantization, this computer's memory${sys ? ' (' + fmtBytes(sys.totalRam) + ')' : ''} and a context overhead you can change. GPU memory is not detected in this release, so the best verdict without it is Runs with limits. A model's name is never used.</p>${S.num('overhead', 'Context overhead', sys && sys.settings ? (sys.settings.contextOverheadBytes / 1024 ** 3).toFixed(1) : 1, 0, 64, 0.5, 'Memory set aside for the context window and runtime.', 'GB')}<button type="button" class="btn sm" data-act="overhead">Recalculate</button></details>
        <p class="sys-meta" role="status" data-count></p><ul class="sys-list" data-list></ul><div data-detail></div>`;
      if (!instSearch) instSearch = S.search('Search installed models', () => listInstalled(panel));
      panel.querySelector('[data-search]').append(instSearch.el);
      S.wireSteppers(panel);
      panel.querySelector('[data-k="sort"]').addEventListener('change', (e) => { sortBy = e.target.value; listInstalled(panel); });
      panel.onclick = (e) => onInstalledClick(e, panel);
      listInstalled(panel);
    }
    function listInstalled(panel) {
      const list = panel.querySelector('[data-list]'); if (!list) return;
      let rows = models.filter((m) => instSearch.test([m.name, m.details.family, m.details.parameter_size, m.details.quantization_level, m.fit.verdict].join(' ')));
      if (fitFilter !== 'all') rows = rows.filter((m) => m.fit.verdict === fitFilter);
      rows.sort((a, b) => sortBy === 'size' ? b.size - a.size : sortBy === 'modified' ? String(b.modified).localeCompare(String(a.modified)) : a.name.localeCompare(b.name));
      panel.querySelector('[data-count]').textContent = models.length ? `${rows.length} of ${models.length} installed models` : 'No models are installed yet. Use Pull to download one.';
      list.innerHTML = rows.map((m) => `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(m.name)}</h4>${m.running ? '<span class="pill cyan"><span class="dot"></span>Loaded</span>' : ''}<span class="pill ${S.pill(m.fit.verdict)}">${esc(m.fit.verdict)}</span></div>
        <div class="sys-meta">${esc(fmtBytes(m.size))} &middot; ${esc(m.details.parameter_size || 'parameters not published')} &middot; ${esc(m.details.quantization_level || 'quantization not published')} &middot; ${esc(m.details.family || 'family not published')}</div>
        <details class="sys-details"><summary>Fit evidence</summary><ul>${m.fit.evidence.concat(m.fit.assumptions).map((x) => `<li class="sys-meta">${esc(x)}</li>`).join('')}</ul></details>
        <div class="sys-row"><button type="button" class="btn sm" data-show="${esc(m.name)}">Details</button><button type="button" class="btn sm" data-chat="${esc(m.name)}">Chat</button><button type="button" class="btn sm" data-copy="${esc(m.name)}">Copy as...</button><button type="button" class="btn sm danger" data-del="${esc(m.name)}">Delete</button></div></li>`).join('');
    }
    async function onInstalledClick(e, panel) {
      const t = e.target;
      const f = t.closest('[data-fit]'); if (f) { fitFilter = f.dataset.fit; for (const b of panel.querySelectorAll('[data-fit]')) b.setAttribute('aria-pressed', String(b === f)); return listInstalled(panel); }
      if (t.closest('[data-act="overhead"]')) { const r = await api.setOverhead(S.value(panel, 'overhead')); if (!r.ok) return ctx.toast(r.error, 'error'); return refresh(); }
      const show = t.closest('[data-show]');
      if (show) {
        const d = panel.querySelector('[data-detail]'); d.innerHTML = '<p class="sys-meta">Reading model details...</p>';
        const r = await api.show(show.dataset.show);
        if (!r.ok) { d.innerHTML = `<p class="errbox">${esc(r.error)}</p>`; return; }
        caps.set(r.model, r.capabilities);
        d.innerHTML = `<section class="card" aria-label="Details for ${esc(r.model)}"><h3>${esc(r.model)}</h3><dl class="sys-kv"><dt>Capabilities</dt><dd>${r.capabilities ? esc(r.capabilities.join(', ') || 'none listed') : 'This Ollama version does not report capabilities.'}</dd><dt>Family</dt><dd>${esc(r.details.family || 'not published')}</dd><dt>Parameters</dt><dd>${esc(r.details.parameter_size || 'not published')}</dd><dt>Quantization</dt><dd>${esc(r.details.quantization_level || 'not published')}</dd><dt>Format</dt><dd>${esc(r.details.format || 'not published')}</dd></dl>${r.parameters ? `<h4>Default parameters</h4><pre class="sys-code">${esc(r.parameters)}</pre>` : ''}${r.template ? `<details class="sys-details"><summary>Prompt template</summary><pre class="sys-code">${esc(r.template)}</pre></details>` : ''}${r.license ? `<details class="sys-details"><summary>License</summary><pre class="sys-code">${esc(r.license.slice(0, 4000))}</pre></details>` : ''}</section>`;
        d.querySelector('h3').scrollIntoView({ block: 'nearest' });
        return;
      }
      const c = t.closest('[data-chat]'); if (c) { newChat(c.dataset.chat); tabs.select('chat', true); return; }
      const cp = t.closest('[data-copy]');
      if (cp) {
        const d = panel.querySelector('[data-detail]');
        d.innerHTML = `<section class="card"><h3>Copy ${esc(cp.dataset.copy)}</h3>${S.txt('dest', 'New name', cp.dataset.copy.split(':')[0] + ':copy', 'Letters, numbers, dots, dashes, slashes and one colon before the tag.')}<div class="sys-row"><button type="button" class="btn primary" data-docopy="${esc(cp.dataset.copy)}">Make the copy</button></div></section>`;
        d.querySelector('input').focus(); return;
      }
      const dc = t.closest('[data-docopy]');
      if (dc) { const r = await api.copy({ source: dc.dataset.docopy, destination: S.value(panel, 'dest') }); ctx.toast(r.ok ? 'Copied.' : r.error, r.ok ? undefined : 'error'); if (r.ok) refresh(); return; }
      const del = t.closest('[data-del]');
      if (del) {
        const m = models.find((x) => x.name === del.dataset.del);
        const ok = await ctx.confirm({ action: `Delete the model ${del.dataset.del}`, affected: `Its ${fmtBytes(m ? m.size : 0)} of files are removed from this computer. Chats that used it stay. Pull it again to get it back.` });
        if (!ok) return ctx.toast('Nothing was deleted.');
        const r = await api.delete(del.dataset.del); ctx.toast(r.ok ? 'Deleted ' + del.dataset.del + '.' : r.error, r.ok ? undefined : 'error'); if (r.ok) refresh();
      }
    }

    // ---- Pull (batch) ----
    function drawPull(panel) {
      const free = sys && sys.freeDisk != null ? fmtBytes(sys.freeDisk) + ' free where models are stored' : 'Free space where models are stored could not be read';
      panel.innerHTML = `<section class="card"><h3>Pull models</h3><p class="sys-meta">A pull downloads a model from the Ollama library into this computer. There is no price, account or purchase. ${esc(free)}.</p>
        ${S.txt('model', 'Model and tag', '', 'For example llama3.2:3b or qwen3:8b. The Model Store tab lists every model and tag with its size and fit, and adds them here.', 'autocomplete="off" aria-describedby=""')}
        <p class="errbox" data-err hidden></p>
        <div class="sys-row"><button type="button" class="btn" data-act="add">Add to batch</button>${S.num('par', 'Pulls at once', store('mvl.ollama.par', 1), 1, 3, 1, 'More at once can be faster but shares your connection.')}</div>
        <ul class="sys-list" data-queue aria-label="Batch"></ul>
        <div class="sys-row"><button type="button" class="btn primary" data-act="go" ${status && status.running ? '' : 'disabled'}>Start pulls</button>${status && status.running ? '' : '<span class="sys-meta">Start Ollama first.</span>'}<button type="button" class="btn" data-act="clear">Clear finished</button></div></section>`;
      S.wireSteppers(panel);
      renderQueue(panel);
      panel.querySelector('[data-k="model"]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addToQueue(panel); } });
      panel.onclick = async (e) => {
        const a = e.target.closest('[data-act]'); const cancel = e.target.closest('[data-pullcancel]'); const rm = e.target.closest('[data-rm]');
        if (cancel) { await api.cancel(cancel.dataset.pullcancel); return; }
        if (rm) { queue = queue.filter((q) => q.key !== rm.dataset.rm); saveQueue(); return renderQueue(panel); }
        if (!a) return;
        if (a.dataset.act === 'add') addToQueue(panel);
        if (a.dataset.act === 'clear') { queue = queue.filter((q) => !['pulled', 'cancelled', 'failed'].includes(q.state)); saveQueue(); renderQueue(panel); }
        if (a.dataset.act === 'go') { S.store.set('mvl.ollama.par', S.value(panel, 'par')); runQueue(panel); }
      };
    }
    const validName = (n) => /^[A-Za-z0-9][A-Za-z0-9._\-/:]*$/.test(n) && n.length <= 200 && !n.includes('..') && !n.includes('//') && (n.match(/:/g) || []).length <= 1 && !/[:/]$/.test(n);
    function addToQueue(panel) {
      const name = String(S.value(panel, 'model') || '').trim(); const err = panel.querySelector('[data-err]');
      if (!validName(name)) { err.hidden = false; err.textContent = 'Use a model name such as llama3.2 or llama3.2:3b, without spaces.'; return; }
      err.hidden = true;
      if (queue.some((q) => q.name === name && q.state === 'waiting')) return ctx.toast('That model is already in the batch.');
      queue.push({ key: name + '-' + Date.now(), name, state: 'waiting', completed: 0, total: 0, status: '' }); saveQueue(); renderQueue(panel);
      panel.querySelector('[data-k="model"]').value = '';
    }
    function saveQueue() { S.store.set('mvl.ollama.queue.v1', queue.map((q) => ({ ...q, state: q.state === 'pulling' ? 'waiting' : q.state }))); }
    function renderQueue(panel) {
      const ul = panel.querySelector('[data-queue]'); if (!ul) return;
      ul.innerHTML = queue.length ? queue.map((q) => { const pct = q.total ? Math.round(q.completed / q.total * 100) : 0; return `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(q.name)}</h4><span class="pill ${{ pulled: 'lime', failed: 'red', cancelled: 'amber', pulling: 'cyan' }[q.state] || ''}">${esc({ waiting: 'Waiting', pulling: 'Pulling', pulled: 'Pulled', failed: 'Failed', cancelled: 'Cancelled' }[q.state])}</span></div>${q.state === 'pulling' ? `<div class="sys-progress ${q.total ? '' : 'indeterminate'}" role="progressbar" aria-label="Pull progress for ${esc(q.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>` : ''}<div class="sys-meta">${esc(q.status || '')}${q.total ? ` &middot; ${fmtBytes(q.completed)} of ${fmtBytes(q.total)}` : ''}${q.error ? ` &middot; ${esc(q.error)}` : ''}</div><div class="sys-row">${q.state === 'pulling' && q.id ? `<button type="button" class="btn sm" data-pullcancel="${esc(q.id)}">Cancel</button>` : ''}${q.state !== 'pulling' ? `<button type="button" class="btn sm" data-rm="${esc(q.key)}">Remove from batch</button>` : ''}</div></li>`; }).join('') : '<li class="sys-meta">The batch is empty.</li>';
      const done = queue.filter((q) => q.state === 'pulled').length, bad = queue.filter((q) => q.state === 'failed' || q.state === 'cancelled').length;
      if (queue.length && !queue.some((q) => q.state === 'waiting' || q.state === 'pulling')) ul.insertAdjacentHTML('beforeend', `<li class="${bad ? 'warn' : 'note'}" role="status">${done} pulled, ${bad} not pulled${bad ? '. The batch is partial; models that were already installed were left as they were.' : '.'}</li>`);
    }
    function runQueue(panel) {
      const par = Math.max(1, Math.min(3, Number(S.value(panel, 'par')) || 1));
      const active = () => queue.filter((q) => q.state === 'pulling').length;
      const next = async () => {
        while (active() < par) {
          const q = queue.find((x) => x.state === 'waiting'); if (!q) break;
          q.state = 'pulling'; q.status = 'Starting'; renderQueue(tabs.panel);
          const r = await api.pull(q.name);
          if (!r.ok) { q.state = 'failed'; q.error = r.error; renderQueue(tabs.panel); continue; }
          q.id = r.id; pulls.set(r.id, { q, next });
        }
        saveQueue(); renderQueue(tabs.panel);
      };
      next();
    }

    // ---- Chat ----
    function saveChats() { if (!S.store.set(CHAT_KEY, chats.slice(0, 200))) ctx.toast('Chats could not be saved on this device.', 'error'); }
    function newChat(model) { const c = { id: 'c' + Date.now().toString(36), title: 'New chat', model: model || (models[0] && models[0].name) || '', system: '', options: {}, messages: [], updated: Date.now() }; chats.unshift(c); chatId = c.id; saveChats(); return c; }
    let chatSearch = null;
    function drawChat(panel) {
      const c = chats.find((x) => x.id === chatId) || null;
      panel.innerHTML = `<div class="sys-split"><nav aria-label="Chats" class="sys-panel"><button type="button" class="btn primary" data-act="new">New chat</button><div data-csearch></div><ul class="sys-list" data-chats></ul><button type="button" class="btn sm" data-act="exportall" ${chats.length ? '' : 'disabled'}>Export all chats</button></nav><section data-chatmain class="sys-panel"></section></div>`;
      if (!chatSearch) chatSearch = S.search('Search chats', () => listChats(panel));
      panel.querySelector('[data-csearch]').append(chatSearch.el);
      listChats(panel);
      drawChatMain(panel.querySelector('[data-chatmain]'), c);
      panel.onclick = (e) => onChatClick(e, panel);
    }
    function listChats(panel) {
      const ul = panel.querySelector('[data-chats]'); if (!ul) return;
      const rows = chats.filter((c) => chatSearch.test(c.title + ' ' + c.model + ' ' + c.messages.map((m) => m.content).join(' ')));
      ul.innerHTML = rows.length ? rows.map((c) => `<li><button type="button" class="tools-item" data-open="${esc(c.id)}" aria-current="${c.id === chatId}"><strong>${esc(c.title)}</strong><span>${esc(c.model || 'no model')} &middot; ${c.messages.length} messages</span></button></li>`).join('') : `<li class="sys-meta">${chats.length ? 'No chat matches.' : 'No chats yet.'}</li>`;
    }
    function drawChatMain(main, c) {
      const prevInput = main.dataset.chat === (c && c.id) && main.querySelector('[data-k="input"]') ? main.querySelector('[data-k="input"]').value : '';
      main.dataset.chat = c ? c.id : '';
      if (!c) { main.innerHTML = '<p class="sys-meta">Start a new chat to talk to an installed model. Chats stay on this device.</p>'; return; }
      const cap = caps.get(c.model);
      const vision = Array.isArray(cap) && cap.includes('vision');
      const attachReason = !c.model ? 'Pick a model first.' : cap === undefined ? 'Open Details for this model once so its capabilities are known.' : cap === null ? 'This Ollama version does not report capabilities, so image attachments stay off.' : vision ? '' : `${c.model} does not list vision, so it cannot read images. Pick a model whose Details list vision.`;
      main.innerHTML = `<div class="sys-row">${S.txt('title', 'Chat name', c.title)}${S.sel('model', 'Model', c.model, models.length ? models.map((m) => m.name) : [['', status && status.running ? 'No models installed' : 'Ollama is not running']])}</div>
        <details class="sys-details"><summary>System prompt and settings</summary><div class="field"><label for="sys-prompt-${esc(c.id)}">System prompt</label><textarea id="sys-prompt-${esc(c.id)}" data-k="system" maxlength="20000">${esc(c.system)}</textarea><small class="sys-help">Instructions the model reads before every message.</small></div><div class="sys-grid">${PARAMS.map(([k, l, d, mn, mx, st, h]) => S.num('p-' + k, l, c.options[k] != null ? c.options[k] : d, mn, mx, st, h)).join('')}</div><p class="sys-meta">Recommended defaults are filled in. Empty fields use the model's own default.</p></details>
        <div class="sys-chat" data-msgs aria-live="polite" aria-label="Messages">${c.messages.map((m) => `<div class="sys-msg ${m.role}"><span data-c>${esc(m.content)}</span>${m.images && m.images.length ? `<span class="sys-meta">${m.images.length} image(s) attached</span>` : ''}${m.stats ? `<span class="sys-meta">${esc(m.stats)}</span>` : ''}</div>`).join('') || '<p class="sys-meta">No messages yet.</p>'}</div>
        <div class="field"><label for="sys-input-${esc(c.id)}">Message</label><textarea id="sys-input-${esc(c.id)}" data-k="input" maxlength="100000" placeholder="Ask something. Ctrl+Enter sends."></textarea></div>
        <div class="sys-row"><label class="btn sm" ${attachReason ? 'aria-disabled="true"' : ''}><input type="file" accept="image/png,image/jpeg,image/webp" multiple data-k="images" class="sr" ${attachReason ? 'disabled' : ''}>Attach images</label><span class="sys-meta" data-attach>${esc(attachReason)}</span></div>
        <div class="sys-row"><button type="button" class="btn primary" data-act="send" ${chatJob || !c.model ? 'disabled' : ''}>Send</button><button type="button" class="btn" data-act="stop" ${chatJob ? '' : 'disabled'}>Stop</button><button type="button" class="btn" data-act="regen" ${chatJob || !c.messages.some((m) => m.role === 'assistant') ? 'disabled' : ''}>Regenerate</button><button type="button" class="btn sm" data-act="export">Export this chat</button><button type="button" class="btn sm danger" data-act="delchat">Delete chat</button></div>`;
      S.wireSteppers(main);
      main.querySelector('[data-k="input"]').value = prevInput;
      const msgs = main.querySelector('[data-msgs]'); msgs.scrollTop = msgs.scrollHeight;
      main.querySelector('[data-k="title"]').addEventListener('change', (e) => { c.title = e.target.value.slice(0, 80) || 'Chat'; saveChats(); listChats(tabs.panel); });
      main.querySelector('[data-k="model"]').addEventListener('change', (e) => { c.model = e.target.value; saveChats(); drawChatMain(main, c); });
      main.querySelector('[data-k="system"]').addEventListener('change', (e) => { c.system = e.target.value; saveChats(); });
      main.querySelector('[data-k="input"]').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); main.querySelector('[data-act="send"]').click(); } });
    }
    function readOptions(main) {
      const o = {};
      for (const [k, , , mn, mx] of PARAMS) { const v = S.value(main, 'p-' + k); if (v == null || v === '' || Number.isNaN(v)) continue; if (v < mn || v > mx) throw new Error(`Setting ${k} must be from ${mn} to ${mx}.`); o[k] = v; }
      return o;
    }
    async function readImages(main) {
      const inp = main.querySelector('[data-k="images"]'); if (!inp || !inp.files || !inp.files.length) return [];
      if (inp.files.length > 4) throw new Error('Attach at most 4 images.');
      const out = [];
      for (const f of inp.files) { if (f.size > 15 * 1024 * 1024) throw new Error(f.name + ' is larger than 15 MB.'); const b = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); out.push(btoa(s)); }
      return out;
    }
    async function sendChat(c, main, regen) {
      let options;
      try { options = readOptions(main); } catch (e) { return ctx.toast(e.message, 'error'); }
      c.options = options;
      if (regen) { while (c.messages.length && c.messages[c.messages.length - 1].role === 'assistant') c.messages.pop(); }
      else {
        const text = S.value(main, 'input').trim(); if (!text) return ctx.toast('Type a message first.');
        let images = []; try { images = await readImages(main); } catch (e) { return ctx.toast(e.message, 'error'); }
        c.messages.push(images.length ? { role: 'user', content: text, images } : { role: 'user', content: text });
        if (c.title === 'New chat') c.title = text.slice(0, 40);
        main.querySelector('[data-k="input"]').value = '';
      }
      const reply = { role: 'assistant', content: '' }; c.messages.push(reply); c.updated = Date.now();
      const r = await api.chat({ model: c.model, system: c.system, options, messages: c.messages.slice(0, -1).slice(-100).map((m) => (m.images ? { role: m.role, content: m.content, images: m.images } : { role: m.role, content: m.content })) });
      if (!r.ok) { c.messages.pop(); ctx.toast(r.error, 'error'); drawChatMain(main, c); return; }
      chatJob = { id: r.id, chat: c, reply, main }; saveChats(); drawChatMain(main, c); listChats(tabs.panel);
    }
    async function onChatClick(e, panel) {
      const o = e.target.closest('[data-open]'); if (o) { chatId = o.dataset.open; return drawChat(panel); }
      const a = e.target.closest('[data-act]'); if (!a) return;
      const c = chats.find((x) => x.id === chatId); const main = panel.querySelector('[data-chatmain]');
      if (a.dataset.act === 'new') { newChat(); return drawChat(panel); }
      if (a.dataset.act === 'exportall') return S.download('ollama-chats.json', JSON.stringify(chats.map(redact), null, 2));
      if (!c) return;
      if (a.dataset.act === 'send') return sendChat(c, main, false);
      if (a.dataset.act === 'regen') return sendChat(c, main, true);
      if (a.dataset.act === 'stop' && chatJob) return api.cancel(chatJob.id);
      if (a.dataset.act === 'export') return S.download(`chat-${c.id}.json`, JSON.stringify(redact(c), null, 2));
      if (a.dataset.act === 'delchat') {
        const ok = await ctx.confirm({ action: `Delete the chat "${c.title}"`, affected: `Its ${c.messages.length} messages are removed from this device. Export it first if you want a copy.` });
        if (!ok) return; chats = chats.filter((x) => x !== c); chatId = chats[0] ? chats[0].id : null; saveChats(); drawChat(panel);
      }
    }
    const redact = (c) => ({ title: c.title, model: c.model, system: c.system, options: c.options, messages: c.messages.map((m) => ({ role: m.role, content: m.content, images: m.images ? m.images.length + ' image(s) not exported' : undefined })) });

    // ---- Running ----
    async function drawRunning(panel) {
      if (!status || !status.running) { panel.innerHTML = notRunning(); return; }
      panel.innerHTML = '<p class="sys-meta">Reading loaded models...</p>';
      const r = await api.ps();
      if (tabs.current !== 'running') return;
      if (!r.ok) { panel.innerHTML = `<p class="errbox">${esc(r.error)}</p>`; return; }
      panel.innerHTML = `<div class="sys-row"><button type="button" class="btn sm" data-act="reload">Refresh</button></div><ul class="sys-list">${r.models.length ? r.models.map((m) => `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(m.name)}</h4><button type="button" class="btn sm" data-unload="${esc(m.name)}">Unload</button></div><div class="sys-meta">${fmtBytes(m.size)} in memory, ${fmtBytes(m.sizeVram)} of it on the GPU &middot; unloads at ${esc(m.expires || 'unknown')}</div></li>`).join('') : '<li class="sys-meta">No model is loaded right now. Models load when a chat starts.</li>'}</ul>`;
      panel.onclick = async (e) => {
        if (e.target.closest('[data-act="reload"]')) return drawRunning(panel);
        const u = e.target.closest('[data-unload]'); if (!u) return;
        const x = await api.unload(u.dataset.unload); ctx.toast(x.ok ? 'Unloaded ' + u.dataset.unload + '.' : x.error, x.ok ? undefined : 'error'); drawRunning(panel);
      };
    }
    // ---- Model Store: every model and tag from the official catalogue ----
    let catalogData = null, storeSearch = null, storeFilter = { installed: 'all', cap: 'all', fit: 'all' }, storePage = 0, openModel = null, refreshing = null;
    const FITS = ['Runs well', 'Runs with limits', 'Unlikely', 'Unknown'];
    const fitPill = (v) => `<span class="pill ${{ 'Runs well': 'lime', 'Runs with limits': 'amber', Unlikely: 'red' }[v] || ''}">${esc(v)}</span>`;
    const ago = (ms) => (ms < 36e5 ? Math.max(1, Math.round(ms / 6e4)) + ' minutes' : ms < 1728e5 ? Math.round(ms / 36e5) + ' hours' : Math.round(ms / 864e5) + ' days');
    async function loadCatalog() { const r = await api.catalog(); catalogData = r.ok ? r : { error: r.error }; }
    async function drawStore(panel) {
      if (!api.catalog) { panel.innerHTML = S.unavailable('Model Store unavailable', 'This window was opened without the catalogue bridge.'); return; }
      if (!catalogData) { panel.innerHTML = '<p class="sys-meta">Reading the saved catalogue...</p>'; await loadCatalog(); if (tabs.current !== 'store') return; }
      const c = catalogData.catalog;
      const head = `<section class="card"><h3>Model Store</h3><p class="sys-meta">Every model in Ollama's official library and every published tag, read from ollama.com and registry.ollama.ai. Adding a model only schedules a local pull: there is no price, account or purchase.</p>
        ${c ? `<p class="sys-meta">${c.modelCount} models, ${c.tagCount} tags, ${c.pages} pages read · refreshed ${ago(catalogData.ageMs)} ago · revision ${esc(c.revision.slice(7, 19))} · ${c.complete ? 'complete' : `<strong>incomplete: tags of ${c.failed.length} model${c.failed.length === 1 ? '' : 's'} could not be read (${esc(c.failed.slice(0, 5).join(', '))}${c.failed.length > 5 ? '…' : ''}); their last verified tags are shown</strong>`}</p>${catalogData.stale ? '<p class="warn">This catalogue is more than a week old. Refresh it to see new models and tags.</p>' : ''}` : '<p class="sys-meta">No catalogue has been read on this computer yet.</p>'}
        ${catalogData.ollamaOffline ? `<p class="warn">${esc(catalogData.ollamaOffline)}</p>` : ''}
        <div class="sys-row">${refreshing ? `<span class="sys-meta" role="status">Reading tags: ${refreshing.done || 0} of ${refreshing.total || '?'} models</span><button type="button" class="btn" data-act="catalogData-cancel">Stop</button>` : `<button type="button" class="btn primary" data-act="catalogData-refresh">${c ? 'Refresh the catalogue' : 'Read the catalogue'}</button>`}</div><p class="errbox" data-caterr hidden></p></section>`;
      if (!c) { panel.innerHTML = head; wireStore(panel); return; }
      const caps = [...new Set(c.models.flatMap((m) => m.capabilities || []))].sort();
      panel.innerHTML = head + `<section class="card"><div data-ssearch></div><div class="sys-row">
        <label>Installed <select data-sf="installed"><option value="all">All</option><option value="yes">Installed</option><option value="no">Not installed</option></select></label>
        <label>Capability <select data-sf="cap"><option value="all">Any</option>${caps.map((x) => `<option>${esc(x)}</option>`).join('')}</select></label>
        <label>Fit <select data-sf="fit"><option value="all">Any</option>${FITS.map((x) => `<option>${esc(x)}</option>`).join('')}<option value="unread">Not read yet</option></select></label></div>
        <ul class="sys-list" data-models></ul><div class="sys-row" data-pager></div></section>`;
      for (const [k, v] of Object.entries(storeFilter)) { const sel = panel.querySelector(`[data-sf="${k}"]`); if (sel) sel.value = v; }
      if (!storeSearch && window.MVL && window.MVL.makeSearch) storeSearch = window.MVL.makeSearch({ placeholder: 'Search every model and tag', label: 'Search the Model Store', snippetKey: 'ollama-store', onChange: () => { storePage = 0; renderModels(panel); } });
      if (storeSearch) panel.querySelector('[data-ssearch]').append(storeSearch.el);
      renderModels(panel); wireStore(panel);
    }
    function modelRows() {
      const c = catalogData.catalog; const inst = new Set(catalogData.installed || []);
      return c.models.filter((m) => {
        const isInst = (m.tags || []).some((t) => inst.has(m.name + ':' + t)) || inst.has(m.name) || inst.has(m.name + ':latest');
        if (storeFilter.installed === 'yes' && !isInst) return false;
        if (storeFilter.installed === 'no' && isInst) return false;
        if (storeFilter.cap !== 'all' && !(m.capabilities || []).includes(storeFilter.cap)) return false;
        const vs = Object.values(m.variants || {});
        if (storeFilter.fit === 'unread' && vs.length) return false;
        if (storeFilter.fit !== 'all' && storeFilter.fit !== 'unread' && !vs.some((v) => v.fit && v.fit.verdict === storeFilter.fit)) return false;
        if (storeSearch && storeSearch.active()) return !!storeSearch.test([m.name, m.description, (m.capabilities || []).join(' '), (m.tags || []).map((t) => m.name + ':' + t).join(' ')].join(' '));
        return true;
      });
    }
    function renderModels(panel) {
      const ul = panel.querySelector('[data-models]'); if (!ul) return;
      const rows = modelRows(); const per = 40; const pages = Math.max(1, Math.ceil(rows.length / per)); storePage = Math.min(storePage, pages - 1);
      const inst = new Set(catalogData.installed || []);
      ul.innerHTML = rows.length ? rows.slice(storePage * per, storePage * per + per).map((m) => {
        const open = openModel === m.name; const vs = m.variants || {};
        const tagRows = open ? (m.tags || []).map((t) => { const v = vs[t]; const ref = m.name + ':' + t; const installed = inst.has(ref) || (t === 'latest' && inst.has(m.name)); return `<tr><th scope="row">${esc(t)}</th><td>${v && !v.error ? fmtBytes(v.download) : v ? 'not read' : '—'}</td><td>${esc(v && v.parameterSize || '—')}</td><td>${esc(v && v.quantization || '—')}</td><td>${v && v.fit ? `<details><summary>${fitPill(v.fit.verdict)}</summary><ul class="sys-meta">${v.fit.evidence.concat(v.fit.assumptions).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></details>` : v && v.error ? esc(v.error) : 'Read the tags first'}</td><td>${installed ? '<span class="pill lime">Installed</span>' : `<button type="button" class="btn sm" data-addref="${esc(ref)}" data-size="${v && v.download || ''}">Add to batch</button>`}</td></tr>`; }).join('') : '';
        return `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(m.name)}</h4>${(m.capabilities || []).map((x) => `<span class="pill">${esc(x)}</span>`).join('')}<span class="sys-meta">${(m.tags || []).length} tags</span><button type="button" class="btn sm" data-open="${esc(m.name)}" aria-expanded="${open}">${open ? 'Hide tags' : 'Show tags'}</button></div><p class="sys-meta">${esc(m.description || '')}</p>${m.tagsError ? `<p class="warn">${esc(m.tagsError)}</p>` : ''}
          ${open ? `<div class="sys-row"><button type="button" class="btn sm" data-readvar="${esc(m.name)}">${Object.keys(vs).length ? 'Read sizes and metadata again' : 'Read every tag\'s size and metadata'}</button><span class="sys-meta">${m.variantsReadAt ? 'Read ' + ago(Date.now() - Date.parse(m.variantsReadAt)) + ' ago.' : 'Sizes, parameters and quantization come from each tag\'s manifest and config; nothing is guessed from a name.'}</span></div><div class="sys-scroll"><table class="sys-table"><thead><tr><th scope="col">Tag</th><th scope="col">Download</th><th scope="col">Parameters</th><th scope="col">Quantization</th><th scope="col">Fit on this computer</th><th scope="col"></th></tr></thead><tbody>${tagRows}</tbody></table></div>` : ''}</li>`;
      }).join('') : '<li class="sys-meta">Nothing matches. Clear the search or the filters.</li>';
      const pg = panel.querySelector('[data-pager]');
      pg.innerHTML = `<span class="sys-meta">${rows.length} of ${catalogData.catalog.modelCount} models</span>${pages > 1 ? `<button type="button" class="btn sm" data-pg="-1" ${storePage ? '' : 'disabled'}>Previous</button><span class="sys-meta">Page ${storePage + 1} of ${pages}</span><button type="button" class="btn sm" data-pg="1" ${storePage < pages - 1 ? '' : 'disabled'}>Next</button>` : ''}`;
    }
    function wireStore(panel) {
      panel.onchange = (e) => { const f = e.target.closest('[data-sf]'); if (f) { storeFilter[f.dataset.sf] = f.value; storePage = 0; renderModels(panel); } };
      panel.onclick = async (e) => {
        const a = e.target.closest('[data-act],[data-open],[data-readvar],[data-addref],[data-pg]'); if (!a) return;
        if (a.dataset.pg) { storePage += Number(a.dataset.pg); return renderModels(panel); }
        if (a.dataset.open) { openModel = openModel === a.dataset.open ? null : a.dataset.open; return renderModels(panel); }
        if (a.dataset.readvar) { a.disabled = true; a.textContent = 'Reading...'; const r = await api.variants(a.dataset.readvar); if (!r.ok) ctx.toast(r.error, 'error'); await loadCatalog(); return renderModels(panel); }
        if (a.dataset.addref) {
          const ref = a.dataset.addref; if (queue.some((q) => q.name === ref && q.state === 'waiting')) return ctx.toast('That model is already in the batch.');
          queue.push({ key: ref + '-' + Date.now(), name: ref, state: 'waiting', completed: 0, total: Number(a.dataset.size) || 0, status: a.dataset.size ? 'About ' + fmtBytes(Number(a.dataset.size)) + ' to download' : '' }); saveQueue();
          return ctx.toast(ref + ' is in the batch. Start it from Pull.');
        }
        if (a.dataset.act === 'catalogData-cancel') { await api.catalogCancel(); return; }
        if (a.dataset.act === 'catalogData-refresh') {
          refreshing = { done: 0, total: 0 }; drawStore(panel);
          const r = await api.catalogRefresh(); refreshing = null;
          if (!r.ok) { await loadCatalog(); await drawStore(panel); const er = panel.querySelector('[data-caterr]'); er.hidden = false; er.textContent = r.error + (r.kept ? ' The last verified catalogue is shown.' : ''); return; }
          ctx.toast(`${r.modelCount} models and ${r.tagCount} tags read${r.complete ? '' : '; some tags could not be read'}.`);
          await loadCatalog(); return drawStore(panel);
        }
      };
    }

    // ---- Hardware and profiles ----
    async function drawMore(panel) {
      panel.onclick = null;
      panel.innerHTML = '<p class="sys-meta">Reading this computer\'s graphics hardware...</p>';
      const g = api.gpu ? await api.gpu(false) : { ok: false, error: 'The hardware bridge is not connected.' };
      if (tabs.current !== 'more') return;
      const gpu = g.ok ? g.gpu : null;
      panel.innerHTML = `<section class="card"><h3>Graphics hardware</h3>${gpu && gpu.gpus.length ? `<ul class="sys-list">${gpu.gpus.map((x) => `<li class="sys-item"><h4>${esc(x.name)}</h4><p class="sys-meta">${fmtBytes(x.vram)} of graphics memory${x.used ? ', ' + fmtBytes(x.used) + ' in use' : ''} · ${esc(x.backend || 'backend not known')}${x.driver ? ' · driver ' + esc(x.driver) : ''} · read from ${esc(x.source)}</p></li>`).join('')}</ul><p class="sys-meta">Fit verdicts use the largest: ${fmtBytes(gpu.vram)}.</p>` : `<p class="warn">No graphics memory was detected, so fit verdicts assume the model runs from system memory and never say Runs well.</p>`}${gpu && gpu.notes.length ? `<details><summary>What was checked</summary><ul class="sys-meta">${gpu.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}${g.ok ? '' : `<p class="errbox">${esc(g.error)}</p>`}<div class="sys-row"><button type="button" class="btn" data-act="gpu-again">Check the hardware again</button></div></section>
        ${S.unavailable('Installer for other systems (not built yet)', 'On Windows, Ollama installs from the status card in six checked steps. On macOS and Linux this release opens the official download page instead.')}
        <section class="card" data-profiles><h3>Local harness profiles</h3><p class="sys-meta">Start another program against a local model. This is the app's own launcher, not something Ollama does: each profile is a program, an argument list where only {model} and {host} are filled in, a folder and named environment variables. There is never a shell or a command string, and scripts or batch files cannot be a profile's program. Before every change and launch the app takes a snapshot; a launch that fails is rolled back.</p><div data-prof>Reading profiles...</div></section>`;
      panel.onclick = async (e) => { if (e.target.closest('[data-act="gpu-again"]')) { await api.gpu(true); catalogData = null; drawMore(panel); } };
      if (api.profiles) drawProfiles(panel.querySelector('[data-prof]'));
    }
    let profEdit = null, profResult = {};
    async function drawProfiles(box) {
      const r = await api.profiles(); if (!box.isConnected) return;
      if (!r.ok) { box.innerHTML = `<p class="errbox">${esc(r.error)}</p>`; return; }
      const names = models.map((m) => m.name);
      const modelSel = (pid, last) => `<select data-pmodel="${esc(pid)}" aria-label="Model">${names.length ? names.map((n) => `<option${n === last ? ' selected' : ''}>${esc(n)}</option>`).join('') : '<option value="">No models installed</option>'}</select>`;
      const editor = profEdit ? `<div class="card" data-peditor><h4>${profEdit.builtin ? 'Set up: ' + esc(r.builtin.find((b) => b.id === profEdit.builtin).name) : 'Register a program'}</h4>
        <label>Name <input data-pf="name" data-not-path value="${esc(profEdit.name || '')}"></label>
        ${profEdit.builtin ? '' : `<div class="sys-row"><span class="sys-meta grow">${profEdit.exe ? esc(profEdit.exe) : 'No program chosen'}</span><button type="button" class="btn sm" data-act="pick-exe">Browse for the program</button></div>
        <p class="sys-meta">Arguments, one per box. Use {model} for the chosen model and {host} for ${esc('http://127.0.0.1:11434')}.</p>${(profEdit.args || []).map((a, i) => `<div class="sys-row"><input data-parg="${i}" value="${esc(a)}" aria-label="Argument ${i + 1}"><button type="button" class="btn sm" data-argdel="${i}">Remove</button></div>`).join('')}<button type="button" class="btn sm" data-act="arg-add">Add an argument</button>
        <p class="sys-meta">Environment variables</p>${(profEdit.env || []).map((v, i) => `<div class="sys-row"><input data-penv="${i}" data-p="key" value="${esc(v.key)}" aria-label="Variable name" placeholder="NAME"><input data-penv="${i}" data-p="${v.secret ? 'secretValue' : 'value'}" ${v.secret ? 'type="password" autocomplete="off"' : ''} value="${v.secret ? '' : esc(v.value || '')}" aria-label="Value" placeholder="${v.secret ? (v.set ? 'Sealed · type to replace' : 'Kept in the credential store') : ''}"><label class="sys-meta"><input type="checkbox" data-penv="${i}" data-p="secret" ${v.secret ? 'checked' : ''}> Secret</label><button type="button" class="btn sm" data-envdel="${i}">Remove</button></div>`).join('')}<button type="button" class="btn sm" data-act="env-add">Add a variable</button>`}
        <div class="sys-row"><span class="sys-meta grow">${profEdit.cwd ? 'Folder: ' + esc(profEdit.cwd) : profEdit.needsFolder ? 'This program needs a folder.' : 'No folder: it starts in the app\'s own folder.'}</span><button type="button" class="btn sm" data-act="pick-folder">Browse for the folder</button></div>
        <p class="errbox" data-perr hidden></p><div class="sys-row"><button type="button" class="btn primary" data-act="prof-save">Save the profile</button><button type="button" class="btn" data-act="prof-cancel">Cancel</button></div></div>` : '';
      box.innerHTML = `<p class="sys-meta"><strong>Built-in profiles</strong></p><ul class="sys-list">${r.builtin.map((b) => `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(b.name)}</h4><button type="button" class="btn sm" data-setup="${esc(b.id)}">Set up</button></div><p class="sys-meta">${esc(b.about)} Program: <code>${esc(b.exe)}</code>, arguments: <code>${esc(b.args.join(' ') || '(none)')}</code>.</p></li>`).join('')}</ul>
        <div class="sys-row"><button type="button" class="btn" data-act="prof-new">Register a program</button></div>${editor}
        <p class="sys-meta"><strong>Your profiles</strong></p><ul class="sys-list">${r.profiles.length ? r.profiles.map((p) => { const res = profResult[p.id]; return `<li class="sys-item"><div class="sys-row"><h4 class="grow">${esc(p.name)}</h4>${modelSel(p.id, p.lastModel)}<button type="button" class="btn sm" data-pre="${esc(p.id)}">Check before launch</button><button type="button" class="btn sm primary" data-launch="${esc(p.id)}" ${res && res.preflight && res.preflight.ok ? '' : 'disabled'}>Launch</button><button type="button" class="btn sm" data-pdel="${esc(p.id)}">Delete…</button></div>
          <p class="sys-meta"><code>${esc(p.exe)}</code> ${esc(p.args.join(' '))}${p.cwd ? ' · in ' + esc(p.cwd) : ''}${p.lastLaunch ? ' · last launched ' + esc(new Date(p.lastLaunch).toLocaleString()) : ''}</p>
          ${res && res.preflight ? `<div class="${res.preflight.ok ? 'note' : 'warn'}">${res.preflight.ok ? 'Ready to launch.' : 'Blocked:'}<ul>${res.preflight.blockers.concat(res.preflight.notes).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${res.preflight.preview ? `<pre class="sys-pre">${esc([res.preflight.preview.exe].concat(res.preflight.preview.args).join(' '))}\nfolder: ${esc(res.preflight.preview.cwd)}\n${res.preflight.preview.env.map((v) => v.key + '=' + v.value).join('\n')}\nfit: ${esc(res.preflight.preview.fit)}</pre>` : ''}</div>` : ''}
          ${res && res.launch ? `<p class="${res.launch.launched ? 'note' : 'errbox'}" role="status">${res.launch.launched ? `Started (process ${res.launch.pid}) and still running after ${res.launch.readyAfterMs / 1000} s.` : esc(res.launch.error || (res.launch.blockers || []).join(' ')) + (res.launch.rolledBack ? ' The profile was rolled back to the snapshot taken before the launch.' : '')}</p>` : ''}</li>`; }).join('') : '<li class="sys-meta">No profiles yet. Set up a built-in one or register a program.</li>'}</ul>
        <details><summary>Snapshots (${r.snapshots.length})</summary><ul class="sys-list">${r.snapshots.map((x) => `<li class="sys-item"><div class="sys-row"><span class="grow">${esc(new Date(x.at).toLocaleString())} · ${esc(x.reason)} · ${x.count} profile${x.count === 1 ? '' : 's'}</span><button type="button" class="btn sm" data-restore="${esc(x.id)}">Restore</button></div></li>`).join('') || '<li class="sys-meta">No snapshots yet.</li>'}</ul></details>
        ${r.vault ? '' : '<p class="warn">The operating-system credential store is not available, so secret variables cannot be kept.</p>'}`;
      box.oninput = (e) => {
        const t = e.target; if (!profEdit) return;
        if (t.dataset.pf) profEdit[t.dataset.pf] = t.value;
        if (t.dataset.parg != null) profEdit.args[Number(t.dataset.parg)] = t.value;
        if (t.dataset.penv != null && t.type !== 'checkbox') profEdit.env[Number(t.dataset.penv)][t.dataset.p] = t.value;
      };
      box.onchange = (e) => { const t = e.target; if (profEdit && t.dataset.penv != null && t.type === 'checkbox') { profEdit.env[Number(t.dataset.penv)].secret = t.checked; drawProfiles(box); } };
      box.onclick = async (e) => {
        const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
        const err = (m) => { const x = box.querySelector('[data-perr]'); if (x) { x.hidden = false; x.textContent = m; } else ctx.toast(m, 'error'); };
        if (d.setup) { const t = r.builtin.find((x) => x.id === d.setup); profEdit = { builtin: t.id, name: t.name, needsFolder: t.needsFolder, cwd: '' }; return drawProfiles(box); }
        if (d.act === 'prof-new') { profEdit = { name: '', exe: '', args: ['{model}'], env: [], cwd: '' }; return drawProfiles(box); }
        if (d.act === 'prof-cancel') { profEdit = null; return drawProfiles(box); }
        if (d.act === 'arg-add') { profEdit.args.push(''); return drawProfiles(box); }
        if (d.argdel != null) { profEdit.args.splice(Number(d.argdel), 1); return drawProfiles(box); }
        if (d.act === 'env-add') { profEdit.env.push({ key: '', value: '' }); return drawProfiles(box); }
        if (d.envdel != null) { profEdit.env.splice(Number(d.envdel), 1); return drawProfiles(box); }
        if (d.act === 'pick-exe' || d.act === 'pick-folder') { const x = await api.pick(d.act === 'pick-exe' ? 'file' : 'folder'); if (!x.ok) return err(x.error); if (!x.cancelled) { profEdit[d.act === 'pick-exe' ? 'exe' : 'cwd'] = x.path; drawProfiles(box); } return; }
        if (d.act === 'prof-save') { const x = await api.profileSave(profEdit); if (!x.ok) return err(x.error); profEdit = null; ctx.toast('Profile saved; a snapshot was taken first.'); return drawProfiles(box); }
        const sel = (pid) => box.querySelector(`[data-pmodel="${CSS.escape(pid)}"]`);
        if (d.pre) { const x = await api.preflight({ id: d.pre, model: sel(d.pre).value }); profResult[d.pre] = { preflight: x.ok ? x.result : { ok: false, blockers: [x.error], notes: [] } }; return drawProfiles(box); }
        if (d.launch) { b.disabled = true; b.textContent = 'Starting...'; const x = await api.launch({ id: d.launch, model: sel(d.launch).value }); profResult[d.launch] = Object.assign({}, profResult[d.launch], { launch: x.ok ? x : { launched: false, error: x.error } }); return drawProfiles(box); }
        if (d.pdel) { const p = r.profiles.find((x) => x.id === d.pdel); const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Delete profile ' + p.name, affected: 'The profile is removed; a snapshot is taken first, so Restore can bring it back. The program itself is not touched.', anchor: b }) : false; if (!ok) return; await api.profileDelete(d.pdel); return drawProfiles(box); }
        if (d.restore) { const x = await api.profileRestore(d.restore); ctx.toast(x.ok ? 'Restored; the state before was kept as a snapshot too.' : x.error, x.ok ? undefined : 'error'); return drawProfiles(box); }
      };
    }

    offEvent = api.onEvent((d) => {
      if (!d) return;
      if (d.kind === 'install' && inst && d.id === inst.id) {
        if (d.type === 'phase') { inst.phases[d.phase] = { state: d.state, detail: d.detail || '', error: d.error || '' }; if (d.total) inst.total = d.total; if (d.state === 'running') inst.current = d.phase; }
        else if (d.type === 'progress') { inst.completed = d.completed; inst.total = d.total || inst.total; }
        else {
          inst.end = d.type === 'done' ? 'done' : d.type === 'cancelled' ? 'cancelled' : 'error'; inst.error = d.error || '';
          if (inst.end !== 'done' && inst.current && (!inst.phases[inst.current] || inst.phases[inst.current].state === 'running')) { inst.phases[inst.current] = { state: inst.end === 'cancelled' ? 'waiting' : 'failed', error: d.error || '' }; inst.failedAt = inst.current; }
          ctx.notify({ kind: inst.end === 'done' ? 'success' : 'error', title: inst.end === 'done' ? 'Ollama installed' : inst.end === 'cancelled' ? 'Ollama install cancelled' : 'Ollama install stopped', body: inst.end === 'done' ? 'Ollama ' + (d.version || '') + ' is running on 127.0.0.1:11434.' : (d.error || '') });
          if (inst.end === 'done') { refresh(); return; }
        }
        if (status && !status.installed) renderStatus();
        return;
      }
      if (d.kind === 'catalog' && refreshing) { refreshing.done = d.done; refreshing.total = d.total; const st = tabs.current === 'store' && tabs.panel.querySelector('[role="status"]'); if (st) st.textContent = `Reading tags: ${d.done} of ${d.total} models`; return; }
      if (d.kind === 'pull') {
        const p = pulls.get(d.id); if (!p) return;
        const q = p.q;
        if (d.type === 'progress') { q.status = d.status; if (d.total) { q.total = d.total; q.completed = d.completed; } }
        else { q.state = d.type === 'done' ? 'pulled' : d.type === 'cancelled' ? 'cancelled' : 'failed'; q.error = d.error || ''; pulls.delete(d.id); saveQueue(); if (d.type === 'done') ctx.notify({ kind: 'success', title: 'Model pulled', body: q.name + ' is ready.' }); p.next(); if (d.type === 'done') refresh(); }
        if (tabs.current === 'pull') renderQueue(tabs.panel);
      }
      if (d.kind === 'chat' && chatJob && d.id === chatJob.id) {
        const j = chatJob;
        if (d.type === 'token') { j.reply.content += d.content; const last = j.main.isConnected && j.main.querySelector('[data-msgs] .sys-msg.assistant:last-child [data-c]'); if (last) { last.textContent = j.reply.content; const box = j.main.querySelector('[data-msgs]'); box.scrollTop = box.scrollHeight; } return; }
        else if (d.type === 'stats') { if (d.evalCount && d.evalDuration) j.reply.stats = `${d.evalCount} tokens at ${(d.evalCount / (d.evalDuration / 1e9)).toFixed(1)} per second`; }
        else { if (d.type !== 'done') j.reply.stats = d.type === 'cancelled' ? 'Stopped before the end.' : 'Failed: ' + d.error; chatJob = null; saveChats(); }
        if (tabs.current === 'chat' && j.main.isConnected) drawChatMain(j.main, j.chat);
      }
    }) || null;

    tabs.select('installed');
    refresh();
    return () => { if (typeof offEvent === 'function') offEvent(); };
  }

  let cleanup = null;
  window.MVLTools.register({ id: 'ollama-suite', title: 'Ollama models', group: 'System', summary: 'Local models: install state, the Model Store with every tag and hardware fit, batch pull, chat and unload', mount(el, ctx) { cleanup = mount(el, ctx); }, unmount() { if (typeof cleanup === 'function') cleanup(); cleanup = null; } });
})();
