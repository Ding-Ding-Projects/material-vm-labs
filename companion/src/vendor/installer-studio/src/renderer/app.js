'use strict';
// Installer Studio renderer. Plain DOM, no framework: one state object, one render
// per view, event delegation through data-act attributes.
const S = window.studio;
const TARGETS = [
  { id: 'inno', short: 'IS', name: 'Inno Setup 7', out: 'setup.exe, single file', tint: '#22c3ee' },
  { id: 'nsis', short: 'NS', name: 'NSIS 3', out: 'setup.exe, Modern UI', tint: '#ff7a45' },
  { id: 'wix', short: 'MSI', name: 'WiX 5', out: '.msi, per user or machine', tint: '#b39ddb' },
  { id: 'sfx', short: '7Z', name: '7-Zip self-extractor', out: 'portable .exe that runs the main program', tint: '#7cdb6a' },
  { id: 'zip', short: 'ZIP', name: 'Portable zip', out: 'no install', tint: '#cfd8dc' },
  { id: 'squirrel', short: 'SQ', name: 'Squirrel.Windows', out: 'Setup.exe + nupkg + RELEASES, per user, delta updates', tint: '#ffd166' },
];
const VIEWS = ['start', 'workspace', 'flow', 'build', 'convert', 'tools', 'disk', 'projects'];
// Starting points on the Start page: each one is a new project with the targets and pages that suit it.
const TEMPLATES = [
  { id: 'folder', name: 'App folder', text: 'A program with its DLLs and data in one folder. Classic setup wizards and an MSI.', targets: ['inno', 'nsis', 'wix', 'zip'] },
  { id: 'single', name: 'Single exe', text: 'One program file. A small setup plus a portable self-extractor.', targets: ['inno', 'sfx', 'zip'] },
  { id: 'squirrel', name: 'Self-updating app', text: 'Squirrel.Windows: per-user install, no admin prompt, delta updates.', targets: ['squirrel', 'zip'] },
  { id: 'msi', name: 'Company MSI', text: 'One Windows Installer package for all users, ready for Group Policy or Intune.', targets: ['wix'], scope: 'machine' },
  { id: 'portable', name: 'Portable only', text: 'No install at all: a zip and a self-extracting exe.', targets: ['zip', 'sfx'] },
  { id: 'everything', name: 'Every format', text: 'All six outputs from one project.', targets: ['inno', 'nsis', 'wix', 'sfx', 'zip', 'squirrel'] },
];
const FORMATS = [
  ['MSI', 'Windows Installer database: files, product name and version, UpgradeCode, shortcuts, registry'],
  ['NSIS', 'Files under the install folder'],
  ['Inno Setup', 'Files via innoextract; Inno Setup 7 needs capture by installing'],
  ['Squirrel', 'Setup.exe or .nupkg: package id, version, authors and files'],
  ['7-Zip SFX', 'Files plus the title and the program it runs'],
  ['zip / 7z', 'Files'],
];
const PAGES = [
  { id: 'welcome', name: 'Welcome', text: 'Greets the person and names the app and version.' },
  { id: 'license', name: 'License', text: 'Shows the license text and needs agreement. Needs a license file.' },
  { id: 'folder', name: 'Install folder', text: 'Lets the person change where the app is installed.' },
  { id: 'shortcuts', name: 'Shortcuts', text: 'Start menu folder and desktop shortcut choices.' },
  { id: 'installing', name: 'Installing', text: 'Copies files with a progress bar. Always shown.', fixed: true },
  { id: 'finish', name: 'Finish', text: 'Done page, with the option to launch the app.' },
];
const PREREQS = [['netfx48', '.NET Framework 4.8', 'Release 528040 or later'], ['vcredist', 'Visual C++ 2015-2022 (x64)', 'the x64 runtime is installed'], ['webview2', 'Microsoft Edge WebView2 Runtime', 'any installed version']];
const LANGS = [['en', 'English'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['it', 'Italian'], ['nl', 'Dutch'], ['pt-BR', 'Portuguese (Brazil)'], ['pt-PT', 'Portuguese (Portugal)'], ['pl', 'Polish'], ['cs', 'Czech'], ['hu', 'Hungarian'], ['da', 'Danish'], ['fi', 'Finnish'], ['nb', 'Norwegian'], ['sv', 'Swedish'], ['tr', 'Turkish'], ['ru', 'Russian'], ['uk', 'Ukrainian'], ['he', 'Hebrew'], ['ar', 'Arabic'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)']].map(([id, name]) => ({ id, name }));
// Palette tiles: id, label, two rough preview colours.
const THEMES = [['', 'Native', '#f3f3f3', '#0067c0'], ['polar', 'Polar', '#eef3f8', '#4a7fb5'], ['slate', 'Slate', '#3b4652', '#9fb3c8'], ['zircon', 'Zircon', '#dfe5ea', '#2f6f8f'], ['windows11', 'Windows 11', '#f9f9f9', '#005fb8'], ['stellar', 'Stellar', '#1c2140', '#8f7cff']];
const TABS = ['General', 'Shortcuts', 'Files', 'Registry', 'Environment', 'File types', 'Services', 'Prerequisites', 'Languages & look', 'Signing', 'Settings page', 'Custom pages'];

const st = {
  view: 'start', tab: 0, signPw: '', signtool: '', catalog: [], prog: {}, file: null, p: null, dirty: false,
  files: [], sel: -1, browse: null, browseSel: new Set(), drives: [],
  tools: {}, busy: '', log: [], results: [], recent: [],
  disk: { file: '', root: '', size: 1024, label: 'Payload' }, page: 'welcome', collapsed: new Set(), cpage: 0, cctl: 0,
  conv: { file: '', kind: null, out: '', capture: false, report: null, projectFile: '', tools: {} },
};

const $ = (s, r = document) => r.querySelector(s);
// Custom wizard pages of the open project (older project files have none).
const cpages = () => { if (!Array.isArray(st.p.customPages)) st.p.customPages = []; return st.p.customPages; };
// What a placed control looks like in the layout area.
const ctlFace = (c) => (c.type === 'label' ? c.label : c.type === 'checkbox' ? `☐ ${c.label}` : c.type === 'choice' ? `${c.default || (c.choices || [])[0] || ''} ▾` : c.hidden ? '••••' : c.default || c.name);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`);
const base = (f) => (f ? f.split(/[\\/]/).pop() : 'Unsaved project');
const kind = (n) => { const m = /\.([a-z0-9]+)$/i.exec(n); return m ? m[1].toUpperCase().slice(0, 4) : 'FILE'; };
const tintFor = (k) => ({ EXE: '#22c3ee', DLL: '#7cdb6a', DIR: '#ffd166', ASAR: '#b39ddb', JSON: '#ffd166', TXT: '#cfd8dc' }[k] || '#cfd8dc');

let toastTimer;
function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg; t.className = `show${bad ? ' bad' : ''}`;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, bad ? 7000 : 3500);
}
async function call(fn, ...args) {
  const r = await fn(...args);
  if (!r.ok) { toast(r.error, true); throw new Error(r.error); }
  return r.value;
}

function setProject(file, p) {
  st.file = file; st.p = p; st.dirty = false; st.sel = -1;
  refreshFiles();
}
function changed() { st.dirty = true; updateTitle(); }
function updateTitle() { document.title = `${st.dirty ? '* ' : ''}${base(st.file)} - Installer Studio`; }

async function refreshFiles() {
  st.files = st.p ? await call(S.expand, st.file, st.p) : [];
  render();
}

// ---------- project actions ----------
async function save(as) {
  if (!as && st.file) { await call(S.saveProject, st.file, st.p); st.dirty = false; updateTitle(); toast('Saved'); return true; }
  const r = await call(S.saveAs, st.file, st.p);
  if (!r) return false;
  setProject(r.file, r.project); toast(`Saved ${base(r.file)}`);
  return true;
}
async function ensureSaved() { return st.file ? (await save(false)) : save(true); }
async function confirmDiscard() { return !st.dirty || window.confirm('Discard unsaved changes to this project?'); }
async function openResult(r) { if (r) { setProject(r.file, r.project); if (r.errors?.length) toast(r.errors.join('; '), true); st.view = 'workspace'; render(); } }

const actions = {
  async new() { if (await confirmDiscard()) openResult(await call(S.newProject)); },
  async open() { if (await confirmDiscard()) openResult(await call(S.openProject)); },
  async openRecent(el) { if (await confirmDiscard()) openResult(await call(S.openPath, el.dataset.file)); },
  async import() { if (await confirmDiscard()) openResult(await call(S.importProject)); },
  save: () => save(false),
  saveAs: () => save(true),
  async exportProject() { const f = await call(S.exportProject, st.file, st.p, 'project'); if (f) toast(`Exported ${base(f)}`); },
  async exportBundle() { if (!(await ensureSaved())) return; st.busy = 'Packing bundle'; render(); try { const f = await call(S.exportProject, st.file, st.p, 'bundle'); if (f) toast(`Bundle written: ${base(f)}`); } finally { st.busy = ''; render(); } },
  async exportScripts() { if (!(await ensureSaved())) return; const r = await call(S.exportScripts, st.file, st.p); if (r) { toast(`${r.files.length} scripts written`); S.openFolder(r.dir); } },
  menu(el) { el.closest('.menu').classList.toggle('open'); },
  view(el) { st.view = el.dataset.view; render(); },
  tab(el) { st.tab = Number(el.dataset.i); render(); },
  pick(el) { st.sel = Number(el.dataset.i); render(); },
  fold(el) { const k = el.dataset.path; if (st.collapsed.has(k)) st.collapsed.delete(k); else st.collapsed.add(k); render(); },
  setMain(el) { st.p.mainExe = el.dataset.rel; changed(); render(); },
  toggleTarget(el) { st.p.targets[el.dataset.id] = !st.p.targets[el.dataset.id]; changed(); render(); },
  async addFiles() { addSources(await call(S.pickFiles)); },
  async addFolder() { addSources(await call(S.pickFolder)); },
  removeEntry(el) { st.p.payload.splice(Number(el.dataset.i), 1); changed(); refreshFiles(); },
  newId() { st.p.appId = crypto.randomUUID().toUpperCase(); changed(); render(); },
  async pickLicense() { const f = await call(S.pickFile, [{ name: 'Text or RTF', extensions: ['txt', 'rtf', 'md'] }]); if (f) { st.p.license = f; changed(); render(); } },
  async pickIcon() { const f = await call(S.pickFile, [{ name: 'Icon', extensions: ['ico'] }]); if (f) { st.p.icon = f; changed(); render(); } },
  clearField(el) { st.p[el.dataset.k] = ''; changed(); render(); },
  addReg() { st.p.registry.push({ root: 'HKCU', key: `Software\\${st.p.publisher || 'Publisher'}\\${st.p.name}`, name: '', type: 'string', value: '' }); changed(); render(); },
  delReg(el) { st.p.registry.splice(Number(el.dataset.i), 1); changed(); render(); },
  addItem(el) {
    const blank = { env: { name: '', value: '{app}', mode: 'set' }, associations: { ext: '', description: '', icon: '' }, actions: { when: 'install', exe: st.p.mainExe, args: '', wait: true }, services: { name: (st.p.name || 'App').replace(/[^A-Za-z0-9_.-]/g, ''), displayName: st.p.name, description: '', exe: st.p.mainExe, args: '', start: 'auto' } }[el.dataset.list];
    st.p[el.dataset.list].push({ ...blank }); changed(); render();
  },
  addField() { st.p.inputs.fields.push({ name: '', label: '', type: 'text', default: '', hidden: false, choices: [] }); changed(); render(); },
  delField(el) { st.p.inputs.fields.splice(Number(el.dataset.i), 1); changed(); render(); },
  setTheme(el) { st.p.theme[el.dataset.k] = el.dataset.v; changed(); render(); },
  addPage() { cpages().push({ title: `Page ${cpages().length + 1}`, description: '', controls: [{ type: 'label', label: 'Text on the page', name: '', default: '', hidden: false, choices: [], x: 0, y: 0, w: 100 }] }); st.cpage = cpages().length - 1; st.cctl = 0; changed(); render(); },
  delPage() { cpages().splice(st.cpage, 1); st.cpage = Math.max(0, st.cpage - 1); st.cctl = 0; changed(); render(); },
  pickPage(el) { st.cpage = Number(el.dataset.i); st.cctl = 0; render(); },
  pickCtl(el) { st.cctl = Number(el.dataset.i); render(); },
  addCtl(el) {
    const pg = cpages()[st.cpage]; if (!pg) return;
    const t = el.dataset.t;
    const y = Math.min(92, pg.controls.reduce((m, c) => Math.max(m, c.y + 12), 0));
    const n = pg.controls.filter((c) => c.type !== 'label').length + 1;
    pg.controls.push({ type: t, name: t === 'label' ? '' : `${{ text: 'Text', checkbox: 'Option', choice: 'Pick' }[t]}${st.cpage + 1}${n}`, label: t === 'label' ? 'Label' : t === 'checkbox' ? 'Check me' : '', default: t === 'checkbox' ? '0' : t === 'choice' ? 'One' : '', hidden: false, choices: t === 'choice' ? ['One', 'Two'] : [], x: 0, y, w: t === 'label' ? 100 : 60 });
    st.cctl = pg.controls.length - 1; changed(); render();
  },
  delCtl() { const pg = cpages()[st.cpage]; if (!pg) return; pg.controls.splice(st.cctl, 1); st.cctl = Math.max(0, st.cctl - 1); changed(); render(); },
  async pickBmp(el) { const f = await call(S.pickFile, [{ name: 'Bitmap', extensions: ['bmp'] }]); if (f) { st.p.branding[el.dataset.k] = f; changed(); render(); } },
  clearBmp(el) { st.p.branding[el.dataset.k] = ''; changed(); render(); },
  async pickPfx() { const f = await call(S.pickFile, [{ name: 'Certificate', extensions: ['pfx', 'p12'] }]); if (f) { st.p.sign.pfx = f; changed(); render(); } },
  delItem(el) { st.p[el.dataset.list].splice(Number(el.dataset.i), 1); changed(); render(); },
  togglePage(el) { const id = el.dataset.id; st.page = id; const pg = PAGES.find((x) => x.id === id); if (!pg.fixed && el.dataset.toggle) { st.p.pages[id] = !st.p.pages[id]; changed(); } render(); },
  previewPage(el) { st.page = el.dataset.id; render(); },
  // explorer
  async browseTo(el) { await browse(el.dataset.path); },
  async browseUp() { if (st.browse?.parent) await browse(st.browse.parent); },
  browsePick(el) { const p = el.dataset.path; if (st.browseSel.has(p)) st.browseSel.delete(p); else st.browseSel.add(p); render(); },
  addBrowsed() { addSources([...st.browseSel]); st.browseSel.clear(); },
  async reveal(el) { S.reveal(el.dataset.path); },
  // tools, build, test
  async getTools() { await run('Getting tools', async () => { st.tools = await call(S.getTools); await loadCatalog(); toast('Tools ready'); }); },
  async getTool(el) { await run(`Getting ${el.dataset.name}`, async () => { st.tools = await call(S.getTools, el.dataset.step === 'convert' ? ['sfx', 'convert'] : [el.dataset.step]); await loadCatalog(); toast(`${el.dataset.name} ready`); }); },
  async removeTool(el) {
    if (!window.confirm(`Remove ${el.dataset.name} from the Installer Studio tools folder? You can get it again any time; the pinned download is checked again.`)) return;
    await run(`Removing ${el.dataset.name}`, async () => { st.catalog = await call(S.toolsRemove, el.dataset.id); st.tools = await call(S.toolsStatus); st.conv.tools = await call(S.convertStatus); toast(`${el.dataset.name} removed`); });
  },
  toolsFolder() { S.toolsFolder(); },
  async template(el) {
    if (!(await confirmDiscard())) return;
    const t = TEMPLATES.find((x) => x.id === el.dataset.id);
    const r = await call(S.newProject);
    for (const k of Object.keys(r.project.targets)) r.project.targets[k] = t.targets.includes(k);
    if (t.scope) { r.project.scope = t.scope; }
    r.project.name = t.id === 'msi' ? 'Company App' : 'My App';
    openResult(r);
    toast(`New ${t.name} project. Add your files, then build.`);
  },
  openOutFolder() { if (!st.file) return; const o = st.p.output || 'out'; S.openFolder(/^([a-z]:|[\/]{2})/i.test(o) ? o : `${st.file.replace(/[\/][^\/]+$/, '')}\${o}`); },
  async pickGif() { const f = await call(S.pickFile, [{ name: 'Animated GIF', extensions: ['gif'] }]); if (f) { st.p.squirrel.loadingGif = f; changed(); render(); } },
  clearGif() { st.p.squirrel.loadingGif = ''; changed(); render(); },
  async build() { if (!(await ensureSaved())) return; await run('Building', async () => { st.results = await call(S.build, st.file, st.p, undefined, st.signPw); const bad = st.results.filter((r) => !r.ok).length; toast(bad ? `${bad} target(s) failed` : 'All targets built', bad > 0); }); },
  async buildOne(el) { if (!(await ensureSaved())) return; await run(`Building ${el.dataset.id}`, async () => { const r = await call(S.build, st.file, st.p, [el.dataset.id], st.signPw); st.results = st.results.filter((x) => x.target !== el.dataset.id).concat(r); }); },
  async test() {
    if (!window.confirm('The install test really installs each built installer for this Windows user, checks files, PATH, registry and the Apps list, then uninstalls and checks everything is gone. Continue?')) return;
    if (!(await ensureSaved())) return;
    await run('Install test', async () => { const r = await call(S.test, st.file, st.p, st.signPw); st.tests = r; const bad = r.filter((x) => !x.ok).length; toast(bad ? `${bad} install test(s) failed` : 'Every install test passed', bad > 0); });
  },
  openOut(el) { S.reveal(el.dataset.path); },
  clearLog() { st.log = []; render(); },
  // disk
  async diskNew() {
    if (!(await ensureSaved())) return;
    const f = await call(S.vhdPick, 'new', st.p.name); if (!f) return;
    await run('Creating disk (approve the Windows prompt)', async () => { const d = await call(S.vhdCreate, f, Number(st.disk.size), st.disk.label); Object.assign(st.disk, d); toast(`Disk ready on ${d.letter}: and open in File Explorer`); });
  },
  async diskAttach() { const f = await call(S.vhdPick, 'open'); if (!f) return; await run('Attaching disk (approve the Windows prompt)', async () => { const d = await call(S.vhdAttach, f); Object.assign(st.disk, d); }); },
  diskOpen() { if (st.disk.root) S.openFolder(st.disk.root); },
  async diskSync() { await run('Copying disk into project', async () => { const r = await call(S.vhdSync, st.file, st.p, st.disk.root); st.p = r.project; toast(`${r.count} files, ${fmt(r.bytes)} copied into disk-payload`); await refreshFiles(); }); },
  async diskDetach() { await run('Detaching disk (approve the Windows prompt)', async () => { await call(S.vhdDetach, st.disk.file); st.disk.root = ''; st.disk.letter = ''; toast('Disk detached'); }); },
  async staging() { if (!(await ensureSaved())) return; const r = await call(S.stagingFolder, st.file, st.p); st.p = r.project; toast('Staging folder opened in File Explorer; refresh after adding files'); await refreshFiles(); },
  refresh: () => refreshFiles(),
  // converters
  async convPick() {
    const f = await call(S.convertPick); if (!f) return;
    Object.assign(st.conv, { file: f, kind: null, report: null, projectFile: '' });
    render();
    try { st.conv.kind = await call(S.convertDetect, f); } catch { st.conv.kind = { label: 'Not a known installer format' }; }
    render();
  },
  async convOut() { const d = await call(S.pickFolder); if (d?.[0]) { st.conv.out = d[0]; render(); } },
  async convTools() { await run('Getting converter tools', async () => { await call(S.getTools, ['sfx', 'convert']); st.conv.tools = await call(S.convertStatus); }); },
  async convRun() {
    const c = st.conv;
    if (c.capture && !window.confirm('Capture by installing runs this installer for real: it installs silently for your Windows user into a throwaway folder, the files are copied, then it is uninstalled. Only do this with an installer you trust. Continue?')) return;
    await run('Converting', async () => {
      const r = await call(S.convertRun, c.file, c.out, c.capture);
      c.report = r.report; c.projectFile = r.projectFile;
      toast(`Converted into ${base(r.projectFile)}`);
    });
  },
  async convOpen() { if (st.conv.projectFile && await confirmDiscard()) openResult(await call(S.openPath, st.conv.projectFile)); },
  convShow() { if (st.conv.projectFile) S.reveal(st.conv.projectFile); },
};

async function loadCatalog() { st.catalog = (await S.toolsCatalog()).value || []; st.signtool = ((await S.signStatus()).value || {}).signtool || ''; st.conv.tools = (await S.convertStatus()).value || {}; }

async function run(label, fn) {
  st.busy = label; render();
  try { await fn(); } catch { /* toast already shown */ } finally { st.busy = ''; render(); }
}

function addSources(paths) {
  if (!paths?.length) return;
  for (const p of paths) {
    if (st.p.payload.some((e) => e.source === p)) continue;
    st.p.payload.push({ source: p, dest: '' });
  }
  if (!st.p.mainExe) { const exe = paths.find((p) => /\.exe$/i.test(p)); if (exe) st.p.mainExe = base(exe); }
  changed(); refreshFiles();
}

async function browse(dir) {
  try { st.browse = await call(S.listDir, dir); st.browseSel.clear(); render(); } catch { /* toast shown */ }
}

// ---------- views ----------
function header(title, extra = '') {
  const on = TARGETS.filter((t) => st.p.targets[t.id]).length;
  return `<header class="top">
    <div class="grow"><div class="crumb">${esc(title)} · ${esc(base(st.file))}${st.dirty ? ' · unsaved' : ''}</div>
    <h1>${esc(st.p.name || 'New installer')}</h1></div>
    ${extra}
    <button class="btn" data-act="new">New</button>
    <button class="btn" data-act="open">Open</button>
    <button class="btn" data-act="import">Import</button>
    <div class="menu"><button class="btn" data-act="menu" aria-haspopup="true">Export ▾</button><div class="pop">
      <button data-act="exportProject">Project file (.isproj.json)</button>
      <button data-act="exportBundle">Bundle with payload (.zip)</button>
      <button data-act="exportScripts">Generated scripts (.iss, .nsi, .wxs)</button></div></div>
    <button class="btn" data-act="save" title="Ctrl+S">Save</button>
    <button class="btn primary" data-act="build" ${st.busy ? 'disabled' : ''}>Build ${on} target${on === 1 ? '' : 's'}</button>
  </header>${st.busy ? `<div class="mute running">⏳ ${esc(st.busy)}…</div>` : ''}`;
}

// Turn the flat file list into folder rows and file rows, folders first, with folding.
function treeRows() {
  const root = { dirs: new Map(), files: [] };
  st.files.forEach((f, i) => {
    const parts = f.rel.split(/[\\/]/);
    let node = root;
    let acc = '';
    for (const part of parts.slice(0, -1)) {
      acc = acc ? `${acc}/${part}` : part;
      if (!node.dirs.has(part)) node.dirs.set(part, { path: acc, dirs: new Map(), files: [], size: 0, count: 0 });
      node = node.dirs.get(part);
      node.size += f.size; node.count += 1;
    }
    node.files.push({ i, name: parts[parts.length - 1] });
  });
  const out = [];
  const walk = (node, depth) => {
    for (const [name, d] of [...node.dirs].sort((a, b) => a[0].localeCompare(b[0]))) {
      out.push({ dir: true, name, path: d.path, depth, size: d.size, count: d.count });
      if (!st.collapsed.has(d.path)) walk(d, depth + 1);
    }
    for (const f of node.files.sort((a, b) => a.name.localeCompare(b.name))) out.push({ i: f.i, name: f.name, depth });
  };
  walk(root, 0);
  return out.slice(0, 3000);
}

function payloadCard() {
  const total = st.files.reduce((a, f) => a + f.size, 0);
  const sel = st.files[st.sel];
  const rows = treeRows().map((n) => {
    if (n.dir) {
      const open = !st.collapsed.has(n.path);
      return `<button class="row" data-act="fold" data-path="${esc(n.path)}" aria-expanded="${open}" style="padding-left:${10 + n.depth * 16}px">
        <span class="badge" style="background:#ffd166">${open ? '▾' : '▸'} DIR</span><span class="name">${esc(n.name)}</span><span class="size">${n.count} · ${fmt(n.size)}</span></button>`;
    }
    const f = st.files[n.i];
    const k = kind(f.rel);
    const main = f.rel === st.p.mainExe;
    return `<button class="row${n.i === st.sel ? ' sel' : ''}" data-act="pick" data-i="${n.i}" style="padding-left:${10 + n.depth * 16}px">
      <span class="badge" style="background:${f.missing || f.error ? '#ff8a8a' : tintFor(k)}">${esc(main ? 'MAIN' : k)}</span>
      <span class="name">${esc(n.name)}${f.missing ? ' <span class="bad">(missing)</span>' : ''}${f.error ? ` <span class="bad">(${esc(f.error)})</span>` : ''}</span>
      <span class="size">${f.missing ? '' : fmt(f.size)}</span></button>`;
  }).join('');
  return `<section class="card" aria-label="Payload">
    <div class="cardhead"><h2>Payload</h2><span class="mute">${st.files.length} files · ${fmt(total)}</span>
      <button class="btn small" data-act="refresh" title="Re-read files from disk">↻</button></div>
    <div class="drop" id="drop">Drop files or folders here, or <button class="linkbtn" data-act="addFiles">add files</button> · <button class="linkbtn" data-act="addFolder">add folder</button></div>
    <div class="list" role="list">${rows || '<div class="mute">No files yet. Drop an app folder or a single exe.</div>'}</div>
    ${sel ? `<div class="mute" style="margin-top:10px">Selected <b style="color:#fff">${esc(sel.rel)}</b> installs to <code>{app}\\${esc(sel.rel)}</code>
      ${/\.exe$/i.test(sel.rel) && sel.rel !== st.p.mainExe ? `<button class="btn small" data-act="setMain" data-rel="${esc(sel.rel)}">Make main program</button>` : ''}
      <button class="btn small" data-act="reveal" data-path="${esc(sel.abs)}">Show in Explorer</button></div>` : ''}
  </section>`;
}

function field(label, key, opts = {}) {
  return `<label class="f">${esc(label)}<input data-bind="${key}" value="${esc(st.p[key])}" ${opts.ph ? `placeholder="${esc(opts.ph)}"` : ''} spellcheck="false"></label>`;
}
function check(label, key) {
  const [a, b] = key.split('.');
  const v = b ? st.p[a][b] : st.p[a];
  return `<label><input type="checkbox" data-check="${key}" ${v ? 'checked' : ''}> ${esc(label)}</label>`;
}

function detailsCard() {
  const p = st.p;
  const exes = st.files.filter((f) => /\.exe$/i.test(f.rel)).map((f) => f.rel);
  let body = '';
  if (st.tab === 0) {
    body = `<div class="grid">${field('App name', 'name')}${field('Version', 'version', { ph: '1.0.0' })}${field('Publisher', 'publisher')}
      <label class="f">Main program<select data-bind="mainExe"><option value="">(none)</option>${[...new Set([...exes, p.mainExe].filter(Boolean))].map((e) => `<option ${e === p.mainExe ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></label>
      <label class="f">Install for<select data-bind="scope"><option value="user" ${p.scope === 'user' ? 'selected' : ''}>Current user (no admin)</option><option value="machine" ${p.scope === 'machine' ? 'selected' : ''}>All users (admin)</option></select></label>
      ${field('Install folder', 'installDir', { ph: '{localappdata}\\Programs\\App' })}
      <label class="f">License file<span class="inline"><input value="${esc(p.license)}" readonly placeholder="none"><button class="btn small" data-act="pickLicense">Pick</button>${p.license ? '<button class="btn small" data-act="clearField" data-k="license">✕</button>' : ''}</span></label>
      <label class="f">Icon (.ico)<span class="inline"><input value="${esc(p.icon)}" readonly placeholder="none"><button class="btn small" data-act="pickIcon">Pick</button>${p.icon ? '<button class="btn small" data-act="clearField" data-k="icon">✕</button>' : ''}</span></label>
      ${field('Output folder', 'output', { ph: 'out' })}${field('Output file name', 'outputName', { ph: 'Name-version' })}
      <label class="f">App ID (keeps upgrades linked)<span class="inline"><input value="${esc(p.appId)}" readonly><button class="btn small" data-act="newId" title="New ID makes a separate app">New</button></span></label></div>
      <p class="mute">Folder constants: <code>{localappdata}</code>, <code>{programfiles}</code>, <code>{userappdata}</code>, <code>{commonappdata}</code>. They are translated for every installer type.</p>`;
  } else if (st.tab === 1) {
    body = `<div class="checks">${check('Start menu shortcut', 'shortcuts.startMenu')}${check('Desktop shortcut', 'shortcuts.desktop')}${check('Add install folder to PATH', 'addToPath')}${check('Launch when setup finishes', 'launchAfter')}</div>
      <p class="mute">Shortcuts point at the main program${p.mainExe ? ` (<code>${esc(p.mainExe)}</code>)` : ', which is not set yet'}. PATH changes only touch this app's own entry and are removed on uninstall.</p>`;
  } else if (st.tab === 2) {
    body = `<table><thead><tr><th>Source</th><th>Install under</th><th></th></tr></thead><tbody>${p.payload.map((e, i) => `<tr>
      <td><input data-entry="${i}" data-k="source" value="${esc(e.source)}" spellcheck="false"></td>
      <td><input data-entry="${i}" data-k="dest" value="${esc(e.dest)}" placeholder="(app folder root)" spellcheck="false"></td>
      <td><button class="btn small danger" data-act="removeEntry" data-i="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</tbody></table>
      <p class="mute">A folder source adds everything inside it. Relative sources are relative to the project file.</p>`;
  } else if (st.tab === 3) {
    body = `<table><thead><tr><th>Root</th><th>Key</th><th>Name</th><th>Type</th><th>Value</th><th></th></tr></thead><tbody>${p.registry.map((r, i) => `<tr>
      <td><select data-reg="${i}" data-k="root">${['HKCU', 'HKLM'].map((x) => `<option ${x === r.root ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
      <td><input data-reg="${i}" data-k="key" value="${esc(r.key)}" spellcheck="false"></td>
      <td><input data-reg="${i}" data-k="name" value="${esc(r.name)}" spellcheck="false"></td>
      <td><select data-reg="${i}" data-k="type">${['string', 'dword'].map((x) => `<option ${x === r.type ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
      <td><input data-reg="${i}" data-k="value" value="${esc(r.value)}" spellcheck="false"></td>
      <td><button class="btn small danger" data-act="delReg" data-i="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</tbody></table>
      <button class="btn small" data-act="addReg" style="margin-top:10px">Add value</button>
      <p class="mute">Values are written on install and removed on uninstall. Per-user installs should use HKCU.</p>`;
  } else if (st.tab === 4) {
    body = `<table><thead><tr><th>Variable</th><th>Change</th><th>Value</th><th></th></tr></thead><tbody>${p.env.map((e, i) => `<tr>
      <td><input data-list="env" data-i="${i}" data-k="name" value="${esc(e.name)}" spellcheck="false" placeholder="MYAPP_HOME" aria-label="Variable name"></td>
      <td><select data-list="env" data-i="${i}" data-k="mode" aria-label="Change">${[['set', 'Set to'], ['append', 'Add to end'], ['prepend', 'Add to front']].map(([v, n]) => `<option value="${v}" ${v === e.mode ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><input data-list="env" data-i="${i}" data-k="value" value="${esc(e.value)}" spellcheck="false" placeholder="{app}\\bin" aria-label="Value"></td>
      <td><button class="btn small danger" data-act="delItem" data-list="env" data-i="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</tbody></table>
      <button class="btn small" data-act="addItem" data-list="env" style="margin-top:10px">Add variable</button>
      <p class="mute"><code>{app}</code> is the install folder. Variables go to ${p.scope === 'machine' ? 'the machine environment (all users)' : 'your user environment'}. "Add to end" and "Add to front" treat the variable as a ;-separated list, like PATH, and uninstall removes only that entry; "Set to" is removed on uninstall. Built into Inno Setup, NSIS and MSI.</p>`;
  } else if (st.tab === 5) {
    body = `<table><thead><tr><th>Extension</th><th>Description</th><th>Icon in the app folder</th><th></th></tr></thead><tbody>${p.associations.map((a, i) => `<tr>
      <td><input data-list="associations" data-i="${i}" data-k="ext" value="${esc(a.ext)}" spellcheck="false" placeholder=".myext" aria-label="Extension"></td>
      <td><input data-list="associations" data-i="${i}" data-k="description" value="${esc(a.description)}" placeholder="${esc(p.name)} file" aria-label="Description"></td>
      <td><input data-list="associations" data-i="${i}" data-k="icon" value="${esc(a.icon)}" spellcheck="false" placeholder="main program icon" aria-label="Icon"></td>
      <td><button class="btn small danger" data-act="delItem" data-list="associations" data-i="${i}" aria-label="Remove">✕</button></td></tr>`).join('')}</tbody></table>
      <button class="btn small" data-act="addItem" data-list="associations" style="margin-top:10px">Add file type</button>
      <p class="mute">Double-clicking a file of this type opens ${p.mainExe ? `<code>${esc(p.mainExe)}</code>` : 'the main program (not set yet)'} with the file. The app is also listed under Open with. Uninstall removes it and only clears the extension if it still points at this app. Built into Inno Setup, NSIS and MSI.</p>`;
  } else if (st.tab === 6) {
    body = `${p.scope === 'machine' ? '' : '<p class="warn">Services need an all-users install. Switch "Install for" on the General tab to All users.</p>'}
      <table><thead><tr><th>Service name</th><th>Display name</th><th>Program</th><th>Arguments</th><th>Start</th><th></th></tr></thead><tbody>${p.services.map((v, i) => `<tr>
      <td><input data-list="services" data-i="${i}" data-k="name" value="${esc(v.name)}" spellcheck="false" aria-label="Service name"></td>
      <td><input data-list="services" data-i="${i}" data-k="displayName" value="${esc(v.displayName)}" aria-label="Display name"></td>
      <td><select data-list="services" data-i="${i}" data-k="exe" aria-label="Program"><option value="">(pick)</option>${[...new Set([...exes, v.exe].filter(Boolean))].map((e) => `<option ${e === v.exe ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></td>
      <td><input data-list="services" data-i="${i}" data-k="args" value="${esc(v.args)}" spellcheck="false" aria-label="Arguments"></td>
      <td><select data-list="services" data-i="${i}" data-k="start" aria-label="Start type">${[['auto', 'Automatic'], ['demand', 'Manual'], ['disabled', 'Disabled']].map(([k, n]) => `<option value="${k}" ${k === v.start ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><button class="btn small danger" data-act="delItem" data-list="services" data-i="${i}" aria-label="Remove">✕</button></td></tr>
      <tr><td colspan="6"><input data-list="services" data-i="${i}" data-k="description" value="${esc(v.description)}" placeholder="Description shown in Services" aria-label="Description"></td></tr>`).join('')}</tbody></table>
      <button class="btn small" data-act="addItem" data-list="services" style="margin-top:10px">Add service</button>
      <p class="mute">The program must be a real Windows service. Setup registers it, starts it when the start type is Automatic, and uninstall stops and removes it before deleting files. Inno Setup and NSIS use sc.exe; MSI uses ServiceInstall and ServiceControl.</p>`;
  } else if (st.tab === 7) {
    const c = p.conditions;
    body = `<h3 class="sub">Launch conditions</h3>
      <div class="condrow"><label class="f">Minimum Windows<select data-cond="minWindows">${[['', 'Any supported'], ['10', 'Windows 10'], ['11', 'Windows 11']].map(([v, n]) => `<option value="${v}" ${v === c.minWindows ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-check="conditions.x64Only" ${c.x64Only ? 'checked' : ''}> 64-bit Windows only</label></div>
      <h3 class="sub">Required runtimes</h3>
      <p class="mute">Setup checks the registry before installing. If a runtime is missing it says which one, offers to open the official download page, and stops without changing anything.</p>
      ${PREREQS.map(([id, name, rule]) => `<label class="chk"><input type="checkbox" data-prereq="${id}" ${p.prereqs.includes(id) ? 'checked' : ''}> ${name} <span class="mute">(${rule})</span></label>`).join('')}
      <h3 class="sub">Custom actions</h3>
      <table class="actions"><thead><tr><th>When</th><th>Program</th><th>Wait</th><th></th></tr></thead><tbody>${p.actions.map((a, i) => `<tr>
      <td><select data-list="actions" data-i="${i}" data-k="when" aria-label="When">${[['install', 'After install'], ['uninstall', 'Before uninstall']].map(([v, n]) => `<option value="${v}" ${v === a.when ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
      <td><select data-list="actions" data-i="${i}" data-k="exe" aria-label="Program"><option value="">(pick)</option>${[...new Set([...exes, a.exe].filter(Boolean))].map((e) => `<option ${e === a.exe ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select></td>
      <td><input type="checkbox" data-list="actions" data-i="${i}" data-k="wait" ${a.wait ? 'checked' : ''} aria-label="Wait for it to finish"></td>
      <td><button class="btn small danger" data-act="delItem" data-list="actions" data-i="${i}" aria-label="Remove">✕</button></td></tr>
      <tr><td colspan="4"><input data-list="actions" data-i="${i}" data-k="args" value="${esc(a.args)}" spellcheck="false" placeholder="Arguments, for example --setup" aria-label="Arguments"></td></tr>`).join('')}</tbody></table>
      <button class="btn small" data-act="addItem" data-list="actions" style="margin-top:10px">Add action</button>
      <p class="mute">Actions run a program from the install folder, hidden, in the install folder. With Wait on, a failure stops setup (MSI rolls back). Built into Inno Setup, NSIS and MSI.</p>`;
  } else if (st.tab === 8) {
    const b = p.branding;
    const pic = (k, label, size) => `<label class="f">${label} <span class="mute">(${size}, .bmp)</span><span class="inline"><input value="${esc(b[k])}" readonly placeholder="tool default"><button class="btn small" data-act="pickBmp" data-k="${k}">Pick</button>${b[k] ? `<button class="btn small" data-act="clearBmp" data-k="${k}" aria-label="Clear">✕</button>` : ''}</span></label>`;
    body = `<h3 class="sub">Setup languages</h3>
      <p class="mute">Inno Setup and NSIS show a language picker when you choose more than one, and start in the Windows language when it is on the list. An MSI carries one interface language: the first one in this list (${esc(LANGS.find((l) => p.languages.includes(l.id))?.name || 'English')}).</p>
      <div class="langs">${LANGS.map((l) => `<label class="chk"><input type="checkbox" data-lang="${l.id}" ${p.languages.includes(l.id) ? 'checked' : ''}> ${esc(l.name)}</label>`).join('')}</div>
      <h3 class="sub">Wizard pictures</h3>
      <div class="grid">${pic('wizardImage', 'Side picture', '164 × 314')}${pic('headerImage', 'Header picture', '150 × 57')}</div>
      <p class="mute">The side picture shows on the welcome and finish pages, the header picture on every other page. Inno Setup, NSIS and the MSI wizard all use them. Leave empty for each tool's own artwork.</p>
      <h3 class="sub" id="theme">Colour theme</h3>
      <div class="ptiles" role="radiogroup" aria-label="Palette">${THEMES.map(([id, name, a, c]) => `<button class="ptile ${p.theme.palette === id ? 'on' : ''}" role="radio" aria-checked="${p.theme.palette === id}" data-act="setTheme" data-k="palette" data-v="${id}"><span class="sw" style="background:linear-gradient(135deg,${a} 50%,${c} 50%)"></span>${name}</button>`).join('')}</div>
      <div class="grid">
      <label class="f">Light or dark<select data-theme="mode">${[['light', 'Light'], ['dark', 'Dark'], ['dynamic', 'Follow Windows']].map(([v, n]) => `<option value="${v}" ${v === p.theme.mode ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Wizard style<select data-theme="style">${[['modern', 'Modern'], ['classic', 'Classic']].map(([v, n]) => `<option value="${v}" ${v === p.theme.style ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Background colour<span class="inline"><input type="color" data-theme="backColor" value="${esc(p.theme.backColor || '#ffffff')}" aria-label="Background colour">${p.theme.backColor ? `<code>${esc(p.theme.backColor)}</code><button class="btn small" data-act="setTheme" data-k="backColor" data-v="" aria-label="Clear background colour">✕</button>` : '<span class="mute">none</span>'}</span></label>
      </div>
      <p class="mute">Inno Setup uses all of these (palettes need Inno Setup 7). A background colour picks readable text for itself: a dark colour switches the wizard to dark, a light one to light, and with Follow Windows it is only used in the matching Windows mode. NSIS can only colour its header and welcome panel, so it takes the background colour, or a dark grey in Dark mode. The MSI wizard keeps the Windows look. Swatches are a rough preview.</p>`;
  } else if (st.tab === 10) {
    const inp = p.inputs;
    const key = ['Software', p.publisher, p.name].filter((x) => x && String(x).trim()).join('\\');
    body = `<div class="grid">
      <label class="f">Page title<input data-inp="title" value="${esc(inp.title)}" placeholder="Settings"></label>
      <label class="f">Page description<input data-inp="description" value="${esc(inp.description)}" placeholder="Enter the settings for ${esc(p.name)}."></label>
      </div>
      <div class="fieldlist">${inp.fields.map((f, i) => `<div class="fieldrow" role="group" aria-label="Field ${i + 1}">
      <label class="f">Name<input data-fld="${i}" data-k="name" value="${esc(f.name)}" spellcheck="false" placeholder="ServerUrl"></label>
      <label class="f wide">Label<input data-fld="${i}" data-k="label" value="${esc(f.label)}" placeholder="Server address"></label>
      <button class="btn small danger rm" data-act="delField" data-i="${i}" aria-label="Remove field ${i + 1}">✕</button>
      <label class="f">Type<select data-fldtype="${i}">${[['text', 'Text'], ['checkbox', 'Checkbox'], ['choice', 'Choice']].map(([v, n]) => `<option value="${v}" ${v === (f.type || 'text') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f wide">Default${f.type === 'checkbox'
        ? `<select data-fld="${i}" data-k="default"><option value="1" ${f.default === '1' ? 'selected' : ''}>On</option><option value="0" ${f.default !== '1' ? 'selected' : ''}>Off</option></select>`
        : f.type === 'choice'
          ? `<select data-fld="${i}" data-k="default">${(f.choices || []).map((c) => `<option ${c === f.default ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`
          : `<input data-fld="${i}" data-k="default" value="${esc(f.default)}">`}</label>
      ${!f.type || f.type === 'text' ? `<label class="chk hide"><input type="checkbox" data-fldchk="${i}" ${f.hidden ? 'checked' : ''}> Hide typing</label>` : '<span></span>'}
      ${f.type === 'choice' ? `<label class="f full">Choices, separated by commas<input data-fldchoices="${i}" value="${esc((f.choices || []).join(', '))}"></label>` : ''}
      </div>`).join('')}</div>
      ${inp.fields.length < 8 ? '<button class="btn small" data-act="addField" style="margin-top:10px">Add field</button>' : ''}
      <p class="mute">Adds a page after the folder page in Inno Setup and NSIS. Each answer is saved as a text value under <code>${esc(key)}</code> and removed on uninstall. Silent installs take <code>/Name=value</code> (Inno Setup, NSIS) or <code>NAME=value</code> (MSI); otherwise the value from an earlier install, then the default, is used. The MSI wizard shows no extra page. A checkbox saves 1 or 0 and a choice saves the picked text. More than four fields are laid out in two columns. Hidden answers are still stored as plain registry text, so do not use this for passwords.</p>`;
  } else if (st.tab === 11) {
    const pages = cpages();
    if (st.cpage >= pages.length) st.cpage = Math.max(0, pages.length - 1);
    const pg = pages[st.cpage];
    if (pg && st.cctl >= pg.controls.length) st.cctl = Math.max(0, pg.controls.length - 1);
    const c = pg && pg.controls[st.cctl];
    const TN = { label: 'Label', text: 'Text box', checkbox: 'Checkbox', choice: 'Choice' };
    const list = `<div class="cplist" role="list" aria-label="Custom pages">${pages.map((x, i) => `<button role="listitem" class="cpitem ${i === st.cpage ? 'on' : ''}" data-act="pickPage" data-i="${i}" aria-current="${i === st.cpage}"><b>${esc(x.title || `Page ${i + 1}`)}</b><span class="mute">${x.controls.length} control${x.controls.length === 1 ? '' : 's'}</span></button>`).join('')}
      ${pages.length < 4 ? '<button class="btn small" data-act="addPage">Add page</button>' : ''}</div>`;
    const area = pg ? `<div class="grid">
      <label class="f">Page title<input data-cp="title" value="${esc(pg.title)}"></label>
      <label class="f">Page description<input data-cp="description" value="${esc(pg.description)}"></label>
      </div>
      <div class="ctlbar">${pg.controls.length < 12 ? Object.entries(TN).map(([t, n]) => `<button class="btn small" data-act="addCtl" data-t="${t}">+ ${n}</button>`).join('') : '<span class="mute">12 controls is the limit for one page.</span>'}<button class="btn small danger" data-act="delPage">Remove page</button></div>
      <div class="larea" role="group" aria-label="Page area. Drag a control, or select it and use the arrow keys.">${pg.controls.map((x, i) => `<button class="lbox t-${x.type} ${i === st.cctl ? 'on' : ''}" data-act="pickCtl" data-i="${i}" style="left:${x.x}%;top:${x.y}%;width:${x.w}%" aria-label="${esc(TN[x.type])} ${esc(x.name || x.label)}, X ${x.x}%, Y ${x.y}%, width ${x.w}%">${esc(ctlFace(x))}</button>`).join('')}</div>
      <p class="mute">A drawing of the page area: the real wizard uses the Windows look and your theme. Positions are percent of the page area, so the layout keeps its shape at every display scale.</p>` : '<p class="mute">No custom pages yet. A custom page sits after the settings page (or the folder page), and you place each control on it yourself.</p>';
    const props = c ? `<div class="cprops" id="cprops" role="group" aria-label="Selected control">
      <label class="f">Type<select data-cctype="1">${Object.entries(TN).map(([v, n]) => `<option value="${v}" ${v === c.type ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${c.type === 'label' ? '' : `<label class="f">Name<input data-cc="name" value="${esc(c.name)}" spellcheck="false"></label>`}
      ${c.type === 'label' || c.type === 'checkbox' ? `<label class="f">Text<input data-cc="label" value="${esc(c.label)}"></label>` : ''}
      ${c.type === 'label' ? '' : `<label class="f">Default${c.type === 'checkbox'
        ? `<select data-cc="default"><option value="1" ${c.default === '1' ? 'selected' : ''}>On</option><option value="0" ${c.default !== '1' ? 'selected' : ''}>Off</option></select>`
        : c.type === 'choice' ? `<select data-cc="default">${(c.choices || []).map((o) => `<option ${o === c.default ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>` : `<input data-cc="default" value="${esc(c.default)}">`}</label>`}
      ${c.type === 'choice' ? `<label class="f">Choices, separated by commas<input data-ccchoices="1" value="${esc((c.choices || []).join(', '))}"></label>` : ''}
      ${c.type === 'text' ? `<label class="chk"><input type="checkbox" data-cchk="1" ${c.hidden ? 'checked' : ''}> Hide typing</label>` : ''}
      <div class="xyw">${['x', 'y', 'w'].map((k) => `<label class="f">${{ x: 'X %', y: 'Y %', w: 'Width %' }[k]}<input type="number" min="0" max="${k === 'y' ? 92 : 100}" data-cc="${k}" value="${c[k]}"></label>`).join('')}</div>
      <button class="btn small danger" data-act="delCtl">Remove control</button></div>` : '';
    body = `<div class="cpwrap">${list}<div class="cpmain">${area}</div>${props}</div>
      <p class="mute">Up to 4 pages of up to 12 controls, after the settings page in Inno Setup and NSIS. Named controls save under the same registry key as the settings page and take <code>/Name=value</code> on the command line (<code>NAME=value</code> for an MSI, which shows no extra page). Labels need no name.</p>`;
  } else {
    const s = p.sign;
    body = `<label class="chk"><input type="checkbox" data-check="sign.enabled" ${s.enabled ? 'checked' : ''}> Sign the installers</label>
      <p class="mute">${st.signtool ? `signtool: <code>${esc(st.signtool)}</code>` : '<span class="warn">signtool was not found. Install the Windows SDK signing tools to sign.</span>'}</p>
      <div class="grid">
      <label class="f">Certificate from<select data-sign="mode">${[['store', 'My certificate store (thumbprint)'], ['pfx', 'A .pfx file']].map(([v, n]) => `<option value="${v}" ${v === s.mode ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      ${s.mode === 'store'
        ? `<label class="f">Thumbprint<input data-sign="thumbprint" value="${esc(s.thumbprint)}" spellcheck="false" placeholder="40 hex characters"></label>`
        : `<label class="f">Certificate file<span class="inline"><input value="${esc(s.pfx)}" readonly placeholder="none"><button class="btn small" data-act="pickPfx">Pick</button></span></label>
           <label class="f">Password for this session<input type="password" data-signpw value="${esc(st.signPw)}" autocomplete="off" placeholder="or set ${esc(s.passwordEnv)}"></label>
           <label class="f">Password variable<input data-sign="passwordEnv" value="${esc(s.passwordEnv)}" spellcheck="false"></label>`}
      <label class="f">Timestamp server<input data-sign="timestamp" value="${esc(s.timestamp)}" spellcheck="false" placeholder="none (signature ends with the certificate)"></label>
      <label class="f">Description<input data-sign="description" value="${esc(s.description)}" placeholder="${esc(p.name)}"></label>
      </div>
      <p class="mute">Every installer is signed (the portable zip holds nothing to sign): Inno Setup and NSIS sign the setup and its uninstaller while building, Squirrel signs Setup.exe and the app's programs, and the MSI and self-extractor are signed afterwards. Each output is checked for a signature before it counts as built. The password is never saved in the project; it is kept in memory until you close the app, or read from the password variable.</p>`;
  }
  return `<section class="card" aria-label="Setup details" style="flex-grow:1.4">
    <div class="tabs" role="tablist" id="tabs">${TABS.map((t, i) => `<button role="tab" aria-selected="${i === st.tab}" data-act="tab" data-i="${i}">${t}</button>`).join('')}</div>${body}</section>`;
}

function targetsCard() {
  return `<section class="card" aria-label="Targets" style="flex-grow:.8">
    <div class="cardhead"><h2>Build targets</h2>${Object.values(st.tools).some((t) => !t.ready) ? '<button class="btn small" data-act="getTools">Get tools</button>' : ''}</div>
    ${TARGETS.map((t) => {
      const on = st.p.targets[t.id]; const ready = st.tools[t.id]?.ready;
      return `<button class="target${on ? ' on' : ''}" data-act="toggleTarget" data-id="${t.id}" aria-pressed="${!!on}">
        <span class="tile" style="background:${t.tint}">${t.short}</span>
        <span class="grow"><b style="display:block;font-size:14px">${t.name}</b><span class="mute">${t.out}${ready === false ? ' · <span class="warn">tool missing</span>' : ''}</span></span>
        <span class="state" style="color:${on ? 'var(--accent)' : '#6b7290'}">${on ? 'On' : 'Off'}</span></button>`;
    }).join('')}</section>`;
}

function explorerCard() {
  const b = st.browse;
  const rows = b ? b.entries.map((e) => `<button class="row${st.browseSel.has(e.path) ? ' sel' : ''}" data-act="browsePick" data-path="${esc(e.path)}" ${e.dir ? `data-dbl="${esc(e.path)}"` : ''} draggable="true">
      <span class="badge" style="background:${e.dir ? '#ffd166' : tintFor(kind(e.name))}">${e.dir ? 'DIR' : esc(kind(e.name))}</span><span class="name">${esc(e.name)}</span><span class="size">${e.dir ? '' : fmt(e.size)}</span></button>`).join('') : '';
  return `<section class="card wide explorer" aria-label="Browse this computer">
    <div class="cardhead"><h2>Browse this computer</h2><span class="mute">Double-click a folder to open it. Select items, then add them, or drag them onto Payload.</span></div>
    <div class="path">${st.drives.map((d) => `<button class="btn small" data-act="browseTo" data-path="${esc(d)}">${esc(d.length > 4 ? 'Home' : d)}</button>`).join('')}
      <button class="btn small" data-act="browseUp" ${b?.parent ? '' : 'disabled'}>↑ Up</button>
      <input id="browsePath" value="${esc(b?.dir || '')}" aria-label="Folder path" spellcheck="false">
      <button class="btn small primary" data-act="addBrowsed" ${st.browseSel.size ? '' : 'disabled'}>Add ${st.browseSel.size || ''} to installer</button></div>
    <div class="list" style="max-height:260px">${rows || '<div class="mute">Pick a drive above.</div>'}</div></section>`;
}

function workspaceView() {
  return header('Project') + `<div class="cols">${payloadCard()}${detailsCard()}${targetsCard()}</div>${explorerCard()}`;
}

function flowView() {
  const pg = PAGES.find((x) => x.id === st.page) || PAGES[0];
  const on = (x) => x.fixed || st.p.pages[x.id];
  const p = st.p;
  const preview = {
    welcome: `<h3 style="margin:0 0 8px">Welcome to the ${esc(p.name)} Setup</h3>This will install ${esc(p.name)} ${esc(p.version)} on your computer.`,
    license: p.license ? `<b>License agreement</b><p>Please read the following license: <i>${esc(base(p.license))}</i></p><label><input type="radio"> I accept the agreement</label>` : '<span style="color:#a00">No license file is set, so this page is skipped even when on.</span>',
    folder: `<b>Select destination location</b><p>Setup will install ${esc(p.name)} into:</p><div style="border:1px solid #999;padding:4px 6px;background:#fff">${esc(p.installDir)}</div>`,
    shortcuts: `<b>Additional shortcuts</b><p><label><input type="checkbox" ${p.shortcuts.startMenu ? 'checked' : ''} disabled> Start menu</label><br><label><input type="checkbox" ${p.shortcuts.desktop ? 'checked' : ''} disabled> Desktop</label></p>`,
    installing: `<b>Installing</b><p>${st.files.length} files</p><div style="height:14px;background:#ddd;border-radius:3px"><div style="width:62%;height:100%;background:#06b025"></div></div>`,
    finish: `<h3 style="margin:0 0 8px">Completing the ${esc(p.name)} Setup</h3>${p.launchAfter && p.mainExe ? `<label><input type="checkbox" checked disabled> Launch ${esc(p.name)}</label>` : 'Click Finish to exit.'}`,
  }[pg.id];
  return header('Setup flow') + `<div class="cols">
    <section class="card wide flow" aria-label="Setup pages">
      <div class="cardhead"><h2>Setup pages</h2><span class="mute">Click a page to preview it. Use its switch to turn it on or off. The order is fixed by Windows setup conventions.</span></div>
      <div class="nodes" id="nodes">${PAGES.map((x, i) => `<div class="node ${on(x) ? 'on' : 'off'}${x.fixed ? ' fixed' : ''}" role="group" aria-label="${x.name}">
        <button class="linkbtn" data-act="previewPage" data-id="${x.id}" style="color:inherit;text-align:left"><b>${i + 1}. ${x.name}</b><span class="mute">${x.text}</span></button>
        <div style="margin-top:8px">${x.fixed ? '<span class="mute">always on</span>' : `<label class="mute"><input type="checkbox" data-page="${x.id}" ${st.p.pages[x.id] ? 'checked' : ''}> show this page</label>`}</div></div>`).join('')}</div>
    </section>
    <section class="card" aria-label="Preview"><div class="cardhead"><h2>${esc(pg.name)}</h2></div>
      <span class="demo">Preview only. This drawing is not the built installer.</span>
      <div class="wizard"><div class="bar"><b>${esc(p.name)} Setup</b></div><div class="body">${preview}</div><div class="foot"><span>&lt; Back</span><span>${pg.id === 'finish' ? 'Finish' : pg.id === 'installing' ? 'Cancel' : 'Next &gt;'}</span></div></div>
      <p class="mute">Silent installs skip every page. The 7-Zip self-extractor and zip have no pages; MSI shows the folder page or a minimal page.</p></section></div>`;
}

function buildView() {
  const rows = TARGETS.filter((t) => st.p.targets[t.id]).map((t) => {
    const r = st.results.find((x) => x.target === t.id);
    const tr = st.tests?.find((x) => x.target === t.id);
    return `<tr><td><span class="tile" style="background:${t.tint};display:inline-flex;width:42px">${t.short}</span></td><td><b>${t.name}</b></td>
      <td>${r ? (r.ok ? `<span class="good">built</span>${r.signed ? ' <span class="good">· signed</span>' : ''} ${fmt(r.size)} · ${r.ms} ms<br><span class="mute">sha256 ${esc(r.sha256.slice(0, 16))}…</span>` : `<span class="bad">failed</span> <span class="mute">${esc(r.error)}</span>`) : '<span class="mute">not built</span>'}</td>
      <td>${tr ? (tr.ok ? `<span class="good">passed</span> <span class="mute">${esc(tr.detail)}</span>` : `<span class="bad">failed</span> <span class="mute">${esc(tr.detail)}</span>`) : '<span class="mute">not tested</span>'}</td>
      <td><button class="btn small" data-act="buildOne" data-id="${t.id}" ${st.busy ? 'disabled' : ''}>Build</button>
      ${r?.ok ? `<button class="btn small" data-act="openOut" data-path="${esc(r.output)}">Show</button>` : ''}</td></tr>`;
  }).join('');
  return header('Build') + `<div class="cols">
    <section class="card wide"><div class="cardhead"><h2>Outputs</h2>
      <button class="btn primary" data-act="build" ${st.busy ? 'disabled' : ''}>Build all</button>
      <button class="btn" data-act="test" ${st.busy ? 'disabled' : ''}>Install test</button>
      <button class="btn" data-act="openOutFolder" ${st.file ? '' : 'disabled'}>Open output folder</button></div>
      <table><thead><tr><th></th><th>Target</th><th>Build</th><th>Install test</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="mute">Turn on at least one target.</td></tr>'}</tbody></table>
      ${toolLine()}</section>
    ${squirrelCard()}
    <section class="card wide"><div class="cardhead"><h2>Live log</h2><button class="btn small" data-act="clearLog">Clear</button></div>
      <div class="log" id="log">${st.log.map((l) => `<div>${l.t ? `<span class="t">[${esc(l.t)}]</span> ` : ''}${esc(l.line)}</div>`).join('')}</div></section></div>`;
}

function diskView() {
  const d = st.disk;
  return header('Virtual disk') + `<div class="cols">
    <section class="card"><div class="cardhead"><h2>Payload disk</h2></div>
      <p class="mute">Create a virtual disk, drop files into it with File Explorer like a USB stick, then copy it into the project. Attaching a disk needs administrator rights, so Windows will ask you to approve it each time.</p>
      <div class="grid"><label class="f">Size (MB)<input type="number" min="16" step="16" data-disk="size" value="${esc(d.size)}"></label><label class="f">Label<input data-disk="label" value="${esc(d.label)}" maxlength="32"></label></div>
      <div class="checks"><button class="btn primary" data-act="diskNew" ${st.busy ? 'disabled' : ''}>Create and open</button><button class="btn" data-act="diskAttach" ${st.busy ? 'disabled' : ''}>Attach existing</button></div>
      ${d.root ? `<p>Attached: <code>${esc(d.file)}</code> on <b>${esc(d.root)}</b></p><div class="checks">
        <button class="btn" data-act="diskOpen">Open in Explorer</button><button class="btn primary" data-act="diskSync" ${st.busy ? 'disabled' : ''}>Copy into project</button><button class="btn danger" data-act="diskDetach" ${st.busy ? 'disabled' : ''}>Detach</button></div>` : '<p class="mute">No disk attached.</p>'}</section>
    <section class="card"><div class="cardhead"><h2>No-admin option</h2></div>
      <p class="mute">A plain <code>staging</code> folder next to the project file. It opens in File Explorer and is included in the installer as is. No prompt needed.</p>
      <button class="btn" data-act="staging">Open staging folder</button> <button class="btn" data-act="refresh">Refresh payload</button></section></div>`;
}

function convertView() {
  const c = st.conv;
  const ready = Object.values(c.tools).length && Object.values(c.tools).every((t) => t.ready);
  const r = c.report;
  return header('Convert') + `<div class="cols">
    <section class="card"><div class="cardhead"><h2>Installer to project</h2>${ready ? '' : '<button class="btn small" data-act="convTools">Get tools</button>'}</div>
      <p class="mute">Pick an existing installer or package. Its files and settings become a new project you can rebuild into any target. Nothing is run unless you turn on capture.</p>
      <div class="checks"><button class="btn primary" data-act="convPick" ${st.busy ? 'disabled' : ''}>Choose installer</button></div>
      ${c.file ? `<p><code>${esc(c.file)}</code><br>${c.kind ? `Detected: <b>${esc(c.kind.label)}</b>` : '<span class="mute">Detecting...</span>'}</p>` : '<p class="mute">No installer chosen.</p>'}
      <label class="f">Output folder<input id="convOut" value="${esc(c.out)}" readonly></label>
      <div class="checks"><button class="btn small" data-act="convOut">Change</button></div>
      <div class="checks"><label><input type="checkbox" data-conv="capture" ${c.capture ? 'checked' : ''}> Capture by installing (for Inno Setup 7 and other installers no tool can read; runs the installer)</label></div>
      <div class="checks"><button class="btn primary" data-act="convRun" ${!c.file || !c.kind?.format || st.busy ? 'disabled' : ''}>Convert</button></div>
      <p class="mute">Tools: ${Object.entries(c.tools).map(([k, v]) => `${k} ${v.ready ? `<span class="good">ready</span> ${esc(v.version)}` : '<span class="warn">missing</span>'}`).join(' · ') || 'checking'}</p></section>
    <section class="card"><div class="cardhead"><h2>${r ? `Result: ${esc(r.project.name)} ${esc(r.project.version)}` : 'Formats read'}</h2>${r ? '<button class="btn small" data-act="convShow">Show</button><button class="btn small primary" data-act="convOpen">Open project</button>' : ''}</div>
      ${r ? `<p class="mute">${r.files.length} files · main program ${esc(r.project.mainExe || 'none found')} · source sha256 ${esc(r.sourceSha256.slice(0, 16))}…</p>
        <h3>Read</h3><ul>${r.read.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <h3>Not carried over</h3><ul>${(r.notRead.length ? r.notRead : ['Nothing noted']).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <p class="mute">The full list with every file's SHA-256 is in conversion-report.md beside the project.</p>`
      : `<table><tbody>${FORMATS.map(([n, t]) => `<tr><td><b>${n}</b></td><td class="mute">${t}</td></tr>`).join('')}</tbody></table>`}</section>
    <section class="card wide"><div class="cardhead"><h2>Log</h2></div><div class="log" id="log">${st.log.filter((l) => l.t === 'convert').map((l) => `<div>${esc(l.line)}</div>`).join('')}</div></section></div>`;
}

function toolLine() {
  const ids = Object.keys(st.tools);
  const ready = ids.filter((k) => st.tools[k].ready).length;
  return `<div class="toolline"><span><b>${ready} of ${ids.length}</b> build toolchains ready</span>${ready < ids.length ? '<button class="btn small primary" data-act="getTools">Get missing tools</button>' : '<span class="good">all set</span>'}<button class="btn small" data-view="tools">Tools page</button></div>`;
}

function startView() {
  return header('Start') + `<div class="cols">
    <section class="card wide"><div class="cardhead"><h2>Start a new installer</h2></div>
      <div class="templates">${TEMPLATES.map((t) => `<button class="tpl" data-act="template" data-id="${t.id}"><b>${esc(t.name)}</b><span class="mute">${esc(t.text)}</span>
        <span class="chips">${t.targets.map((id) => { const x = TARGETS.find((y) => y.id === id); return `<span class="tile" style="background:${x.tint}">${x.short}</span>`; }).join('')}</span></button>`).join('')}</div>
      ${toolLine()}</section>
    <section class="card"><div class="cardhead"><h2>Recent projects</h2><button class="btn small" data-act="open">Open…</button></div>
      <div class="list">${st.recent.slice(0, 8).map((f) => `<button class="row" data-act="openRecent" data-file="${esc(f)}"><span class="badge" style="background:#22c3ee">PRJ</span><span class="name">${esc(base(f))}</span><span class="size">${esc(f.replace(/[\\/][^\\/]+$/, ''))}</span></button>`).join('') || '<div class="mute">Nothing yet. Pick a starting point above.</div>'}</div></section>
    <section class="card"><div class="cardhead"><h2>Bring in what you have</h2></div>
      <p class="mute">Already have an installer from another tool? Convert reads MSI, NSIS, Inno Setup, Squirrel, 7-Zip and zip into a project. A project file or bundle zip opens with Import.</p>
      <div class="checks"><button class="btn" data-view="convert">Convert an installer</button><button class="btn" data-act="import">Import project or bundle</button></div></section></div>`;
}

function progressFor(src) {
  const pr = st.prog[src.file];
  if (!pr) return '';
  const pct = pr.total ? Math.min(100, Math.round((pr.got / pr.total) * 100)) : 0;
  return `<div class="prog" role="progressbar" aria-label="Downloading ${esc(src.file)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pr.total ? pct : 30}%"${pr.total ? '' : ' class="indet"'}></i></div><span class="mute">${fmt(pr.got)}${pr.total ? ` of ${fmt(pr.total)} · ${pct}%` : ''}</span>`;
}

function toolsView() {
  const group = (g, title, note) => `<section class="card wide"><div class="cardhead"><h2>${title}</h2><span class="mute">${note}</span></div>
    <table class="tools"><thead><tr><th>Tool</th><th>Version</th><th>State</th><th>Source and pinned SHA-256</th><th></th></tr></thead><tbody>
    ${st.catalog.filter((t) => t.group === g).map((t) => `<tr><td><b>${esc(t.name)}</b><br><span class="mute">${esc(t.purpose)}</span></td>
      <td>${esc(t.version)}</td>
      <td>${t.ready ? `<span class="good">installed</span><br><span class="mute path">${esc(t.path || '')}</span>` : '<span class="warn">not installed</span>'}</td>
      <td>${t.sources.map((src) => `<div class="src"><span>${esc(src.host)}</span> <code>${esc(src.file || 'dotnet tool install wix')}</code>${src.sha256 ? `<br><span class="mute">${esc(src.sha256.slice(0, 24))}…</span>` : ''}${src.downloaded ? ` <span class="mute">· ${fmt(src.downloaded)} cached</span>` : ''}${progressFor(src)}</div>`).join('')}</td>
      <td>${t.ready ? `<button class="btn small" data-act="removeTool" data-id="${t.id}" data-name="${esc(t.name)}" ${st.busy ? 'disabled' : ''}>Remove</button>` : `<button class="btn small primary" data-act="getTool" data-step="${t.step}" data-name="${esc(t.name)}" ${st.busy ? 'disabled' : ''}>Get</button>`}</td></tr>`).join('')}</tbody></table></section>`;
  const missing = st.catalog.filter((t) => !t.ready).length;
  return header('Tools') + `<div class="cols">
    <section class="card wide"><div class="cardhead"><h2>Toolchains</h2>
      <button class="btn primary" data-act="getTools" ${missing && !st.busy ? '' : 'disabled'}>Get all missing (${missing})</button>
      <button class="btn" data-act="toolsFolder">Open tools folder</button></div>
      <p class="mute">Every compiler is downloaded for this Windows user only, into your local app data, with no administrator prompt. Each download is checked against the SHA-256 pinned in Installer Studio before it is used; a mismatch is deleted and reported. WiX comes from nuget.org as a .NET tool and needs the .NET SDK.</p></section>
    ${group('build', 'Build toolchains', 'Needed for the installer targets')}
    ${group('convert', 'Converter tools', 'Needed to read existing installers')}
    <section class="card wide"><div class="cardhead"><h2>Log</h2></div><div class="log" id="log">${st.log.filter((l) => l.t === 'tools').map((l) => `<div>${esc(l.line)}</div>`).join('')}</div></section></div>`;
}

function squirrelCard() {
  if (!st.p.targets.squirrel) return '';
  const q = st.p.squirrel;
  return `<section class="card wide" aria-label="Squirrel options"><div class="cardhead"><h2>Squirrel.Windows options</h2><span class="mute">Used by Squirrel --releasify</span></div>
    <div class="grid">
      <label class="f">Package id<input data-sq="id" value="${esc(q.id)}" placeholder="${esc((st.p.name || 'App').replace(/[^A-Za-z0-9._-]/g, ''))}" spellcheck="false"></label>
      <label class="f">Release notes<input data-sq="releaseNotes" value="${esc(q.releaseNotes)}" placeholder="Shown in the RELEASES package"></label>
      <label class="f">Update feed URL<input data-sq="feedUrl" value="${esc(q.feedUrl)}" placeholder="https://example.com/updates/myapp" spellcheck="false"></label>
      <label class="f">Channel<input data-sq="channel" value="${esc(q.channel)}" placeholder="default" spellcheck="false"></label>
      <div class="f">Loading animation (GIF shown while Setup.exe installs)<div class="checks">${q.loadingGif ? `<code>${esc(base(q.loadingGif))}</code><button class="btn small" data-act="clearGif">Clear</button>` : '<span class="mute">none</span>'}<button class="btn small" data-act="pickGif">Choose GIF</button></div></div>
    </div>
    <div class="checks"><label><input type="checkbox" data-check="squirrel.noDelta" ${q.noDelta ? 'checked' : ''}> Skip delta packages (full package only)</label></div>
    <p class="mute">The release folder keeps earlier full packages, so each new build also makes a delta package unless this is ticked. Each channel gets its own release folder (<code>out\\${esc(q.channel ? `squirrel-${q.channel}` : 'squirrel')}</code>), so deltas never cross channels. With a feed URL or channel set, <code>app-update.json</code> is installed next to the app for its updater to read, and the folder gets an <code>UPLOAD.txt</code> naming where to upload it.</p></section>`;
}

function projectsView() {
  return header('Projects') + `<div class="cols">
    <section class="card"><div class="cardhead"><h2>Recent</h2></div><div class="list">${st.recent.map((f) => `<button class="row" data-act="openRecent" data-file="${esc(f)}"><span class="badge" style="background:#22c3ee">PRJ</span><span class="name">${esc(base(f))}</span><span class="size">${esc(f.replace(/[\\/][^\\/]+$/, ''))}</span></button>`).join('') || '<div class="mute">Nothing yet.</div>'}</div></section>
    <section class="card"><div class="cardhead"><h2>Import and export</h2></div>
      <p class="mute">A project is one <code>.isproj.json</code> file. Export it alone (paths are rewritten for its new folder), or as a bundle zip that carries the payload so it builds anywhere. Import opens either.</p>
      <div class="checks"><button class="btn" data-act="import">Import project or bundle</button><button class="btn" data-act="exportProject">Export project</button><button class="btn" data-act="exportBundle">Export bundle</button><button class="btn" data-act="saveAs">Save as</button></div></section></div>`;
}

function render() {
  if (!st.p) return;
  document.querySelectorAll('.rail button').forEach((b) => (b.dataset.view === st.view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const v = $('#view');
  const scroll = v.scrollTop;
  v.classList.toggle('enter', st.lastView !== st.view);
  st.lastView = st.view;
  v.innerHTML = { start: startView, tools: toolsView, workspace: workspaceView, flow: flowView, build: buildView, convert: convertView, disk: diskView, projects: projectsView }[st.view]();
  v.scrollTop = scroll;
  const log = $('#log'); if (log) log.scrollTop = log.scrollHeight;
  updateTitle();
}

// ---------- events ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act],[data-view]');
  if (!el) { document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open')); return; }
  if (el.dataset.view && !el.dataset.act) { st.view = el.dataset.view; render(); return; }
  if (!el.closest('.menu') || el.dataset.act !== 'menu') document.querySelectorAll('.menu.open').forEach((m) => m.classList.remove('open'));
  const fn = actions[el.dataset.act];
  if (fn) fn(el);
});
document.addEventListener('dblclick', (e) => { const el = e.target.closest('[data-dbl]'); if (el) browse(el.dataset.dbl); });
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.bind) { st.p[t.dataset.bind] = t.value; changed(); if (t.dataset.bind === 'name') $('h1').textContent = t.value || 'New installer'; }
  else if (t.dataset.entry) { st.p.payload[Number(t.dataset.entry)][t.dataset.k] = t.value; changed(); }
  else if (t.dataset.reg) { st.p.registry[Number(t.dataset.reg)][t.dataset.k] = t.value; changed(); }
  else if (t.dataset.disk) st.disk[t.dataset.disk] = t.value;
  else if (t.dataset.sq) { st.p.squirrel[t.dataset.sq] = t.value; changed(); }
  else if (t.dataset.sign) { st.p.sign[t.dataset.sign] = t.value; changed(); if (t.dataset.sign === 'mode') render(); }
  else if (t.dataset.signpw !== undefined) st.signPw = t.value;
  else if (t.dataset.inp) { st.p.inputs[t.dataset.inp] = t.value; changed(); }
  else if (t.dataset.cp) { cpages()[st.cpage][t.dataset.cp] = t.value; changed(); }
  else if (t.dataset.cc && t.tagName === 'INPUT') {
    const c = cpages()[st.cpage].controls[st.cctl];
    const k = t.dataset.cc;
    if (['x', 'y', 'w'].includes(k)) { const v = Math.round(Number(t.value)); if (Number.isFinite(v)) { c[k] = Math.max(0, Math.min(k === 'y' ? 92 : 100, v)); placeBox(st.cctl, c); } }
    else { c[k] = t.value; const b = $(`.lbox[data-i="${st.cctl}"]`); if (b) b.textContent = ctlFace(c); }
    changed();
  }
  else if (t.dataset.fld !== undefined && !t.dataset.fldchk) { st.p.inputs.fields[Number(t.dataset.fld)][t.dataset.k] = t.value; changed(); }
  else if (t.dataset.cond) { st.p.conditions[t.dataset.cond] = t.value; changed(); }
  else if (t.dataset.list && t.dataset.k && t.type !== 'checkbox') { st.p[t.dataset.list][Number(t.dataset.i)][t.dataset.k] = t.value; changed(); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.conv) { st.conv[t.dataset.conv] = t.checked; render(); return; }
  if (t.dataset.check) { const [a, b] = t.dataset.check.split('.'); if (b) st.p[a][b] = t.checked; else st.p[a] = t.checked; changed(); }
  else if (t.dataset.fldtype !== undefined) {
    const f = st.p.inputs.fields[Number(t.dataset.fldtype)];
    f.type = t.value;
    if (f.type === 'checkbox') { f.default = f.default === '1' ? '1' : '0'; f.hidden = false; }
    if (f.type === 'choice') { f.hidden = false; if (!(f.choices || []).length) f.choices = ['Option 1', 'Option 2']; if (!f.choices.includes(f.default)) f.default = f.choices[0]; }
    if (f.type === 'text') f.choices = [];
    changed(); render();
  }
  else if (t.dataset.fldchoices !== undefined) {
    const f = st.p.inputs.fields[Number(t.dataset.fldchoices)];
    f.choices = [...new Set(t.value.split(',').map((c) => c.trim()).filter(Boolean))];
    if (!f.choices.includes(f.default)) f.default = f.choices[0] || '';
    changed(); render();
  }
  else if (t.dataset.fldchk !== undefined) { st.p.inputs.fields[Number(t.dataset.fldchk)].hidden = t.checked; changed(); }
  else if (t.dataset.cctype || t.dataset.ccchoices || t.dataset.cchk || (t.dataset.cc && t.tagName === 'SELECT')) {
    const c = cpages()[st.cpage].controls[st.cctl];
    if (t.dataset.cctype) {
      const was = c.type;
      c.type = t.value;
      if (c.type === 'label') { c.label = c.label || c.name || 'Label'; c.name = ''; c.default = ''; c.choices = []; c.hidden = false; }
      else if (was === 'label') c.name = (c.label || 'Field').replace(/[^A-Za-z0-9_]/g, '').replace(/^[^A-Za-z]+/, '') || `Field${st.cctl + 1}`;
      if (c.type === 'checkbox') { c.default = c.default === '1' ? '1' : '0'; c.hidden = false; c.choices = []; }
      if (c.type === 'choice') { c.hidden = false; if (!(c.choices || []).length) c.choices = ['One', 'Two']; if (!c.choices.includes(c.default)) c.default = c.choices[0]; }
      if (c.type === 'text') c.choices = [];
    } else if (t.dataset.ccchoices) {
      c.choices = [...new Set(t.value.split(',').map((x) => x.trim()).filter(Boolean))];
      if (!c.choices.includes(c.default)) c.default = c.choices[0] || '';
    } else if (t.dataset.cchk) c.hidden = t.checked;
    else c[t.dataset.cc] = t.value;
    changed(); render();
  }
  else if (t.dataset.theme) { st.p.theme[t.dataset.theme] = t.value; changed(); render(); }
  else if (t.dataset.lang) { const set = new Set(st.p.languages); if (t.checked) set.add(t.dataset.lang); else set.delete(t.dataset.lang); st.p.languages = LANGS.map((l) => l.id).filter((id) => set.has(id)); if (!st.p.languages.length) st.p.languages = ['en']; changed(); render(); }
  else if (t.dataset.prereq) { const set = new Set(st.p.prereqs); if (t.checked) set.add(t.dataset.prereq); else set.delete(t.dataset.prereq); st.p.prereqs = PREREQS.map((x) => x[0]).filter((id) => set.has(id)); changed(); }
  else if (t.dataset.list && t.type === 'checkbox') { st.p[t.dataset.list][Number(t.dataset.i)][t.dataset.k] = t.checked; changed(); }
  else if (t.dataset.page) { st.p.pages[t.dataset.page] = t.checked; st.page = t.dataset.page; changed(); render(); }
  else if (t.dataset.entry) refreshFiles();
  else if (t.dataset.bind === 'scope') {
    // Keep the folder sensible when switching between per-user and all-users.
    const name = st.p.name || 'App';
    if (t.value === 'machine' && st.p.installDir.startsWith('{localappdata}')) st.p.installDir = `{programfiles}\\${name}`;
    if (t.value === 'user' && st.p.installDir.startsWith('{programfiles}')) st.p.installDir = `{localappdata}\\Programs\\${name}`;
    render();
  } else if (t.id === 'browsePath') browse(t.value);
});
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); }
  if (e.ctrlKey && /^[1-8]$/.test(e.key)) { e.preventDefault(); st.view = VIEWS[Number(e.key) - 1]; render(); }
  if (e.key === 'Enter' && e.target.id === 'browsePath') browse(e.target.value);
  // Arrow keys move the selected control on a custom page; Shift moves 5%.
  const box = e.target.closest && e.target.closest('.lbox');
  if (box && /^Arrow/.test(e.key)) {
    e.preventDefault();
    const i = Number(box.dataset.i);
    const c = cpages()[st.cpage].controls[i];
    const d = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft') c.x = Math.max(0, c.x - d);
    if (e.key === 'ArrowRight') c.x = Math.min(100 - c.w, c.x + d);
    if (e.key === 'ArrowUp') c.y = Math.max(0, c.y - d);
    if (e.key === 'ArrowDown') c.y = Math.min(92, c.y + d);
    st.cctl = i; placeBox(i, c); syncXYW(c); changed();
  }
});
// Places one control box in the layout area and says where it is.
function placeBox(i, c) {
  const b = $(`.lbox[data-i="${i}"]`);
  if (!b) return;
  b.style.left = `${c.x}%`; b.style.top = `${c.y}%`; b.style.width = `${c.w}%`;
  b.setAttribute('aria-label', `${b.getAttribute('aria-label').replace(/, X .*$/, '')}, X ${c.x}%, Y ${c.y}%, width ${c.w}%`);
}
function syncXYW(c) { for (const k of ['x', 'y', 'w']) { const f = $(`input[data-cc="${k}"]`); if (f) f.value = c[k]; } }
// Dragging a control box moves it in whole percent steps inside the page area.
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const box = e.target.closest('.lbox');
  if (!box || e.button !== 0) return;
  const area = box.closest('.larea').getBoundingClientRect();
  const i = Number(box.dataset.i);
  const c = cpages()[st.cpage].controls[i];
  drag = { i, c, area, sx: e.clientX, sy: e.clientY, x0: c.x, y0: c.y, moved: false };
  box.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = ((e.clientX - drag.sx) / drag.area.width) * 100;
  const dy = ((e.clientY - drag.sy) / drag.area.height) * 100;
  if (!drag.moved && Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) < 4) return;
  drag.moved = true;
  drag.c.x = Math.max(0, Math.min(100 - drag.c.w, Math.round(drag.x0 + dx)));
  drag.c.y = Math.max(0, Math.min(92, Math.round(drag.y0 + dy)));
  placeBox(drag.i, drag.c);
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.moved) { st.cctl = d.i; changed(); render(); }
});
// Drag files from Windows Explorer, or rows from the built-in browser, onto Payload.
document.addEventListener('dragstart', (e) => { const el = e.target.closest('[data-path]'); if (el) e.dataTransfer.setData('text/x-studio-path', el.dataset.path); });
document.addEventListener('dragover', (e) => { if (e.target.closest('#drop, [aria-label=Payload]')) { e.preventDefault(); $('#drop')?.classList.add('over'); } });
document.addEventListener('dragleave', (e) => { if (e.target.id === 'drop') e.target.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  if (!e.target.closest('#drop, [aria-label=Payload]')) return;
  e.preventDefault(); $('#drop')?.classList.remove('over');
  const internal = e.dataTransfer.getData('text/x-studio-path');
  const paths = internal ? [internal] : [...e.dataTransfer.files].map((f) => S.pathFor(f)).filter(Boolean);
  addSources(paths);
});
window.addEventListener('beforeunload', (e) => { if (st.dirty) { e.preventDefault(); e.returnValue = ''; } });

S.onEvent((m) => {
  if (m.type === 'log') st.log.push({ t: m.target, line: m.line });
  else if (m.type === 'start') st.log.push({ t: m.target, line: `== ${m.label}` });
  else if (m.type === 'done') st.log.push({ t: m.target, line: `built ${base(m.output)} (${fmt(m.size)}) in ${m.ms} ms` });
  else if (m.type === 'fail') st.log.push({ t: m.target, line: `FAILED: ${m.error}` });
  else if (m.channel === 'test') st.log.push({ t: m.target, line: m.line || m.type });
  else if (m.type === 'toolProgress') { st.prog[m.file] = { got: m.got, total: m.total }; if (st.view === 'tools') render(); return; }
  else if (m.type === 'tools') st.log.push({ t: 'tools', line: m.line });
  if (st.log.length > 4000) st.log.splice(0, st.log.length - 4000);
  const log = $('#log');
  if (log) { const last = st.log[st.log.length - 1]; const div = document.createElement('div'); div.innerHTML = `${last.t ? `<span class="t">[${esc(last.t)}]</span> ` : ''}${esc(last.line)}`; log.appendChild(div); log.scrollTop = log.scrollHeight; }
});

(async function init() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) $('#app').classList.remove('mv');
  st.tools = (await S.toolsStatus()).value || {};
  st.recent = (await S.recent()).value || [];
  st.drives = (await S.drives()).value || [];
  st.conv.out = (await S.convertDefaultOut()).value || '';
  st.conv.tools = (await S.convertStatus()).value || {};
  await loadCatalog();
  const r = st.recent[0] ? await S.openPath(st.recent[0]) : null;
  const start = r?.ok ? r.value : (await S.newProject()).value;
  setProject(start.file, start.project);
  if (st.drives[0]) browse(st.drives[0]);
})();
