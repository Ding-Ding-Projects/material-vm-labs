'use strict';
// The project model: one JSON file (.isproj.json) that describes an installer.
// Paths in the payload are stored relative to the project file so a project
// can move between machines together with its payload folder.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SCHEMA = 1;
const PREREQ_IDS = ['netfx48', 'vcredist', 'webview2'];
const { LANGS } = require('./languages');
// A settings field is text (optionally hidden while typing), a checkbox that
// saves 1 or 0, or a choice that saves the picked text.
const FIELD_TYPES = ['text', 'checkbox', 'choice'];
function normalizeField(x) {
  const type = FIELD_TYPES.includes(x.type) ? x.type : 'text';
  const raw = Array.isArray(x.choices) ? x.choices : String(x.choices || '').split(',');
  const choices = [...new Set(raw.map((c) => String(c).trim()).filter(Boolean))];
  let def = String(x.default == null ? '' : x.default);
  if (type === 'checkbox') def = /^(1|true|on|yes|checked)$/i.test(def.trim()) ? '1' : '0';
  if (type === 'choice' && !choices.includes(def)) def = choices[0] || '';
  return { name: String(x.name || ''), label: String(x.label || ''), type, default: def, hidden: type === 'text' && !!x.hidden, choices: type === 'choice' ? choices : [] };
}
// A custom page control is a label or one of the field types, placed by
// position and width in percent of the page area.
const CONTROL_TYPES = ['label', 'text', 'checkbox', 'choice'];
const pct = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : d; };
function normalizeControl(x) {
  const type = CONTROL_TYPES.includes(x.type) ? x.type : 'label';
  const base = type === 'label' ? { name: '', label: String(x.label || ''), type, default: '', hidden: false, choices: [] } : normalizeField(Object.assign({}, x, { type, label: String(x.label || '').trim() || (type === 'checkbox' ? '' : String(x.name || '')) }));
  return Object.assign(base, { x: pct(x.x, 0), y: pct(x.y, 0), w: pct(x.w, 100) || 100 });
}
function normalizePage(x) {
  return { title: String(x.title || ''), description: String(x.description || ''), controls: list(x.controls).map(normalizeControl) };
}
function list(v) { return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []; }
// Every named input in wizard order: settings page fields, then the named
// controls of each custom page. Registry values, the command line and the
// install test all walk this one list.
function settingInputs(p) {
  const out = list(p.inputs && p.inputs.fields).map(normalizeField);
  for (const pg of list(p.customPages)) for (const c of list(pg.controls)) if (c.type !== 'label') out.push(normalizeControl(c));
  return out;
}
// MSI property names a settings field must not take over.
const MSI_RESERVED = ['INSTALLFOLDER', 'TARGETDIR', 'ALLUSERS', 'MSIINSTALLPERUSER', 'REBOOT', 'REINSTALL', 'REINSTALLMODE', 'REMOVE', 'ADDLOCAL', 'ADDSOURCE', 'ARPPRODUCTICON', 'PRODUCTNAME', 'PRODUCTVERSION', 'PRODUCTCODE', 'UPGRADECODE', 'MANUFACTURER', 'WIXUI_INSTALLDIR', 'INSTALLLEVEL', 'PATCH', 'TRANSFORMS'];
// Inno Setup 7's built-in colour palettes (WizardStyle keywords).
const THEME_PALETTES = ['polar', 'slate', 'zircon', 'windows11', 'stellar'];
const SIGN_DEFAULTS = { enabled: false, mode: 'store', thumbprint: '', pfx: '', passwordEnv: 'INSTALLER_STUDIO_SIGN_PASSWORD', timestamp: 'http://timestamp.digicert.com', description: '' };
const TARGETS = ['inno', 'nsis', 'wix', 'sfx', 'zip', 'squirrel'];
const PAGES = ['welcome', 'license', 'folder', 'shortcuts', 'finish'];

function newGuid() {
  const b = crypto.randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex').toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function defaults() {
  return {
    schema: SCHEMA,
    name: 'My App',
    version: '1.0.0',
    publisher: 'Ding Ding Projects',
    appId: newGuid(),
    mainExe: '',
    scope: 'user',
    installDir: '',
    license: '',
    icon: '',
    shortcuts: { startMenu: true, desktop: false },
    addToPath: false,
    launchAfter: true,
    pages: { welcome: true, license: false, folder: true, shortcuts: true, finish: true },
    payload: [],
    registry: [],
    env: [],
    associations: [],
    services: [],
    conditions: { minWindows: '', x64Only: false },
    prereqs: [],
    actions: [],
    targets: { inno: true, nsis: true, wix: true, sfx: true, zip: true, squirrel: false },
    output: 'out',
    outputName: '',
    description: '',
    squirrel: { id: '', loadingGif: '', noDelta: false, releaseNotes: '', feedUrl: '', channel: '' },
    languages: ['en'],
    branding: { wizardImage: '', headerImage: '' },
    theme: { style: 'modern', mode: 'light', palette: '', backColor: '' },
    inputs: { title: '', description: '', fields: [] },
    customPages: [],
    sign: { ...SIGN_DEFAULTS },
  };
}

const SAFE_NAME = /^[^<>:"/\\|?*\x00-\x1f]{1,80}$/;
const VERSION = /^\d+(\.\d+){0,3}$/;

// Fill gaps and reject values that would break a generated script.
function normalize(input) {
  const d = defaults();
  const p = Object.assign({}, d, input || {});
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  p.shortcuts = Object.assign({}, d.shortcuts, p.shortcuts);
  p.pages = Object.assign({}, d.pages, p.pages);
  p.targets = Object.assign({}, d.targets, p.targets);
  p.squirrel = Object.assign({}, d.squirrel, p.squirrelId ? { id: p.squirrelId } : {}, (input && input.squirrel) || {});
  delete p.squirrelId;
  p.squirrel.noDelta = !!p.squirrel.noDelta;
  for (const k of ['id', 'loadingGif', 'releaseNotes', 'feedUrl', 'channel']) p.squirrel[k] = String(p.squirrel[k] || '');
  p.description = String(p.description || '');
  p.conditions = Object.assign({}, d.conditions, (input && input.conditions) || {});
  p.conditions.minWindows = ['10', '11'].includes(String(p.conditions.minWindows)) ? String(p.conditions.minWindows) : '';
  p.conditions.x64Only = !!p.conditions.x64Only;
  p.prereqs = Array.isArray(p.prereqs) ? [...new Set(p.prereqs.map(String))] : [];
  p.actions = list(p.actions).map((a) => ({ when: a.when === 'uninstall' ? 'uninstall' : 'install', exe: String(a.exe || ''), args: String(a.args || ''), wait: a.wait !== false }));
  const langIds = LANGS.map((l) => l.id);
  p.languages = Array.isArray(p.languages) ? [...new Set(p.languages.map(String))].filter((id) => langIds.includes(id)) : [];
  if (!p.languages.length) p.languages = ['en'];
  p.branding = Object.assign({}, d.branding, (input && input.branding) || {});
  for (const k of ['wizardImage', 'headerImage']) p.branding[k] = String(p.branding[k] || '');
  const th = Object.assign({}, d.theme, (input && input.theme) || {});
  p.theme = {
    style: th.style === 'classic' ? 'classic' : 'modern',
    mode: ['light', 'dark', 'dynamic'].includes(th.mode) ? th.mode : 'light',
    palette: THEME_PALETTES.includes(th.palette) ? th.palette : '',
    backColor: /^#[0-9a-f]{6}$/i.test(String(th.backColor || '')) ? String(th.backColor).toLowerCase() : '',
  };
  const inp = Object.assign({}, d.inputs, (input && input.inputs) || {});
  p.inputs = {
    title: String(inp.title || ''),
    description: String(inp.description || ''),
    fields: list(inp.fields).map(normalizeField),
  };
  p.customPages = list(input && input.customPages).map(normalizePage);
  // Only these keys are kept, so a password can never ride along in the file.
  const sg = Object.assign({}, SIGN_DEFAULTS, (input && input.sign) || {});
  p.sign = { enabled: !!sg.enabled, mode: sg.mode === 'pfx' ? 'pfx' : 'store' };
  for (const k of ['thumbprint', 'pfx', 'passwordEnv', 'timestamp', 'description']) p.sign[k] = String(sg[k] == null ? '' : sg[k]);
  p.payload = Array.isArray(p.payload) ? p.payload.map(e => ({ source: String(e.source || ''), dest: String(e.dest || '') })).filter(e => e.source) : [];
  p.registry = Array.isArray(p.registry) ? p.registry.filter(r => r && r.key) : [];
  p.env = list(p.env).map((e) => ({ name: String(e.name || ''), value: String(e.value || ''), mode: ['set', 'append', 'prepend'].includes(e.mode) ? e.mode : 'set' }));
  p.associations = list(p.associations).map((a) => ({ ext: String(a.ext || '').toLowerCase(), description: String(a.description || ''), icon: String(a.icon || '') }));
  p.services = list(p.services).map((v) => ({ name: String(v.name || ''), displayName: String(v.displayName || ''), description: String(v.description || ''), exe: String(v.exe || ''), args: String(v.args || ''), start: ['auto', 'demand', 'disabled'].includes(v.start) ? v.start : 'auto' }));
  p.scope = p.scope === 'machine' ? 'machine' : 'user';
  for (const k of TARGETS) p.targets[k] = !!p.targets[k];
  for (const k of PAGES) p.pages[k] = !!p.pages[k];
  if (!/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/i.test(p.appId)) p.appId = newGuid();
  p.appId = p.appId.toUpperCase();
  return p;
}

function validate(p) {
  const errors = [];
  if (!SAFE_NAME.test(p.name)) errors.push('Name must be 1 to 80 characters with no < > : " / \\ | ? *');
  if (!VERSION.test(p.version)) errors.push('Version must look like 1.2.3 (numbers and dots, up to four parts)');
  if (!SAFE_NAME.test(p.publisher)) errors.push('Publisher has characters a file name cannot hold');
  if (!p.payload.length) errors.push('Add at least one file or folder to the payload');
  if (p.mainExe && !/^[^<>:"|?*\x00-\x1f]+\.exe$/i.test(p.mainExe)) errors.push('Main program must be an .exe path inside the payload');
  if (p.mainExe && /(^|[\\/])\.\.([\\/]|$)/.test(p.mainExe)) errors.push('Main program cannot climb out of the install folder');
  for (const e of p.payload) if (/(^|[\\/])\.\.([\\/]|$)/.test(e.dest)) errors.push(`Destination "${e.dest}" cannot climb out of the install folder`);
  if (!TARGETS.some(t => p.targets[t])) errors.push('Turn on at least one build target');
  if (/["\r\n]/.test(p.name + p.publisher + p.mainExe + p.installDir)) errors.push('Quotes and line breaks are not allowed in names and paths');
  const bad = /["\r\n%]/;
  for (const e of p.env) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(e.name)) errors.push(`Environment variable "${e.name}" needs a name of letters, digits and _`);
    if (/^path$/i.test(e.name) && e.mode === 'set') errors.push('PATH can only be appended or prepended, never replaced');
    if (!e.value) errors.push(`Environment variable ${e.name} has no value`);
    if (/["\r\n]/.test(e.value)) errors.push(`Environment variable ${e.name}: quotes and line breaks are not allowed`);
    if (e.mode !== 'set' && e.value.includes(';')) errors.push(`Environment variable ${e.name}: an appended part cannot contain ;`);
  }
  if (p.associations.length && !p.mainExe) errors.push('File associations need a main program to open the files');
  for (const a of p.associations) {
    if (!/^\.[a-z0-9][a-z0-9_-]{0,15}$/.test(a.ext)) errors.push(`File type "${a.ext}" must look like .myext`);
    if (bad.test(a.description + a.icon)) errors.push(`File type ${a.ext}: quotes, % and line breaks are not allowed`);
    if (/^\.(exe|com|bat|cmd|lnk|msi|ps1|vbs|js|dll|sys|scr)$/.test(a.ext)) errors.push(`File type ${a.ext} belongs to Windows and cannot be taken over`);
  }
  if (p.services.length && p.scope !== 'machine') errors.push('Windows services need an all-users (machine) install');
  for (const v of p.services) {
    if (!/^[A-Za-z0-9_.-]{1,80}$/.test(v.name)) errors.push(`Service name "${v.name}" may use letters, digits, . _ and - only`);
    if (!/^[^<>:"|?*\x00-\x1f]+\.exe$/i.test(v.exe) || /(^|[\\/])\.\.([\\/]|$)/.test(v.exe)) errors.push(`Service ${v.name}: program must be an .exe path inside the install folder`);
    if (bad.test(v.displayName + v.description + v.args)) errors.push(`Service ${v.name}: quotes, % and line breaks are not allowed`);
  }
  const svcNames = p.services.map((v) => v.name.toLowerCase());
  if (new Set(svcNames).size !== svcNames.length) errors.push('Two services have the same name');
  const exts = p.associations.map((a) => a.ext);
  if (new Set(exts).size !== exts.length) errors.push('A file type is listed twice');
  for (const id of p.prereqs) if (!PREREQ_IDS.includes(id)) errors.push(`Unknown prerequisite ${id}`);
  for (const a of p.actions) {
    if (!/^[^<>:"|?*\x00-\x1f]+\.exe$/i.test(a.exe) || /(^|[\\/])\.\.([\\/]|$)/.test(a.exe)) errors.push(`Custom action: program must be an .exe path inside the install folder (got "${a.exe}")`);
    if (/["\r\n%]/.test(a.args)) errors.push(`Custom action ${a.exe}: quotes, % and line breaks are not allowed in arguments`);
  }
  const seen = new Set();
  if (p.inputs.fields.length > 8) errors.push('A settings page can hold at most 8 fields');
  const pages = list(p.customPages).map(normalizePage);
  if (pages.length > 4) errors.push('A setup can have at most 4 custom pages');
  pages.forEach((pg, i) => {
    const n = `Custom page ${i + 1}`;
    if (!pg.title.trim()) errors.push(`${n} needs a title`);
    if (/[\r\n]/.test(pg.title + pg.description)) errors.push(`${n}: title and description must stay on one line`);
    if (!pg.controls.length) errors.push(`${n} has no controls`);
    if (pg.controls.length > 12) errors.push(`${n} can hold at most 12 controls`);
    pg.controls.forEach((c, j) => {
      if (c.x + c.w > 100) errors.push(`${n}, control ${j + 1}: X plus width must not pass 100%`);
      if (c.y > 92) errors.push(`${n}, control ${j + 1}: Y must be 92% or less so the control stays on the page`);
      if (c.type === 'label' && !c.label.trim()) errors.push(`${n}, control ${j + 1}: a label needs text`);
      if (c.type === 'label' && /[\r\n]/.test(c.label)) errors.push(`${n}, control ${j + 1}: a label must stay on one line`);
    });
  });
  const named = settingInputs(p);
  if (named.length > 32) errors.push('A setup can save at most 32 settings in all');
  for (const fl of named) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(fl.name)) errors.push(`Settings field name "${fl.name}" must start with a letter and use only letters, digits and _`);
    else if (seen.has(fl.name.toUpperCase())) errors.push(`Settings field name "${fl.name}" is used twice`);
    else if (MSI_RESERVED.includes(fl.name.toUpperCase())) errors.push(`Settings field name "${fl.name}" is reserved by Windows Installer`);
    seen.add(fl.name.toUpperCase());
    if (!fl.label.trim()) errors.push(`Settings field "${fl.name}" needs a label`);
    if (/[\r\n]/.test(fl.label + fl.default + fl.choices.join(''))) errors.push(`Settings field "${fl.name}" must stay on one line`);
    if (fl.type === 'choice' && !fl.choices.length) errors.push(`Settings field "${fl.name}" needs at least one choice`);
    if (fl.choices.length > 20) errors.push(`Settings field "${fl.name}" can offer at most 20 choices`);
  }
  if (p.squirrel.feedUrl && !/^https?:\/\/[^\s"<>]+$/i.test(p.squirrel.feedUrl)) errors.push('Squirrel update feed must be an http or https address');
  if (p.squirrel.channel && !/^[a-z0-9][a-z0-9-]{0,31}$/i.test(p.squirrel.channel)) errors.push('Squirrel channel may use letters, digits and - only (up to 32)');
  for (const k of ['wizardImage', 'headerImage']) {
    if (p.branding[k] && !/\.bmp$/i.test(p.branding[k])) errors.push('Wizard pictures must be .bmp files (NSIS and MSI accept nothing else)');
  }
  const s = p.sign;
  if (s.enabled) {
    if (s.mode === 'store' && !/^[0-9A-Fa-f]{40}$/.test(s.thumbprint.replace(/\s/g, ''))) errors.push('Signing: the certificate thumbprint must be 40 hex characters');
    if (s.mode === 'pfx' && !/\.(pfx|p12)$/i.test(s.pfx)) errors.push('Signing: pick a .pfx or .p12 certificate file');
    if (s.mode === 'pfx' && !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s.passwordEnv)) errors.push('Signing: the password variable needs a name of letters, digits and _');
    if (s.timestamp && !/^https?:\/\/[^\s"]+$/i.test(s.timestamp)) errors.push('Signing: the timestamp server must be an http or https address');
    if (/["\r\n%]/.test(s.description)) errors.push('Signing: quotes, % and line breaks are not allowed in the description');
  }
  return errors;
}

function load(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return normalize(raw);
}

function save(file, project) {
  const p = normalize(project);
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(p, null, 2) + '\n');
  return p;
}

// Absolute path of a payload source, resolved against the project folder.
function resolveSource(projectDir, source) {
  return path.isAbsolute(source) ? source : path.resolve(projectDir, source);
}

// Store a picked file or folder relative to the project when it lives under it.
function relativeSource(projectDir, abs) {
  const rel = path.relative(projectDir, abs);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : abs;
}

// Walk the payload into a flat list of { abs, rel } files, rel = path inside the install folder.
function expandPayload(projectDir, payload) {
  const out = [];
  const seen = new Set();
  for (const e of payload) {
    const abs = resolveSource(projectDir, e.source);
    if (!fs.existsSync(abs)) throw new Error(`Payload item not found: ${e.source}`);
    const st = fs.statSync(abs);
    if (st.isDirectory()) {
      walk(abs, (file) => add(file, path.join(e.dest, path.relative(abs, file))));
    } else add(abs, path.join(e.dest, path.basename(abs)));
  }
  function add(abs, rel) {
    const key = rel.toLowerCase();
    if (seen.has(key)) throw new Error(`Two payload files land on the same path: ${rel}`);
    seen.add(key);
    out.push({ abs, rel, size: fs.statSync(abs).size });
  }
  return out;
}

function walk(dir, fn) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, fn);
    else if (ent.isFile()) fn(p);
  }
}

function slug(s) { return String(s).replace(/[^A-Za-z0-9]+/g, '') || 'App'; }
function outputBase(p) { return p.outputName || `${slug(p.name)}-${p.version}`; }
function defaultInstallDir(p) {
  return p.scope === 'machine' ? `{programfiles}\\${p.name}` : `{localappdata}\\Programs\\${p.name}`;
}

// Rewrite relative paths so they still point at the same files when the project
// file moves from one folder to another.
function rebase(p, fromDir, toDir) {
  const move = (src) => (src ? relativeSource(toDir, resolveSource(fromDir, src)) : src);
  return { ...p, payload: p.payload.map((e) => ({ ...e, source: move(e.source) })), license: move(p.license), icon: move(p.icon), squirrel: { ...p.squirrel, loadingGif: move(p.squirrel && p.squirrel.loadingGif) }, branding: { wizardImage: move(p.branding && p.branding.wizardImage), headerImage: move(p.branding && p.branding.headerImage) }, sign: { ...p.sign, pfx: move(p.sign && p.sign.pfx) } };
}

// Where the settings page saves its answers: the app's own key under Software.
function settingsKey(p) {
  return ['Software', p.publisher, p.name].filter((x) => x && String(x).trim()).join('\\');
}

module.exports = { settingInputs, normalizeControl, settingsKey, THEME_PALETTES, rebase, SCHEMA, TARGETS, PAGES, defaults, normalize, validate, load, save, newGuid, resolveSource, relativeSource, expandPayload, walk, slug, outputBase, defaultInstallDir };
