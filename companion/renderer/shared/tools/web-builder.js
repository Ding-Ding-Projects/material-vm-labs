'use strict';
// Web app builder studio: the screen. Element palette, page canvas, layers tree and inspector, with
// undo and redo, breakpoints, pages, tokens, data, the generated source and exports. The engine is
// web-builder-core.js; this page keeps projects in this window's storage and never touches the
// network, files or processes. Built from the WebAppBuilder board on the design canvas.
(function () {
  if (!window.MVLTools || !window.MVLWebBuilderCore) return;
  const C = window.MVLWebBuilderCore;
  const esc = C.esc;
  const toast = (t, kind) => { if (window.MVL && window.MVL.toast) window.MVL.toast(t, kind); };
  const sfx = (n) => { if (window.MVLNotify && window.MVLNotify.cue) window.MVLNotify.cue(n); };

  const INDEX = 'mvl.webBuilder.index.v1';
  const KEY = (id) => 'mvl.webBuilder.project.v1.' + id;
  const VKEY = (id) => 'mvl.webBuilder.versions.v1.' + id;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch { /* per-window */ } },
  };
  const LAYOUT = [['display', 'Display', ['', 'block', 'flex', 'grid', 'inline-block', 'none']], ['flex-direction', 'Direction', ['', 'row', 'column']], ['flex-wrap', 'Wrap', ['', 'wrap', 'nowrap']], ['justify-content', 'Justify', ['', 'flex-start', 'center', 'flex-end', 'space-between', 'space-around']], ['align-items', 'Align', ['', 'stretch', 'flex-start', 'center', 'flex-end']], ['gap', 'Gap'], ['grid-template-columns', 'Grid columns'], ['width', 'Width'], ['max-width', 'Max width'], ['min-height', 'Min height'], ['margin', 'Margin'], ['padding', 'Padding'], ['position', 'Position', ['', 'static', 'relative', 'sticky', 'absolute']], ['overflow', 'Overflow', ['', 'visible', 'hidden', 'auto']], ['order', 'Order']];
  const STYLE = [['font-family', 'Font'], ['font-size', 'Text size'], ['font-weight', 'Weight', ['', '400', '500', '600', '700', '800']], ['line-height', 'Line height'], ['text-align', 'Text align', ['', 'left', 'center', 'right']], ['color', 'Text colour', 'color'], ['background', 'Background', 'color'], ['border', 'Border'], ['border-radius', 'Corner radius'], ['box-shadow', 'Shadow'], ['opacity', 'Opacity']];
  const STATE_PROPS = [['color', 'Text colour', 'color'], ['background', 'Background', 'color'], ['border', 'Border'], ['box-shadow', 'Shadow'], ['transform', 'Transform']];
  const GROUPS = ['Content', 'Layout', 'Style', 'States', 'Responsive', 'Data', 'Actions', 'Accessibility', 'Advanced'];

  function mount(root) {
    root.classList.add('wbs-root');
    root.innerHTML = `
<p class="small">Build a web app by dragging elements onto the page. Every element has an inspector with all of its settings; the result is a plain project with its own Dockerfile and Compose file.</p>
<div class="wbs-bar" role="toolbar" aria-label="Builder">
  <label class="wbs-f"><span>Project</span><select data-x="projects" aria-label="Project"></select></label>
  <button type="button" class="btn" data-a="new">New project</button>
  <label class="wbs-f"><span>Page</span><select data-x="page" aria-label="Page"></select></label>
  <button type="button" class="btn" data-a="add-page">Add a page</button>
  <span class="wbs-grow"></span>
  <div class="wbs-seg" role="radiogroup" aria-label="Breakpoint" data-x="bps"></div>
  <button type="button" class="iconbtn" data-a="undo" aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)">↶</button>
  <button type="button" class="iconbtn" data-a="redo" aria-label="Redo (Ctrl+Y)" title="Redo (Ctrl+Y)">↷</button>
  <button type="button" class="btn" data-a="preview">Preview</button>
  <button type="button" class="btn" data-a="code">Generated source</button>
  <button type="button" class="btn" data-a="manager">All projects</button>
  <button type="button" class="btn" data-a="savever">Save a version</button>
  <button type="button" class="btn" data-a="versions">Versions</button>
  <button type="button" class="btn filled" data-a="deploy">Deploy</button>
  <button type="button" class="btn" data-a="export">Download the project</button>
  <button type="button" class="btn" data-a="export-file">Save the project file</button>
  <button type="button" class="btn" data-a="import">Open a project file</button>
  <input type="file" accept=".json,application/json" data-x="file" hidden>
</div>
<div class="wbs-cols">
  <aside class="wbs-side" aria-label="Elements and layers">
    <section class="wbs-card"><p class="wbs-h">Elements</p><div data-x="search"></div><div data-x="palette" class="wbs-palette"></div></section>
    <section class="wbs-card"><p class="wbs-h">Layers</p><div data-x="layers" role="tree" aria-label="Layers" class="wbs-layers"></div></section>
    <section class="wbs-card"><p class="wbs-h">History</p><ol data-x="history" class="wbs-history"></ol></section>
  </aside>
  <section class="wbs-main" aria-label="Page canvas">
    <div class="wbs-stage" data-x="stage"><div class="wbs-canvas" data-x="canvas" tabindex="0" aria-label="Page canvas: select an element, then use the inspector"></div></div>
    <p class="small" data-x="status" role="status" aria-live="polite"></p>
  </section>
  <aside class="wbs-insp" aria-label="Inspector">
    <section class="wbs-card"><p class="wbs-h" data-x="insp-title">Inspector</p><div class="wbs-tabs" role="tablist" data-x="groups"></div><div data-x="insp"></div></section>
    <section class="wbs-card"><p class="wbs-h">Theme</p><div data-x="tokens"></div></section>
  </aside>
</div>
<div class="wbs-over" data-x="over" hidden></div>`;
    const $ = (s) => root.querySelector(`[data-x="${s}"]`);
    const shadow = $('canvas').attachShadow({ mode: 'open' });
    const S = { id: null, project: null, page: null, sel: null, bp: 'base', group: 'Content', state: 'hover', history: new C.History(200) };

    // ---------- projects ----------
    const index = () => store.get(INDEX, []);
    function save() {
      S.project.saved = new Date().toISOString();
      if (!store.set(KEY(S.id), S.project)) { toast('Could not save: this window\'s storage is full. Save the project file instead.', 'error'); return; }
      const idx = index().filter((x) => x.id !== S.id); idx.unshift({ id: S.id, name: S.project.name, saved: S.project.saved }); store.set(INDEX, idx.slice(0, 50));
      if (S.managerOpen) drawManager();
    }
    function open(id) {
      const p = store.get(KEY(id), null);
      if (!p || C.validateProject(p).length) { toast('That project could not be opened: ' + (p ? C.validateProject(p)[0] : 'it is missing'), 'error'); return false; }
      S.id = id; S.project = p; S.page = p.pages[0].id; S.sel = null; S.history = new C.History(200); store.set('mvl.webBuilder.last', id); drawAll(); return true;
    }
    function create(name, preset) { const id = 'p' + Date.now().toString(36); S.id = id; S.project = C.createProject(name, preset); S.page = S.project.pages[0].id; S.sel = null; S.history = new C.History(200); save(); drawAll(); }
    const page = () => S.project.pages.find((p) => p.id === S.page) || S.project.pages[0];
    // Every change goes through here: record, apply, save, redraw.
    function change(what, fn) {
      const before = JSON.stringify(S.project);
      try { const r = fn(); if (JSON.stringify(S.project) === before) { drawAll(); return r; } S.history.past.push({ what, snap: before }); S.history.future = []; if (S.history.past.length > 200) S.history.past.shift(); save(); drawAll(); return r; }
      catch (e) { S.project = JSON.parse(before); toast(e.message, 'error'); return null; }
    }
    function undo() { const r = S.history.undo(S.project); if (!r) return toast('Nothing to undo.'); S.project = r.project; save(); drawAll(); sfx('undo'); say('Undid: ' + r.what); }
    function redo() { const r = S.history.redo(S.project); if (!r) return toast('Nothing to redo.'); S.project = r.project; save(); drawAll(); say('Redid: ' + r.what); }
    const say = (t) => { $('status').textContent = t; };

    // ---------- palette ----------
    const search = window.MVL && window.MVL.makeSearch ? window.MVL.makeSearch({ placeholder: 'Search elements', label: 'Search elements', snippetKey: 'web-builder-elements', onChange: () => drawPalette() }) : null;
    if (search) $('search').append(search.el);
    function drawPalette() {
      const match = (d) => !search || !search.active() || !!search.test(d.label + ' ' + d.group + ' ' + d.type);
      $('palette').innerHTML = C.GROUP_ORDER.map((g) => {
        const items = Object.values(C.ELEMENTS).filter((d) => d.group === g && match(d));
        return items.length ? `<p class="wbs-g">${esc(g)}</p><div class="wbs-pgrid">${items.map((d) => `<button type="button" class="wbs-el" draggable="true" data-type="${esc(d.type)}" title="Drag onto the page, or press to add after the selected element"><span class="ms" aria-hidden="true">${esc(d.icon)}</span>${esc(d.label)}</button>`).join('')}</div>` : '';
      }).join('') || '<p class="small">No element matches the search.</p>';
    }

    // ---------- canvas ----------
    const EDITOR_CSS = `:host{display:block}.wb-root{min-height:420px;padding:8px}[data-wb]{cursor:default}[data-wb]:hover{outline:1px dashed color-mix(in srgb,var(--seed) 60%,transparent);outline-offset:2px}
[data-wb][data-sel]{outline:2px solid var(--seed)!important;outline-offset:2px}[data-wb][data-locked]{cursor:not-allowed}
.wbs-ins{position:absolute;height:3px;background:var(--seed);box-shadow:0 0 0 3px color-mix(in srgb,var(--seed) 30%,transparent);pointer-events:none;border-radius:2px}
.wbs-into{outline:3px dashed var(--seed)!important}.wbs-empty-page{display:grid;place-items:center;min-height:380px;border:2px dashed color-mix(in srgb,var(--ink) 25%,transparent);border-radius:16px;text-align:center;padding:24px}`;
    function drawCanvas() {
      const pg = page();
      const body = pg.root.children.length ? C.previewDocument(S.project, pg, true) : `<style>${C.projectCss(S.project, true)}</style><div class="wb-root"><div class="wbs-empty-page" data-root><div><strong>A blank page</strong><p>Drag an element here from the list on the left, or press an element to add it.</p></div></div></div>`;
      shadow.innerHTML = `<style>${EDITOR_CSS}</style>${body}<div class="wbs-ins" hidden></div>`;
      for (const el of shadow.querySelectorAll('[data-wb]')) { if (!el.hasAttribute('data-locked')) el.setAttribute('draggable', 'true'); if (el.dataset.wb === S.sel) el.setAttribute('data-sel', ''); }
      const w = { base: '100%', tablet: '820px', phone: '390px' }[S.bp];
      $('canvas').style.width = w;
    }
    shadow.addEventListener('click', (e) => {
      if (e.target.closest('a, button, summary, input, select, textarea, label')) e.preventDefault();
      const el = e.target.closest('[data-wb]'); select(el ? el.dataset.wb : null);
    });
    shadow.addEventListener('contextmenu', (e) => { const el = e.target.closest('[data-wb]'); if (el) select(el.dataset.wb); });
    shadow.addEventListener('submit', (e) => e.preventDefault(), true);

    // Drag and drop: from the palette (a new element) or from the canvas and layers (a move).
    let drag = null;
    root.addEventListener('dragstart', (e) => { const b = e.target.closest('.wbs-el'); if (b) { drag = { type: b.dataset.type }; e.dataTransfer.setData('text/plain', b.dataset.type); e.dataTransfer.effectAllowed = 'copy'; } const l = e.target.closest('[data-layer]'); if (l) { drag = { id: l.dataset.layer }; e.dataTransfer.setData('text/plain', l.dataset.layer); e.dataTransfer.effectAllowed = 'move'; } });
    shadow.addEventListener('dragstart', (e) => { const el = e.target.closest('[data-wb]'); if (el && !el.hasAttribute('data-locked')) { drag = { id: el.dataset.wb }; e.dataTransfer.setData('text/plain', el.dataset.wb); e.dataTransfer.effectAllowed = 'move'; } });
    function dropTarget(e) {
      const pg = page(); const el = e.target.closest && e.target.closest('[data-wb]');
      if (!el) return { parent: pg.root.id, index: null, mark: null, into: shadow.querySelector('.wb-root') };
      const h = C.find(S.project, el.dataset.wb); if (!h) return null;
      const r = el.getBoundingClientRect(); const y = (e.clientY - r.top) / Math.max(1, r.height);
      if (C.accepts(h.node) && y > 0.25 && y < 0.75) return { parent: h.node.id, index: null, into: el, label: `inside ${C.label(h.node)}` };
      const parent = h.parent || pg.root; const idx = h.index + (y >= 0.5 ? 1 : 0);
      return { parent: parent.id, index: idx, mark: { r, after: y >= 0.5 }, label: `${y >= 0.5 ? 'after' : 'before'} ${C.label(h.node)}` };
    }
    let lastInto = null;
    function clearMarks() { const ins = shadow.querySelector('.wbs-ins'); if (ins) ins.hidden = true; if (lastInto) lastInto.classList.remove('wbs-into'); lastInto = null; }
    shadow.addEventListener('dragover', (e) => {
      if (!drag) return; e.preventDefault(); clearMarks(); const t = dropTarget(e); if (!t) return;
      if (t.mark) { const ins = shadow.querySelector('.wbs-ins'); const host = $('canvas').getBoundingClientRect(); ins.hidden = false; ins.style.left = (t.mark.r.left - host.left) + 'px'; ins.style.width = t.mark.r.width + 'px'; ins.style.top = ((t.mark.after ? t.mark.r.bottom : t.mark.r.top) - host.top - 1) + 'px'; }
      else if (t.into) { t.into.classList.add('wbs-into'); lastInto = t.into; }
      say('Drop ' + (drag.type ? C.ELEMENTS[drag.type].label : 'here') + ' ' + (t.label || 'on the page'));
    });
    shadow.addEventListener('dragleave', (e) => { if (!shadow.contains(e.relatedTarget)) clearMarks(); });
    shadow.addEventListener('drop', (e) => {
      e.preventDefault(); clearMarks(); const t = dropTarget(e); const d = drag; drag = null; if (!t || !d) return;
      if (d.type) { const n = change('Add ' + C.ELEMENTS[d.type].label, () => C.insert(S.project, t.parent, t.index, d.type)); if (n) select(n.id); }
      else if (d.id && d.id !== t.parent) change('Move ' + C.label(C.find(S.project, d.id).node), () => C.move(S.project, d.id, t.parent, t.index));
    });
    root.addEventListener('dragend', () => { drag = null; clearMarks(); });
    $('canvas').style.position = 'relative';

    // ---------- layers ----------
    function drawLayers() {
      const rows = [];
      (function walkL(n, depth) { for (const c of n.children || []) { rows.push(`<button type="button" class="wbs-layer" role="treeitem" aria-level="${depth + 1}" aria-selected="${c.id === S.sel}" data-layer="${esc(c.id)}" draggable="${!c.locked}" style="padding-left:${8 + depth * 14}px"><span class="ms" aria-hidden="true">${esc((C.ELEMENTS[c.type] || {}).icon || 'square')}</span><span class="wbs-ln">${esc(C.label(c))}</span>${c.locked ? '<span class="ms" aria-label="Locked">lock</span>' : ''}${Object.values(c.hidden || {}).some(Boolean) ? '<span class="ms" aria-label="Hidden on a breakpoint">visibility_off</span>' : ''}</button>`); walkL(c, depth + 1); } })(page().root, 0);
      $('layers').innerHTML = rows.join('') || '<p class="small">The page is empty.</p>';
    }
    $('layers').addEventListener('click', (e) => { const l = e.target.closest('[data-layer]'); if (l) select(l.dataset.layer); });
    $('layers').addEventListener('keydown', (e) => { const items = [...$('layers').querySelectorAll('[data-layer]')]; const i = items.indexOf(document.activeElement); if (i < 0) return; const k = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (k && !e.altKey) { e.preventDefault(); const n = items[Math.max(0, Math.min(items.length - 1, i + k))]; n.focus(); select(n.dataset.layer, true); } });
    $('layers').addEventListener('dragover', (e) => { if (drag) e.preventDefault(); });
    $('layers').addEventListener('drop', (e) => {
      e.preventDefault(); const l = e.target.closest('[data-layer]'); const d = drag; drag = null; if (!d) return;
      const pg = page(); let parent = pg.root.id, idx = null;
      if (l) { const h = C.find(S.project, l.dataset.layer); const r = l.getBoundingClientRect(); const after = e.clientY > r.top + r.height / 2; if (C.accepts(h.node) && e.clientX > r.left + 60) parent = h.node.id; else { parent = (h.parent || pg.root).id; idx = h.index + (after ? 1 : 0); } }
      if (d.type) { const n = change('Add ' + C.ELEMENTS[d.type].label, () => C.insert(S.project, parent, idx, d.type)); if (n) select(n.id); }
      else if (d.id !== parent) change('Move ' + C.label(C.find(S.project, d.id).node), () => C.move(S.project, d.id, parent, idx));
    });

    // ---------- selection ----------
    function select(id, keepFocus) {
      S.sel = id && C.find(S.project, id) ? id : null;
      for (const el of shadow.querySelectorAll('[data-sel]')) el.removeAttribute('data-sel');
      if (S.sel) { const el = shadow.querySelector(`[data-wb="${CSS.escape(S.sel)}"]`); if (el) { el.setAttribute('data-sel', ''); el.scrollIntoView({ block: 'nearest' }); } }
      for (const l of $('layers').querySelectorAll('[data-layer]')) l.setAttribute('aria-selected', String(l.dataset.layer === S.sel));
      drawInspector();
      if (!keepFocus && S.sel) say('Selected ' + C.label(C.find(S.project, S.sel).node));
    }
    function addAfterSelection(type) {
      const pg = page(); let parent = pg.root.id, idx = null;
      if (S.sel) { const h = C.find(S.project, S.sel); if (C.accepts(h.node)) parent = h.node.id; else { parent = (h.parent || pg.root).id; idx = h.index + 1; } }
      const n = change('Add ' + C.ELEMENTS[type].label, () => C.insert(S.project, parent, idx, type)); if (n) select(n.id);
    }
    $('palette').addEventListener('click', (e) => { const b = e.target.closest('.wbs-el'); if (b) addAfterSelection(b.dataset.type); });

    // ---------- inspector ----------
    const field = (path, label, value, kind, opts, note) => {
      const id = 'f' + Math.random().toString(36).slice(2, 8);
      let input;
      if (kind === 'longtext' || kind === 'lines') input = `<textarea id="${id}" data-path="${esc(path)}" rows="${kind === 'lines' ? 4 : 3}">${esc(value)}</textarea>`;
      else if (Array.isArray(opts)) input = `<select id="${id}" data-path="${esc(path)}">${opts.map((o) => `<option value="${esc(o)}"${String(value) === o ? ' selected' : ''}>${esc(o || 'Not set')}</option>`).join('')}</select>`;
      else if (kind === 'bool') input = `<input id="${id}" type="checkbox" data-path="${esc(path)}" data-bool${value ? ' checked' : ''}>`;
      else if (kind === 'color') input = `<span class="wbs-color"><input type="color" aria-label="${esc(label)} picker" data-color-for="${id}" value="${/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#000000'}"><input id="${id}" data-path="${esc(path)}" value="${esc(value)}" placeholder="Any CSS colour"></span>`;
      else input = `<input id="${id}" data-path="${esc(path)}" value="${esc(value)}"${kind === 'number' ? ' inputmode="decimal"' : ''}>`;
      return `<div class="wbs-field"><label for="${id}">${esc(label)}${note ? ` <span class="wbs-ov">${esc(note)}</span>` : ''}</label>${input}<button type="button" class="iconbtn" data-reset="${esc(path)}" aria-label="Reset ${esc(label)}" title="Reset">↺</button></div>`;
    };
    function drawInspector() {
      $('groups').innerHTML = GROUPS.map((g) => `<button type="button" role="tab" aria-selected="${g === S.group}" data-igroup="${g}">${g}</button>`).join('');
      const box = $('insp');
      if (!S.sel) { $('insp-title').textContent = 'Inspector · ' + page().name; box.innerHTML = pageInspector(); return; }
      const n = C.find(S.project, S.sel).node; const d = C.ELEMENTS[n.type];
      $('insp-title').textContent = 'Inspector · ' + C.label(n);
      const bp = S.bp; const ov = (k) => (bp !== 'base' && (n.style[bp] || {})[k] != null ? bp : (bp === 'base' && ((n.style.tablet || {})[k] != null || (n.style.phone || {})[k] != null) ? 'changed on smaller screens' : ''));
      const sv = (k) => ((n.style[bp] || {})[k] != null ? n.style[bp][k] : (n.style.base || {})[k] || '');
      let html = '';
      if (S.group === 'Content') html = d.fields.length ? d.fields.map(([k, l, kind, o]) => field('props.' + k, l, n.props[k] == null ? '' : n.props[k], kind, o)).join('') : '<p class="small">This element has no content of its own: drop elements inside it.</p>';
      if (S.group === 'Layout') html = `<p class="small">Editing ${bpName(bp)}.</p>` + LAYOUT.map(([k, l, o]) => field(`style.${bp}.${k}`, l, sv(k), Array.isArray(o) ? 'select' : o, o, ov(k))).join('');
      if (S.group === 'Style') html = `<p class="small">Editing ${bpName(bp)}.</p>` + STYLE.map(([k, l, o]) => field(`style.${bp}.${k}`, l, sv(k), Array.isArray(o) ? 'select' : o, o, ov(k))).join('');
      if (S.group === 'States') html = `<div class="wbs-seg" role="radiogroup" aria-label="State">${C.STATES.map((s) => `<button type="button" role="radio" aria-checked="${s === S.state}" data-state="${s}">${s}</button>`).join('')}</div>` + STATE_PROPS.map(([k, l, o]) => field(`states.${S.state}.${k}`, l, ((n.states || {})[S.state] || {})[k] || '', o)).join('');
      if (S.group === 'Responsive') {
        const rows = ['tablet', 'phone'].map((b) => { const o = n.style[b] || {}; const ks = Object.keys(o); return `<p class="wbs-g">${bpName(b)}</p>${ks.length ? ks.map((k) => `<div class="wbs-field"><span>${esc(k)}</span><code>${esc(o[k])}</code><button type="button" class="iconbtn" data-reset="style.${b}.${esc(k)}" aria-label="Remove the ${esc(k)} override">↺</button></div>`).join('') : '<p class="small">No overrides.</p>'}`; }).join('');
        html = `<p class="small">Pick Tablet or Phone in the toolbar, then change Layout or Style: the values are kept for that width only and marked here.</p>${rows}<p class="wbs-g">Hide on</p>` + C.BREAKPOINTS.map(([b, l]) => field('hidden.' + b, l, !!(n.hidden || {})[b], 'bool')).join('');
      }
      if (S.group === 'Data') {
        const cols = (S.project.data || []).map((c) => c.name);
        html = field('bind.collection', 'Collection', (n.bind || {}).collection || '', 'select', [''].concat(cols)) + field('bind.field', 'Field (or count)', (n.bind || {}).field || '') + '<p class="small">A bound heading or text shows the field of the first item, or the number of items for count; a bound list shows one item per row. Collections are edited with the page selected.</p>';
      }
      if (S.group === 'Actions') {
        html = (n.actions || []).map((a, i) => `<div class="wbs-act"><select data-act-do="${i}" aria-label="Action ${i + 1}">${C.ACTIONS.map((x) => `<option${x === a.do ? ' selected' : ''}>${x}</option>`).join('')}</select><input data-act-target="${i}" value="${esc(a.target || '')}" aria-label="Target of action ${i + 1}" placeholder="Address, selector or message"><button type="button" class="iconbtn" data-act-del="${i}" aria-label="Remove action ${i + 1}">✕</button></div>`).join('') + '<button type="button" class="btn" data-a="act-add">Add an action on click</button><p class="small">navigate and open take an address; show, hide, toggle, scroll-to and submit take a CSS selector; toast takes a message; call-api takes an address.</p>';
      }
      if (S.group === 'Accessibility') html = field('a11y.role', 'Role', (n.a11y || {}).role || '', 'select', C.ROLES) + field('a11y.label', 'Name read aloud', (n.a11y || {}).label || '') + field('a11y.tabindex', 'Tab order (number)', (n.a11y || {}).tabindex || '') + (n.type === 'image' ? '<p class="small">Images also need alternative text in Content.</p>' : '');
      if (S.group === 'Advanced') html = field('adv.name', 'Layer name', (n.adv || {}).name || '') + field('adv.htmlId', 'HTML id', (n.adv || {}).htmlId || '') + field('adv.classes', 'Classes', (n.adv || {}).classes || '') + field('adv.css', 'Custom CSS (declarations)', (n.adv || {}).css || '', 'longtext') + field('adv.attrsText', 'Data attributes (data-name=value, one per line)', Object.entries((n.adv || {}).attrs || {}).map(([k, v]) => `${k}=${v}`).join('\n'), 'lines') + field('locked', 'Locked', !!n.locked, 'bool');
      box.innerHTML = `<div role="tabpanel" aria-label="${esc(S.group)}">${html}</div><div class="wbs-actions"><button type="button" class="btn" data-a="dup">Duplicate</button><button type="button" class="btn" data-a="up">Move up</button><button type="button" class="btn" data-a="down">Move down</button><button type="button" class="btn" data-a="del">Delete</button></div>`;
    }
    const bpName = (b) => ({ base: 'Desktop and every width', tablet: 'Tablet (900 px and narrower)', phone: 'Phone (560 px and narrower)' }[b]);
    function pageInspector() {
      const pg = page();
      return `<p class="small">Select an element on the canvas or in Layers to edit it. These are the page's own settings.</p>
${field('page.name', 'Page name', pg.name)}${field('page.route', 'Route', pg.route)}${field('page.title', 'Title in the browser tab', pg.title || '')}${field('page.description', 'Search description', pg.description || '', 'longtext')}
<p class="wbs-g">Collections</p>${(S.project.data || []).map((c, i) => `<div class="wbs-coll"><input data-coll-name="${i}" value="${esc(c.name)}" aria-label="Collection name"><select data-coll-kind="${i}" aria-label="Kind"><option value="json"${c.kind === 'json' ? ' selected' : ''}>JSON</option><option value="rest"${c.kind === 'rest' ? ' selected' : ''}>REST address</option></select>${c.kind === 'rest' ? `<input data-coll-url="${i}" value="${esc(c.url || '')}" aria-label="Address" placeholder="/api/items">` : `<textarea data-coll-json="${i}" rows="4" aria-label="JSON items">${esc(JSON.stringify(c.value || [], null, 1))}</textarea>`}<button type="button" class="iconbtn" data-coll-del="${i}" aria-label="Remove ${esc(c.name)}">✕</button></div>`).join('')}
<button type="button" class="btn" data-a="coll-add">Add a collection</button>${S.project.pages.length > 1 ? '<div class="wbs-actions"><button type="button" class="btn" data-a="del-page">Remove this page</button></div>' : ''}`;
    }
    function applyField(el) {
      const path = el.dataset.path; if (!path) return;
      const val = el.dataset.bool != null ? el.checked : el.value;
      if (path.startsWith('page.')) { const k = path.slice(5); if (k === 'route' && !/^\/[a-z0-9/-]*$/.test(val)) { toast('A route is a plain path like /about', 'error'); return; } if (k === 'route' && S.project.pages.some((p) => p.id !== S.page && p.route === val)) { toast('Another page already uses ' + val, 'error'); return; } change('Change the page ' + k, () => { page()[k] = val; }); return; }
      if (path === 'adv.attrsText') { const o = {}; for (const l of String(val).split('\n')) { const m = /^(data-[a-z0-9-]{1,40})=(.*)$/.exec(l.trim()); if (m) o[m[1]] = m[2]; } change('Change data attributes', () => C.setValue(S.project, S.sel, 'adv.attrs', Object.keys(o).length ? o : '')); return; }
      if (path.startsWith('style.') && val !== '' && !C.safeCssValue(val)) { toast('That value cannot be used: it may not contain ; { } < > @, url( or comments.', 'error'); return; }
      change('Change ' + path.split('.').pop(), () => C.setValue(S.project, S.sel, path, val === false ? '' : val));
    }
    $('insp').addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.colorFor) { const f = root.querySelector('#' + t.dataset.colorFor); f.value = t.value; applyField(f); return; }
      if (t.dataset.actDo != null || t.dataset.actTarget != null) { const i = Number(t.dataset.actDo ?? t.dataset.actTarget); change('Change an action', () => { const n = C.find(S.project, S.sel).node; n.actions[i] = Object.assign({}, n.actions[i], t.dataset.actDo != null ? { do: t.value } : { target: t.value }); }); return; }
      if (t.dataset.collName != null) { const i = +t.dataset.collName; if (!/^[a-z][a-z0-9_-]{0,30}$/i.test(t.value)) { toast('A collection name is letters, numbers, - and _', 'error'); return; } change('Rename a collection', () => { S.project.data[i].name = t.value; }); return; }
      if (t.dataset.collKind != null) { const i = +t.dataset.collKind; change('Change a collection', () => { const c = S.project.data[i]; c.kind = t.value; if (t.value === 'rest') { c.url = c.url || '/api/items'; delete c.value; } else { c.value = c.value || []; delete c.url; } }); return; }
      if (t.dataset.collUrl != null) { change('Change a collection address', () => { S.project.data[+t.dataset.collUrl].url = t.value; }); return; }
      if (t.dataset.collJson != null) { let v; try { v = JSON.parse(t.value); if (!Array.isArray(v)) throw new Error('a list'); } catch { toast('Collection items must be a JSON list, like [{"name": "a"}]', 'error'); return; } change('Change collection items', () => { S.project.data[+t.dataset.collJson].value = v; }); return; }
      applyField(t);
    });
    $('insp').addEventListener('click', (e) => {
      const r = e.target.closest('[data-reset]'); if (r) { const p = r.dataset.reset; if (p.startsWith('page.')) return; change('Reset ' + p.split('.').pop(), () => C.setValue(S.project, S.sel, p, '')); return; }
      const st = e.target.closest('[data-state]'); if (st) { S.state = st.dataset.state; drawInspector(); return; }
      const ad = e.target.closest('[data-act-del]'); if (ad) { change('Remove an action', () => { C.find(S.project, S.sel).node.actions.splice(+ad.dataset.actDel, 1); }); return; }
      const cd = e.target.closest('[data-coll-del]'); if (cd) { change('Remove a collection', () => { S.project.data.splice(+cd.dataset.collDel, 1); }); return; }
    });
    $('groups').addEventListener('click', (e) => { const g = e.target.closest("[data-igroup]"); if (g) { S.group = g.dataset.igroup; drawInspector(); } });
    $('groups').addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return; const i = GROUPS.indexOf(S.group); S.group = GROUPS[(i + k + GROUPS.length) % GROUPS.length]; drawInspector(); $('groups').querySelector('[aria-selected="true"]').focus(); });

    // ---------- tokens ----------
    function drawTokens() {
      const t = S.project.tokens;
      $('tokens').innerHTML = [['seed', 'Accent colour', 'color'], ['ink', 'Text colour', 'color'], ['surface', 'Page colour', 'color'], ['radius', 'Corner radius'], ['font', 'Body font'], ['headingFont', 'Heading font']].map(([k, l, kind]) => field('tokens.' + k, l, t[k] || '', kind)).join('') + '<p class="small">Elements use these through var(--seed), var(--radius) and the rest, so one change restyles the whole site.</p>';
    }
    $('tokens').addEventListener('change', (e) => {
      const t = e.target; const f = t.dataset.colorFor ? root.querySelector('#' + t.dataset.colorFor) : t; if (t.dataset.colorFor) f.value = t.value;
      const k = (f.dataset.path || '').replace('tokens.', ''); if (!k) return;
      if (f.value && !C.safeCssValue(f.value)) { toast('That value cannot be used.', 'error'); return; }
      change('Change the theme', () => { S.project.tokens[k] = f.value; });
    });
    $('tokens').addEventListener('click', (e) => { const r = e.target.closest('[data-reset]'); if (r) { const k = r.dataset.reset.replace('tokens.', ''); const d = C.createProject('x').tokens[k]; change('Reset the theme', () => { S.project.tokens[k] = d; }); } });

    // ---------- toolbar ----------
    function drawBar() {
      const idx = index(); $('projects').innerHTML = idx.map((p) => `<option value="${esc(p.id)}"${p.id === S.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
      $('page').innerHTML = S.project.pages.map((p) => `<option value="${esc(p.id)}"${p.id === S.page ? ' selected' : ''}>${esc(p.name)} · ${esc(p.route)}</option>`).join('');
      $('bps').innerHTML = C.BREAKPOINTS.map(([b, l]) => `<button type="button" role="radio" aria-checked="${b === S.bp}" data-bp="${b}">${l}</button>`).join('');
      $('history').innerHTML = S.history.list().slice(-12).reverse().map((w) => `<li>${esc(w)}</li>`).join('') || '<li class="small">No changes yet.</li>';
    }
    function drawAll() { drawBar(); drawPalette(); drawCanvas(); drawLayers(); drawInspector(); drawTokens(); }
    $('projects').addEventListener('change', (e) => open(e.target.value));
    $('page').addEventListener('change', (e) => { S.page = e.target.value; S.sel = null; drawAll(); });
    $('bps').addEventListener('click', (e) => { const b = e.target.closest('[data-bp]'); if (b) { S.bp = b.dataset.bp; drawBar(); drawCanvas(); drawInspector(); say('Editing ' + bpName(S.bp)); } });

    function overlay(html) { const o = $('over'); o.innerHTML = `<div class="wbs-dlg" role="dialog" aria-modal="true" aria-label="Builder">${html}<div class="wbs-actions"><button type="button" class="btn" data-a="close">Close</button></div></div>`; o.hidden = false; const f = o.querySelector('button, input, select, [tabindex]'); if (f) f.focus(); }
    function closeOverlay() { $('over').hidden = true; $('over').innerHTML = ''; S.managerOpen = false; }
    $('over').addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOverlay(); });

    async function download(name, data, mime) {
      if (window.MVLExport && window.MVLExport.download) return window.MVLExport.download(name, data, mime);
      const url = URL.createObjectURL(new Blob([data], { type: mime })); const a = document.createElement('a'); a.href = url; a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    root.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-a],[data-restore],[data-restore-el],[data-mopen],[data-mdup],[data-mren],[data-mexp],[data-mdel],[data-rollback]'); if (!a) return; const act = a.dataset.a || '';
      if (act === 'undo') undo(); if (act === 'redo') redo();
      if (act === 'close') closeOverlay();
      if (act === 'new') overlay(`<p class="wbs-h">New project</p><label class="wbs-field"><span>Name</span><input data-x="nn" value="My web app"></label><label class="wbs-field"><span>Start from</span><select data-x="np">${C.PRESETS.map((p) => `<option value="${p}">${{ blank: 'A blank page', landing: 'A landing page', status: 'A status page', contact: 'A contact form' }[p]}</option>`).join('')}</select></label><div class="wbs-actions"><button type="button" class="btn filled" data-a="create">Create</button></div>`);
      if (act === 'create') { const n = root.querySelector('[data-x="nn"]').value.trim() || 'My web app'; create(n, root.querySelector('[data-x="np"]').value); closeOverlay(); say('Created ' + n); }
      if (act === 'add-page') { const name = 'Page ' + (S.project.pages.length + 1); const pg = change('Add a page', () => C.addPage(S.project, name, '/page-' + (S.project.pages.length + 1))); if (pg) { S.page = pg.id; S.sel = null; drawAll(); } }
      if (act === 'del-page') { const pg = page(); change('Remove the page ' + pg.name, () => { S.project.pages = S.project.pages.filter((p) => p.id !== pg.id); }); S.page = S.project.pages[0].id; drawAll(); toast('Page removed. Undo brings it back.'); }
      if (act === 'coll-add') change('Add a collection', () => { S.project.data = S.project.data || []; let i = S.project.data.length + 1; while (S.project.data.some((c) => c.name === 'items' + i)) i++; S.project.data.push({ name: 'items' + i, kind: 'json', value: [] }); });
      if (act === 'act-add') change('Add an action', () => { const n = C.find(S.project, S.sel).node; n.actions = n.actions || []; n.actions.push({ do: 'toast', target: 'Hello' }); });
      if (act === 'dup') { const n = change('Duplicate ' + C.label(C.find(S.project, S.sel).node), () => C.duplicate(S.project, S.sel)); if (n) select(n.id); }
      if (act === 'up' || act === 'down') change('Move ' + C.label(C.find(S.project, S.sel).node), () => C.moveBy(S.project, S.sel, act === 'up' ? -1 : 1));
      if (act === 'del') { const lbl = C.label(C.find(S.project, S.sel).node); if (change('Delete ' + lbl, () => C.remove(S.project, S.sel))) { S.sel = null; drawInspector(); toast(lbl + ' deleted. Undo brings it back.'); } }
      if (act === 'preview') { const pg = page(); overlay(`<p class="wbs-h">Preview · ${esc(pg.name)}</p><div class="wbs-seg" role="radiogroup" aria-label="Preview width">${C.BREAKPOINTS.map(([b, l]) => `<button type="button" role="radio" aria-checked="${b === S.bp}" data-pv="${b}">${l}</button>`).join('')}<button type="button" role="switch" aria-checked="false" data-pv-dark>Dark</button></div><div class="wbs-pv"><iframe sandbox="" title="Preview of ${esc(pg.name)}" data-x="pv"></iframe></div><p class="small">The preview shows the page without its scripts. Tabs, carousels, forms, actions and data load in the built web app.</p>`); const draw = (bp, dark) => { const f = root.querySelector('[data-x="pv"]'); f.style.width = { base: '100%', tablet: '820px', phone: '390px' }[bp]; f.srcdoc = `<!doctype html><html${dark ? ' data-theme="dark"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body>${C.previewDocument(S.project, pg, false)}</body></html>`; }; let pbp = S.bp, dark = false; draw(pbp, dark); $('over').onclick = (ev) => { const b = ev.target.closest('[data-pv]'); if (b) { pbp = b.dataset.pv; for (const x of $('over').querySelectorAll('[data-pv]')) x.setAttribute('aria-checked', String(x === b)); draw(pbp, dark); } const d = ev.target.closest('[data-pv-dark]'); if (d) { dark = !dark; d.setAttribute('aria-checked', String(dark)); draw(pbp, dark); } }; }
      if (act === 'code') { let files; try { files = C.generate(S.project); } catch (err) { toast(err.message, 'error'); return; } const names = Object.keys(files); overlay(`<p class="wbs-h">Generated source</p><label class="wbs-field"><span>File</span><select data-x="cf">${names.map((n) => `<option>${esc(n)}</option>`).join('')}</select></label><pre class="wbs-code" data-x="cv" tabindex="0">${esc(files[names[0]])}</pre>`); root.querySelector('[data-x="cf"]').addEventListener('change', (ev) => { root.querySelector('[data-x="cv"]').textContent = files[ev.target.value]; }); }
      if (act === 'export') {
        let files; try { files = C.generate(S.project); } catch (err) { toast(err.message, 'error'); return; }
        if (!window.MVLDataCore || !window.MVLDataCore.buildZip) { toast('The zip writer is not loaded in this window.', 'error'); return; }
        const enc = new TextEncoder(); const zip = await window.MVLDataCore.buildZip(Object.entries(files).map(([name, text]) => ({ name: C.slug(S.project.name) + '/' + name, bytes: enc.encode(text) })), { method: 'deflate' });
        await download(C.slug(S.project.name) + '.zip', zip, 'application/zip'); toast(`Saved ${Object.keys(files).length} files: run docker compose up --build inside the folder.`);
      }
      if (act === 'export-file') { await download(C.slug(S.project.name) + '.mvlweb.json', JSON.stringify(S.project, null, 2), 'application/json'); toast('Project file saved. Open it here or in any Material VM Labs app.'); }
      if (act === 'import') $('file').click();
      if (act === 'deploy') openDeploy();
      if (act === 'savever') overlay(`<p class="wbs-h">Save a version</p><label class="wbs-field"><span>What changed</span><input data-x="vmsg" value=""></label><label class="wbs-field"><span>Version name (optional)</span><input data-x="vtag" placeholder="for example v1.0"></label><div class="wbs-actions"><button type="button" class="btn filled" data-a="savever-go">Save the version</button></div>`);
      if (act === 'savever-go') { await saveVersion(root.querySelector('[data-x="vmsg"]').value, root.querySelector('[data-x="vtag"]').value.trim()); closeOverlay(); }
      if (act === 'versions') openVersions();
      if (act === 'manager') openManager();
      if (a.dataset.restore) restoreVersion(Number(a.dataset.restore));
      if (act === 'cmp-go') drawCompare();
      if (a.dataset.restoreEl) restoreElement(a.dataset.restoreEl);
      if (a.dataset.mopen) { closeOverlay(); S.managerOpen = false; open(a.dataset.mopen); }
      if (a.dataset.mdup) { const p = store.get(KEY(a.dataset.mdup), null); if (p) { const id = 'p' + Date.now().toString(36); const c = JSON.parse(JSON.stringify(p)); c.name = p.name + ' copy'; store.set(KEY(id), c); const idx = index(); idx.unshift({ id, name: c.name, saved: new Date().toISOString() }); store.set(INDEX, idx); drawManager(); toast('Duplicated as ' + c.name + '.'); } }
      if (a.dataset.mren) { const p = store.get(KEY(a.dataset.mren), null); const inp = root.querySelector(`[data-mname="${CSS.escape(a.dataset.mren)}"]`); const nm = inp && inp.value.trim(); if (p && nm) { p.name = nm.slice(0, 80); store.set(KEY(a.dataset.mren), p); store.set(INDEX, index().map((x) => (x.id === a.dataset.mren ? Object.assign(x, { name: p.name }) : x))); if (a.dataset.mren === S.id) S.project.name = p.name; drawManager(); drawBar(); toast('Renamed.'); } }
      if (a.dataset.mexp) { const p = store.get(KEY(a.dataset.mexp), null); if (p) await download(C.slug(p.name) + '.mvlweb.json', JSON.stringify(p, null, 2), 'application/json'); }
      if (a.dataset.mdel) deleteProject(a.dataset.mdel, a);
      if (act === 'dep-go') deployNow();
      if (act === 'dep-cancel' && window.mvlWebApp) window.mvlWebApp.cancel();
      if (act === 'dep-stop' && window.mvlWebApp) { const r = await window.mvlWebApp.stop({ slug: C.slug(S.project.name) }); toast(r.ok ? (r.removed.length ? 'Stopped and removed ' + r.removed.join(', ') + '.' : 'Nothing was running.') : 'Could not stop it: ' + r.error, r.ok ? undefined : 'error'); drawVersions(); }
      if (a.dataset.rollback && window.mvlWebApp) { a.disabled = true; const r = await window.mvlWebApp.rollback({ slug: C.slug(S.project.name), version: Number(a.dataset.rollback) }); toast(r.ok ? 'Version ' + a.dataset.rollback + ' is running again and healthy.' : 'Rollback failed: ' + r.error, r.ok ? undefined : 'error'); drawVersions(); }
    });
    $('file').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      if (f.size > 5 * 1024 * 1024) { toast('That file is larger than 5 MB, which is too big for a project file.', 'error'); return; }
      let p; try { p = JSON.parse(await f.text()); } catch { toast('That file is not JSON.', 'error'); return; }
      const errs = C.validateProject(p); if (errs.length) { toast('Could not open it: ' + errs.slice(0, 2).join('; '), 'error'); return; }
      const id = 'p' + Date.now().toString(36); store.set(KEY(id), p); S.id = id; S.project = p; save(); open(id); toast('Opened ' + p.name + '.');
    });

    // ---------- versions ----------
    const versions = () => store.get(VKEY(S.id), []);
    async function saveVersion(message, tag, quiet) {
      const list = versions(); const n = (list[0] ? list[0].n : 0) + 1;
      const v = { n, at: new Date().toISOString(), message: String(message || '').trim() || 'Save point ' + n, tag: tag || '', snap: JSON.parse(JSON.stringify(S.project)) };
      if (window.mvlWebApp && window.mvlWebApp.gitSave) { const r = await window.mvlWebApp.gitSave({ project: S.project, message: v.message, tag: tag || undefined }); if (r.ok) v.commit = r.commit; else if (!quiet) toast('Kept in this window, but the Git commit failed: ' + r.error, 'error'); }
      list.unshift(v); while (list.length > 100) list.pop();
      if (!store.set(VKEY(S.id), list)) { toast('Could not keep the version: this window\'s storage is full. Save the project file instead.', 'error'); return null; }
      if (!quiet) sfx('save');
      if (!quiet) toast(`Version ${n} saved${v.commit ? ' as Git commit ' + v.commit : ''}.`);
      return v;
    }
    function versionOptions(sel) { const vs = versions(); return `<option value="work"${sel === 'work' ? ' selected' : ''}>The working copy (unsaved)</option>` + vs.map((v) => `<option value="${v.n}"${String(sel) === String(v.n) ? ' selected' : ''}>Version ${v.n}${v.tag ? ' · ' + esc(v.tag) : ''} · ${esc(v.message)}</option>`).join(''); }
    const projectOf = (key) => (key === 'work' ? S.project : (versions().find((v) => String(v.n) === String(key)) || {}).snap);
    function openVersions() {
      const vs = versions();
      overlay(`<p class="wbs-h">Versions of ${esc(S.project.name)}</p>
${vs.length ? `<div class="wbs-vlist">${vs.map((v) => `<div class="wbs-ver"><span>Version ${v.n}${v.tag ? ` <span class="wbs-ov">${esc(v.tag)}</span>` : ''}</span><span class="small">${esc(new Date(v.at).toLocaleString())} · ${esc(v.message)}${v.commit ? ` · Git ${esc(v.commit)}` : ''}</span><span></span><button type="button" class="btn" data-restore="${v.n}">Restore</button></div>`).join('')}</div>` : '<p class="small">No versions yet. Save a version to keep a point you can compare with and go back to.</p>'}
<p class="wbs-g">Compare</p><div class="wbs-actions"><label class="wbs-f"><span>Left</span><select data-x="ca">${versionOptions(vs[0] ? vs[0].n : 'work')}</select></label><label class="wbs-f"><span>Right</span><select data-x="cb">${versionOptions('work')}</select></label><label class="wbs-f"><span>Page</span><select data-x="cpg">${S.project.pages.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label><label class="wbs-f"><span>Width</span><select data-x="cbp">${C.BREAKPOINTS.map(([b, l]) => `<option value="${b}">${l}</option>`).join('')}</select></label><button type="button" class="btn filled" data-a="cmp-go">Compare</button></div>
<div data-x="cmp"></div>`);
      if (vs.length) drawCompare();
    }
    function drawCompare() {
      const ka = root.querySelector('[data-x="ca"]').value, kb = root.querySelector('[data-x="cb"]').value;
      const A = projectOf(ka), B = projectOf(kb); if (!A || !B) return;
      const pid = root.querySelector('[data-x="cpg"]').value; const bp = root.querySelector('[data-x="cbp"]').value;
      const pa = A.pages.find((p) => p.id === pid) || A.pages[0], pb = B.pages.find((p) => p.id === pid) || B.pages[0];
      const changes = C.diffProjects(A, B);
      const fa = C.generate(A), fb = C.generate(B); const names = [...new Set([...Object.keys(fa), ...Object.keys(fb)])].filter((f) => fa[f] !== fb[f]);
      const KIND = { added: 'Added', removed: 'Removed', moved: 'Moved', content: 'Content changed', restyled: 'Restyled', settings: 'Settings changed', theme: 'Theme changed', pages: 'Pages changed', data: 'Collections changed' };
      root.querySelector('[data-x="cmp"]').innerHTML = `<div class="wbs-cmp"><div><p class="small">${ka === 'work' ? 'Working copy' : 'Version ' + esc(ka)}</p><iframe sandbox="allow-same-origin" title="Left version" data-x="fa"></iframe></div><div><p class="small">${kb === 'work' ? 'Working copy' : 'Version ' + esc(kb)}</p><iframe sandbox="allow-same-origin" title="Right version" data-x="fb"></iframe></div></div>
<p class="wbs-g">${changes.length} element changes</p><ul class="wbs-changes">${changes.map((c) => `<li><strong>${KIND[c.kind]}</strong> ${esc(c.label)}${c.page ? ' · ' + esc(c.page) : ''}${c.id && ka !== 'work' && kb === 'work' && ['removed', 'content', 'restyled', 'settings', 'moved'].includes(c.kind) ? ` <button type="button" class="btn" data-restore-el="${esc(c.id)}">Restore this element from the left</button>` : ''}</li>`).join('') || '<li>No differences.</li>'}</ul>
<p class="wbs-g">Generated files that differ</p>${names.length ? `<label class="wbs-field"><span>File</span><select data-x="cdf">${names.map((n) => `<option>${esc(n)}</option>`).join('')}</select></label><pre class="wbs-code" data-x="cdv" tabindex="0"></pre>` : '<p class="small">The generated files are the same.</p>'}`;
      const w = { base: '100%', tablet: '820px', phone: '390px' }[bp];
      const doc = (P, pg) => `<!doctype html><html><head><meta charset="utf-8"></head><body>${C.previewDocument(P, pg, false)}</body></html>`;
      const ia = root.querySelector('[data-x="fa"]'), ib = root.querySelector('[data-x="fb"]');
      for (const [f, P, pg] of [[ia, A, pa], [ib, B, pb]]) { f.style.width = w; f.srcdoc = doc(P, pg); }
      // Scroll the two previews together.
      let lock = false; const sync = (from, to) => () => { if (lock) return; lock = true; try { to.contentWindow.scrollTo(0, from.contentWindow.scrollY); } catch { /* not loaded */ } requestAnimationFrame(() => { lock = false; }); };
      ia.addEventListener('load', () => ia.contentWindow.addEventListener('scroll', sync(ia, ib))); ib.addEventListener('load', () => ib.contentWindow.addEventListener('scroll', sync(ib, ia)));
      const sel = root.querySelector('[data-x="cdf"]');
      const showFile = () => { const d = C.lineDiff(fa[sel.value] || '', fb[sel.value] || ''); root.querySelector('[data-x="cdv"]').innerHTML = d.filter((l, i, arr) => l.op !== ' ' || (arr[i - 1] && arr[i - 1].op !== ' ') || (arr[i + 1] && arr[i + 1].op !== ' ')).map((l) => `<span class="wbs-d${l.op === '+' ? 'a' : l.op === '-' ? 'r' : 'c'}">${esc(l.op + ' ' + l.text)}</span>`).join('\n'); };
      if (sel) { sel.addEventListener('change', showFile); showFile(); }
    }
    function restoreVersion(n) {
      const v = versions().find((x) => x.n === n); if (!v) return;
      change('Restore version ' + n, () => { S.project = JSON.parse(JSON.stringify(v.snap)); if (!S.project.pages.some((p) => p.id === S.page)) S.page = S.project.pages[0].id; S.sel = null; });
      saveVersion('Restored version ' + n, '', true).then(() => { closeOverlay(); toast(`Version ${n} restored as a new version; nothing was deleted.`); });
    }
    function restoreElement(id) {
      const ka = root.querySelector('[data-x="ca"]').value; const A = projectOf(ka); if (!A) return;
      const old = C.find(A, id); if (!old) return;
      change('Restore ' + C.label(old.node) + ' from version ' + ka, () => {
        const cur = C.find(S.project, id);
        if (cur && cur.parent) cur.parent.children.splice(cur.index, 1, JSON.parse(JSON.stringify(old.node)));
        else { const pg = S.project.pages.find((p) => p.id === old.page.id) || S.project.pages[0]; const par = (old.parent && C.find(S.project, old.parent.id)) ? C.find(S.project, old.parent.id).node : pg.root; par.children.splice(Math.min(old.index, par.children.length), 0, JSON.parse(JSON.stringify(old.node))); }
      });
      drawCompare();
    }

    // ---------- project manager ----------
    let mSearch = null;
    function openManager() {
      S.managerOpen = true;
      overlay(`<p class="wbs-h">All projects</p><div class="wbs-actions"><div data-x="msearch" class="wbs-msearch"></div><label class="wbs-f"><span>Sort by</span><select data-x="msort"><option value="saved">Last saved</option><option value="name">Name</option></select></label><button type="button" class="btn" data-a="new">New project</button></div><div data-x="mlist" class="wbs-mgrid"></div>`);
      mSearch = window.MVL && window.MVL.makeSearch ? window.MVL.makeSearch({ placeholder: 'Search projects', label: 'Search projects', snippetKey: 'web-builder-projects', onChange: () => drawManager() }) : null;
      if (mSearch) root.querySelector('[data-x="msearch"]').append(mSearch.el);
      root.querySelector('[data-x="msort"]').addEventListener('change', drawManager);
      drawManager();
    }
    async function drawManager() {
      const box = root.querySelector('[data-x="mlist"]'); if (!box) { S.managerOpen = false; return; }
      const sort = root.querySelector('[data-x="msort"]').value;
      let list = index().map((x) => Object.assign({}, x, { p: store.get(KEY(x.id), null) })).filter((x) => x.p);
      if (mSearch && mSearch.active()) list = list.filter((x) => mSearch.test(x.p.name + ' ' + x.p.pages.map((p) => p.name + ' ' + p.route).join(' ')));
      list.sort(sort === 'name' ? (a, b) => a.p.name.localeCompare(b.p.name) : (a, b) => String(b.p.saved || '').localeCompare(String(a.p.saved || '')));
      const deps = {};
      if (window.mvlWebApp) for (const x of list) { try { const r = await window.mvlWebApp.deployments({ slug: C.slug(x.p.name) }); deps[x.id] = r.ok && r.versions[0]; } catch { /* none */ } }
      box.innerHTML = list.map((x) => { const vs = store.get(VKEY(x.id), []); const d = deps[x.id]; const unsaved = vs[0] && JSON.stringify(vs[0].snap) !== JSON.stringify(Object.assign({}, x.p, { saved: vs[0].snap.saved })); return `<article class="wbs-mcard"><div class="wbs-mprev"><iframe sandbox="" tabindex="-1" aria-hidden="true" srcdoc="${esc(`<!doctype html><html><body style="margin:0">${C.previewDocument(x.p, x.p.pages[0], false)}</body></html>`)}"></iframe></div>
<label class="wbs-field"><span>Name</span><input data-mname="${esc(x.id)}" value="${esc(x.p.name)}"></label>
<p class="small">${x.p.pages.length} ${x.p.pages.length === 1 ? "page" : "pages"} · saved ${esc(x.p.saved ? new Date(x.p.saved).toLocaleString() : 'never')} · ${vs.length} ${vs.length === 1 ? "version" : "versions"}${unsaved ? ' · changes since the last version' : ''}${x.id === S.id ? ' · open now' : ''}</p>
<p class="small">${d ? `Deployed: version ${d.version}, ${esc(d.state)}${d.url ? ' at ' + esc(d.url) : ''}` : 'Not deployed'}</p>
<div class="wbs-actions"><button type="button" class="btn filled" data-mopen="${esc(x.id)}">Open</button><button type="button" class="btn" data-mren="${esc(x.id)}">Rename</button><button type="button" class="btn" data-mdup="${esc(x.id)}">Duplicate</button><button type="button" class="btn" data-mexp="${esc(x.id)}">Export</button><button type="button" class="btn" data-mdel="${esc(x.id)}">Delete</button></div></article>`; }).join('') || '<p class="small">No project matches.</p>';
    }
    async function deleteProject(id, anchor) {
      const p = store.get(KEY(id), null); if (!p) return;
      const vs = store.get(VKEY(id), []).length;
      const ok = window.MVLSuperConfirm ? await window.MVLSuperConfirm.ask({ action: 'Delete the project ' + p.name, affected: `The project and its ${vs} versions kept in this window. A Git repository the desktop app made, deployments and downloaded files are not touched.`, anchor }) : false;
      if (!ok) return;
      store.del(KEY(id)); store.del(VKEY(id)); store.set(INDEX, index().filter((x) => x.id !== id));
      if (id === S.id) { const idx = index(); if (!(idx[0] && open(idx[0].id))) create('My web app', 'blank'); S.managerOpen = true; }
      drawManager(); toast('Deleted ' + p.name + '.');
    }

    // ---------- deploy ----------
    const TARGETS = [
      ['local', 'Web app on this computer', 'Builds the image with Docker, runs it on 127.0.0.1, waits for /healthz before saying done, keeps every version for rollback.'],
      ['host', 'Web app hosting machine', 'Not built yet: deploying to another machine over SSH is the next step.'],
      ['super', 'Super web app image', 'Not built yet: the appliance image with Tailscale and its login page.'],
      ['aws', 'Amazon web app', 'Not built yet: needs the sign-in flow and the list of billable resources before anything is created.'],
      ['aws-super', 'Amazon super web app', 'Not built yet: needs an imported machine image and the same billing confirmation.'],
    ];
    let offEvent = null;
    async function openDeploy() {
      const api = window.mvlWebApp;
      overlay(`<p class="wbs-h">Deploy ${esc(S.project.name)}</p>
<div class="wbs-targets">${TARGETS.map(([id, t, d]) => `<div class="wbs-target" data-off="${id !== 'local' || !api}"><strong>${esc(t)}</strong><span class="small">${esc(id === 'local' && !api ? 'Needs the desktop app: a web page cannot run Docker. Use Download the project and run docker compose up --build instead.' : d)}</span></div>`).join('')}</div>
${api ? `<p class="small" data-x="dck">Checking Docker…</p><div class="wbs-actions"><label class="wbs-f"><span>Port on this computer</span><input data-x="port" inputmode="numeric" value="${esc(String(store.get('mvl.webBuilder.port', 8088)))}"></label><button type="button" class="btn filled" data-a="dep-go">Deploy</button><button type="button" class="btn" data-a="dep-cancel">Cancel</button><button type="button" class="btn" data-a="dep-stop">Stop it</button></div><pre class="wbs-code" data-x="dlog" aria-live="polite" tabindex="0"></pre><p class="wbs-g">Versions</p><div data-x="vers"></div>` : ''}`);
      if (!api) return;
      if (offEvent) offEvent();
      offEvent = api.onEvent((m) => { const pre = root.querySelector('[data-x="dlog"]'); if (pre && (!m.slug || m.slug === C.slug(S.project.name))) { pre.textContent += `[${m.phase}] ${m.line}\n`; pre.scrollTop = pre.scrollHeight; } });
      const d = await api.docker(); const el = root.querySelector('[data-x="dck"]'); if (el) el.textContent = d.ok ? 'Docker ' + d.version + ' is ready.' : d.reason;
      drawVersions();
    }
    async function drawVersions() {
      const box = root.querySelector('[data-x="vers"]'); if (!box || !window.mvlWebApp) return;
      const r = await window.mvlWebApp.deployments({ slug: C.slug(S.project.name) });
      box.innerHTML = r.ok && r.versions.length ? r.versions.map((v) => `<div class="wbs-ver"><span>Version ${v.version}${v.rollbackOf ? ' (again ' + v.rollbackOf + ')' : ''}</span><span class="small">${esc(new Date(v.at).toLocaleString())} · ${esc(v.state)}</span>${v.url ? `<code>${esc(v.url)}</code>` : '<span></span>'}${v.state !== 'build failed' ? `<button type="button" class="btn" data-rollback="${v.version}">Run this version</button>` : '<span></span>'}</div>`).join('') : '<p class="small">Nothing deployed yet.</p>';
    }
    async function deployNow() {
      const port = Number(root.querySelector('[data-x="port"]').value);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) { toast('Pick a port from 1024 to 65535.', 'error'); return; }
      store.set('mvl.webBuilder.port', port);
      const pre = root.querySelector('[data-x="dlog"]'); pre.textContent = '';
      const go = root.querySelector('[data-a="dep-go"]'); go.disabled = true;
      const r = await window.mvlWebApp.deploy({ project: S.project, port });
      go.disabled = false;
      const times = (r.stages || []).map(([n, ms]) => `${n} ${(ms / 1000).toFixed(1)} s`).join(' · ');
      pre.textContent += r.ok ? `\nVersion ${r.version} is live at ${r.url} (${times})\n` : `\nNot deployed: ${r.error}${r.rolledBackTo ? `. Version ${r.rolledBackTo} is running again.` : ''}\n`;
      sfx(r.ok ? 'success' : 'error');
      toast(r.ok ? `Version ${r.version} is live at ${r.url}` : 'Not deployed: ' + r.error, r.ok ? undefined : 'error');
      drawVersions();
    }

    // ---------- keyboard and right-click ----------
    function onKey(e) {
      if (!root.isConnected) return;
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test((e.composedPath()[0] || {}).tagName || '');
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !inField) { e.preventDefault(); undo(); }
      else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) && !inField) { e.preventDefault(); redo(); }
      else if (!inField && S.sel && root.contains(document.activeElement)) {
        if (e.key === 'Delete') { e.preventDefault(); root.querySelector('[data-a="del"]')?.click(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); root.querySelector('[data-a="dup"]')?.click(); }
        else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); change('Move ' + C.label(C.find(S.project, S.sel).node), () => C.moveBy(S.project, S.sel, e.key === 'ArrowUp' ? -1 : 1)); }
        else if (e.key === 'Escape') select(null);
      }
    }
    document.addEventListener('keydown', onKey);
    const menuItems = () => {
      if (!S.sel) return [];
      const h = C.find(S.project, S.sel); if (!h) return []; const n = h.node; const run = (w, f) => () => { const r = change(w, f); if (r && r.id && r !== h.parent) select(r.id); };
      const items = [
        { label: 'Duplicate', shortcut: 'Ctrl+D', icon: 'content_copy', quick: true, short: 'Copy', run: run('Duplicate ' + C.label(n), () => C.duplicate(S.project, n.id)) },
        { label: 'Move up', shortcut: 'Alt+Up', icon: 'arrow_upward', run: run('Move ' + C.label(n), () => C.moveBy(S.project, n.id, -1)) },
        { label: 'Move down', shortcut: 'Alt+Down', icon: 'arrow_downward', run: run('Move ' + C.label(n), () => C.moveBy(S.project, n.id, 1)) },
        { label: 'Wrap in a container', icon: 'select_all', run: run('Wrap ' + C.label(n), () => C.wrap(S.project, n.id, 'container')) },
        { label: 'Wrap in a card', icon: 'article', run: run('Wrap ' + C.label(n), () => C.wrap(S.project, n.id, 'card')) },
      ];
      if (n.children) items.push({ label: 'Unwrap (keep what is inside)', icon: 'layers_clear', run: run('Unwrap ' + C.label(n), () => C.unwrap(S.project, n.id)) });
      if (h.parent && h.parent.type !== 'page') items.push({ label: 'Select the parent', icon: 'north_west', run: () => select(h.parent.id) });
      if (n.children && n.children[0]) items.push({ label: 'Select the first child', icon: 'south_east', run: () => select(n.children[0].id) });
      items.push({ label: n.locked ? 'Unlock' : 'Lock', icon: 'lock', toggle: true, checked: !!n.locked, run: run(n.locked ? 'Unlock' : 'Lock', () => C.setValue(S.project, n.id, 'locked', !n.locked)) });
      for (const [b, l] of C.BREAKPOINTS) items.push({ label: `Hide on ${l.toLowerCase()}`, icon: 'visibility_off', toggle: true, checked: !!(n.hidden || {})[b], run: run('Hide on ' + l, () => C.setValue(S.project, n.id, 'hidden.' + b, (n.hidden || {})[b] ? '' : true)) });
      items.push({ label: 'Copy the style', shortcut: 'Ctrl+Alt+C', icon: 'format_paint', run: () => { S.clipStyle = JSON.parse(JSON.stringify({ style: n.style, states: n.states })); toast('Style copied.'); } });
      if (S.clipStyle) items.push({ label: 'Paste the style', shortcut: 'Ctrl+Alt+V', icon: 'format_paint', run: run('Paste a style', () => { n.style = JSON.parse(JSON.stringify(S.clipStyle.style)); n.states = JSON.parse(JSON.stringify(S.clipStyle.states || {})); }) });
      items.push({ label: 'Reset the style', icon: 'restart_alt', run: run('Reset the style of ' + C.label(n), () => { n.style = { base: JSON.parse(JSON.stringify(C.ELEMENTS[n.type].style || {})), tablet: {}, phone: {} }; n.states = {}; }) });
      items.push({ label: 'Copy as HTML', icon: 'code', run: () => copy(C.renderNode(n, { editing: false, project: S.project })) });
      items.push({ label: 'Copy as JSON', icon: 'data_object', run: () => copy(JSON.stringify(n, null, 2)) });
      const others = S.project.pages.filter((p) => p.id !== S.page);
      for (const p of others) items.push({ label: `Move to the page ${p.name}`, icon: 'drive_file_move', run: run('Move to ' + p.name, () => C.move(S.project, n.id, p.root.id, null)) });
      for (const t of ['container', 'section', 'card', 'stack', 'row', 'grid'].filter((t) => t !== n.type && C.ELEMENTS[n.type].container)) items.push({ label: `Convert to ${C.ELEMENTS[t].label.toLowerCase()}`, icon: 'swap_horiz', run: run('Convert to ' + C.ELEMENTS[t].label, () => C.convert(S.project, n.id, t)) });
      items.push({ label: 'Delete', shortcut: 'Delete', icon: 'delete', danger: true, run: () => root.querySelector('[data-a="del"]')?.click() });
      return items;
    };
    const copy = async (t) => { try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch { toast('Could not copy.', 'error'); } };
    const offs = [];
    if (window.MVLContext && window.MVLContext.register) {
      offs.push(window.MVLContext.register('.wbs-canvas', () => menuItems()));
      offs.push(window.MVLContext.register('.wbs-layer', (el) => { select(el.dataset.layer, true); return menuItems(); }));
    }

    // ---------- start ----------
    const last = store.get('mvl.webBuilder.last', null);
    if (!(last && open(last))) { const idx = index(); if (!(idx[0] && open(idx[0].id))) create('My web app', 'landing'); }
    return () => { document.removeEventListener('keydown', onKey); for (const o of offs) o(); if (offEvent) offEvent(); };
  }

  let cleanup = null;
  window.MVLTools.register({ id: 'web-app-builder', title: 'Web app builder', group: 'Create', summary: 'Build a web app by drag and drop: elements, an inspector for every setting, breakpoints, data, actions and a project with its own Dockerfile', mount(el) { cleanup = mount(el); }, unmount() { if (typeof cleanup === 'function') cleanup(); cleanup = null; } });
})();
