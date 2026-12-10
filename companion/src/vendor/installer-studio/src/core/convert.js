'use strict';
// Installer converters: read an existing installer or package and turn it into
// an Installer Studio project (payload folder + .isproj.json) that can be
// rebuilt into any target. Each format is read with a real extractor:
//   MSI        Windows' Installer database API for the tables (Property,
//              Shortcut, Registry, File, Component, Directory) and full
//              7-Zip for the embedded cabinets
//   NSIS       full 7-Zip (files)
//   Squirrel   full 7-Zip (Setup.exe resource -> .nupkg -> lib\net45)
//   7-Zip SFX  full 7-Zip (files) + the config block (title, program to run)
//   zip / 7z   full 7-Zip
//   Inno Setup innoextract; Inno Setup 7 is newer than innoextract 1.9 reads,
//              so those need the opt-in capture route: a silent per-user
//              install into a throwaway folder, copy, then silent uninstall.
// Every conversion writes a report that says exactly what was read and what
// was not (custom actions, scripts and dialogs are never carried over).

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const project = require('./project');
const tools = require('./tools');
const registry = require('./registry');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function run(cmd, args, opts = {}) {
  const { timeoutMs = 300000, ...rest } = opts;
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { windowsHide: true, ...rest });
    let out = '';
    c.stdout && c.stdout.on('data', (d) => (out += d));
    c.stderr && c.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      execFile('taskkill.exe', ['/PID', String(c.pid), '/T', '/F'], () => {});
      reject(new Error(`${path.basename(cmd)} did not finish within ${timeoutMs / 1000} s`));
    }, timeoutMs);
    c.on('error', (e) => { clearTimeout(timer); reject(e); });
    c.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

const sha256File = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function need(name) {
  const t = tools.locate();
  if (!t[name]) throw new Error(`The converter tools are not installed yet (${name}). Use Get tools.`);
  return t[name];
}

// 7-Zip's technical listing: one block per item, "Type = " names the format.
async function sevenTypes(file) {
  const r = await run(need('sevenFull'), ['l', '-slt', '-sccUTF-8', file]);
  const types = [...r.out.matchAll(/^Type = (.+)$/gm)].map((m) => m[1].trim());
  const paths = [...r.out.matchAll(/^Path = (.+)$/gm)].map((m) => m[1].trim());
  return { ok: r.code === 0, types, paths, out: r.out };
}

// Work out what kind of installer a file is.
async function detect(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.nupkg') return { format: 'nupkg', label: 'NuGet / Squirrel package' };
  if (ext === '.msi') return { format: 'msi', label: 'Windows Installer (MSI)' };
  const head = Buffer.alloc(8);
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, head, 0, 8, 0);
  fs.closeSync(fd);
  if (head.readUInt32BE(0) === 0xD0CF11E0) return { format: 'msi', label: 'Windows Installer (MSI)' };
  const s = await sevenTypes(file);
  if (s.types.includes('Nsis')) return { format: 'nsis', label: 'NSIS installer' };
  if (s.types[0] === 'PE' && s.paths.some((p) => /\.nupkg$/i.test(p))) return { format: 'squirrel', label: 'Squirrel.Windows Setup.exe' };
  if (s.types[0] === '7z') return { format: ext === '.7z' ? '7z' : 'sfx', label: ext === '.7z' ? '7z archive' : '7-Zip self-extractor' };
  if (s.types[0] === 'zip') return { format: 'zip', label: ext === '.zip' ? 'zip archive' : 'zip self-extractor' };
  if (s.types[0] === 'Cab') return { format: 'zip', label: 'cabinet archive' };
  const bytes = fs.readFileSync(file);
  if (bytes.includes(Buffer.from('Inno Setup Setup Data')) || bytes.includes(Buffer.from('Inno Setup'))) return { format: 'inno', label: 'Inno Setup installer' };
  throw new Error('This file is not an installer format the converter knows (MSI, NSIS, Inno Setup, Squirrel, 7-Zip SFX, zip, 7z, nupkg)');
}

// Every extracted file must stay inside the folder it was extracted to.
function assertInside(root) {
  const base = fs.realpathSync(root);
  project.walk(root, (f) => {
    const real = fs.realpathSync(f);
    if (!real.toLowerCase().startsWith(base.toLowerCase() + path.sep)) throw new Error(`Extracted file escapes its folder: ${f}`);
  });
}

async function extract7(file, dir, extra = []) {
  fs.mkdirSync(dir, { recursive: true });
  const r = await run(need('sevenFull'), ['x', file, `-o${dir}`, '-y', '-sccUTF-8', ...extra]);
  if (r.code !== 0 && r.code !== 1) throw new Error(`7-Zip could not extract ${path.basename(file)}:\n${r.out.slice(-600)}`);
  assertInside(dir);
}

// Product name and version from a program's version resource, read straight
// from the file: each StringFileInfo entry is a UTF-16 key, zero padding,
// then its UTF-16 value.
function versionInfo(exe) {
  if (!exe || !fs.existsSync(exe)) return {};
  const buf = fs.readFileSync(exe);
  const get = (key) => {
    const at = buf.indexOf(Buffer.from(key + '\0', 'utf16le'));
    if (at < 0) return '';
    let i = at + (key.length + 1) * 2;
    const limit = i + 8;
    while (i + 1 < buf.length && i < limit && buf.readUInt16LE(i) === 0) i += 2;
    let end = i;
    while (end + 1 < buf.length && buf.readUInt16LE(end) !== 0 && end - i < 512) end += 2;
    return buf.slice(i, end).toString('utf16le').trim();
  };
  return { name: get('ProductName'), version: get('ProductVersion') || get('FileVersion'), publisher: get('CompanyName') };
}

// "Hello Loose Files-1.2.0-setup.exe" -> { name, version }
function fromFileName(file) {
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  const m = /^(.*?)[-_ ]v?(\d+(?:\.\d+){1,3})/.exec(base);
  return m ? { name: m[1].replace(/[-_]+/g, ' ').trim(), version: m[2] } : { name: base.replace(/[-_]+(setup|installer|portable)$/i, ''), version: '' };
}

const NOT_APP = /^(unins\d*|uninstall|uninst|squirrel|update|pathhelper|createdump)\.exe$/i;

// The program to start: the exe named like the product, else the largest one.
function guessMainExe(dir, name) {
  const exes = [];
  project.walk(dir, (f) => { if (/\.exe$/i.test(f) && !NOT_APP.test(path.basename(f))) exes.push({ rel: path.relative(dir, f), size: fs.statSync(f).size }); });
  if (!exes.length) return '';
  const key = String(name || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const named = key && exes.find((e) => path.basename(e.rel, '.exe').replace(/[^a-z0-9]/gi, '').toLowerCase() === key);
  if (named) return named.rel;
  exes.sort((a, b) => a.rel.split(path.sep).length - b.rel.split(path.sep).length || b.size - a.size);
  return exes[0].rel;
}

function csv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    rows.push(cells);
  }
  const [hdr, ...data] = rows;
  if (hdr && hdr[0]) hdr[0] = hdr[0].replace(/^﻿/, '');
  return (data || []).filter((r) => r.length >= (hdr || []).length).map((r) => Object.fromEntries((hdr || []).map((h, i) => [h, r[i]])));
}

// cscript cannot read a script from inside app.asar, so the packaged app
// keeps its helpers unpacked beside it.
const MSI_TABLE = path.join(__dirname, 'helpers', 'msitable.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

async function msiTable(file, table) {
  const r = await run('cscript.exe', ['//nologo', '//E:jscript', MSI_TABLE, file, table], { timeoutMs: 60000 });
  if (r.code !== 0) throw new Error(`Could not read the ${table} table of ${path.basename(file)}:\n${r.out.slice(-400)}`);
  return JSON.parse(r.out.trim() || '[]');
}

// Move the files of `from` into `to` (the project's payload folder).
function adopt(from, to, skip = () => false) {
  fs.mkdirSync(to, { recursive: true });
  const moved = [];
  project.walk(from, (f) => {
    const rel = path.relative(from, f);
    if (skip(rel)) return;
    const dest = path.join(to, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(f, dest);
    moved.push(rel);
  });
  return moved;
}

// ---- format readers. Each fills `info` and puts the files into `payload`. ----

async function readMsi(file, work, payload, info, log) {
  log('Reading MSI tables');
  const props = Object.fromEntries((await msiTable(file, 'Property')).map((r) => [r.Property, r.Value]));
  info.name = props.ProductName || '';
  info.version = props.ProductVersion || '';
  info.publisher = props.Manufacturer || '';
  if (props.UpgradeCode) { info.appId = props.UpgradeCode.replace(/[{}]/g, ''); info.read.push(`UpgradeCode ${props.UpgradeCode} kept as the app id, so a rebuilt MSI upgrades the original`); }
  info.read.push('Property table: ProductName, ProductVersion, Manufacturer');
  const shortcuts = await msiTable(file, 'Shortcut');
  const target = shortcuts.map((s) => s.Target).find((t) => /\.exe$/i.test(t || ''));
  if (shortcuts.length) info.read.push(`Shortcut table: ${shortcuts.length} shortcut(s)`);
  info.startMenu = shortcuts.some((s) => /ProgramMenu/i.test(s.Directory_));
  info.desktop = shortcuts.some((s) => /Desktop/i.test(s.Directory_));
  // Registry rows that only serve as a component's key path (a per-user MSI
  // needs one per component) are bookkeeping, not settings of the app.
  const keyPaths = new Set((await msiTable(file, 'Component')).map((c) => c.KeyPath));
  let bookkeeping = 0;
  for (const r of await msiTable(file, 'Registry')) {
    // Key-path markers carry no data: an empty value, or one named after its
    // own component (as WiX writes them). A real value can also be a key path.
    if (keyPaths.has(r.Registry) && (r.Name === r.Component_ || !r.Value)) { bookkeeping++; continue; }
    const root = { 1: 'HKCU', 2: 'HKLM' }[r.Root];
    const v = r.Value || '';
    const special = /\[|\]/.test(v) || ['+', '-', '*'].includes(r.Name);
    let entry = null;
    if (root && r.Key && !special) {
      if (/^#\d+$/.test(v)) entry = { root, key: r.Key, name: r.Name || '', value: v.slice(1), type: 'dword' };
      else if (/^#%/.test(v)) entry = { root, key: r.Key, name: r.Name || '', value: v.slice(2), type: 'expand' };
      else if (!/^#/.test(v)) entry = { root, key: r.Key, name: r.Name || '', value: v, type: 'string' };
    }
    if (entry) info.registry.push(entry);
    else info.notRead.push(`Registry value ${r.Key}\\${r.Name || '(default)'} (MSI formatting, an unknown root, or a binary or multi-string value)`);
  }
  if (info.registry.length) info.read.push(`Registry table: ${info.registry.length} value(s)`);
  if (bookkeeping) info.read.push(`${bookkeeping} registry value(s) used only as component key paths were skipped; the rebuilt installer makes its own`);
  if ((await msiTable(file, 'CustomAction')).length) info.notRead.push('CustomAction table: custom actions are not carried over');
  // Files: 7-Zip opens the embedded cabinets (and keeps Unicode names, which
  // lessmsi's cabinet code cannot write); the File, Component and Directory
  // tables then say where each cabinet entry installs.
  log('Extracting files with 7-Zip');
  const raw = path.join(work, 'msi');
  await extract7(file, raw);
  const cabFiles = path.join(work, 'msi-cab');
  for (const cab of fs.readdirSync(raw).filter((f) => /\.cab$/i.test(f) || fs.readFileSync(path.join(raw, f)).slice(0, 4).toString('latin1') === 'MSCF')) {
    await extract7(path.join(raw, cab), cabFiles);
  }
  const longName = (s) => { const t = String(s).split(':')[0]; return t.includes('|') ? t.split('|')[1] : t; };
  const dirs = Object.fromEntries((await msiTable(file, 'Directory')).map((d) => [d.Directory, d]));
  const dirPath = (id, depth = 0) => {
    const d = dirs[id];
    if (!d || !d.Directory_Parent || depth > 64) return '';
    const name = longName(d.DefaultDir);
    const parent = dirPath(d.Directory_Parent, depth + 1);
    return name === '.' || name === 'SourceDir' ? parent : path.join(parent, name);
  };
  const comps = Object.fromEntries((await msiTable(file, 'Component')).map((c) => [c.Component, c]));
  // The install folder is the directory named in the shortcut target
  // ([INSTALLFOLDER]app.exe), else the folder shared by every file.
  const exeName = target ? target.replace(/^\[[^\]]+\]/, '') : '';
  const installId = target && /^\[([^\]]+)\]/.exec(target) ? /^\[([^\]]+)\]/.exec(target)[1] : '';
  const placed = [];
  for (const f of await msiTable(file, 'File')) {
    const c = comps[f.Component_];
    // With one embedded cabinet 7-Zip opens it directly; with several it
    // extracts the cabinets, which were opened into cabFiles above.
    const src = [path.join(cabFiles, f.File), path.join(raw, f.File)].find((x) => fs.existsSync(x)) || path.join(raw, f.File);
    if (!c || !fs.existsSync(src)) { info.notRead.push(`File ${longName(f.FileName)} is not in an embedded cabinet`); continue; }
    placed.push({ src, rel: path.join(dirPath(c.Directory_), longName(f.FileName)) });
  }
  let root = installId && dirs[installId] ? dirPath(installId) : '';
  if (!installId) {
    const parts = placed.map((x) => path.dirname(x.rel).split(path.sep));
    root = (parts[0] || []).filter((seg, i) => parts.every((p) => p[i] === seg)).join(path.sep);
  }
  const left = [];
  for (const x of placed) {
    const rel = root ? path.relative(root, x.rel) : x.rel;
    if (rel.startsWith('..') || path.isAbsolute(rel)) { left.push(x.rel); continue; }
    const dest = path.join(payload, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(x.src, dest);
  }
  if (fs.existsSync(payload)) assertInside(payload);
  if (left.length) info.notRead.push(`${left.length} file(s) installed outside the main folder were left out: ${left.slice(0, 5).join(', ')}${left.length > 5 ? ', ...' : ''}`);
  info.read.push(`File, Component and Directory tables: ${placed.length - left.length} file(s) placed`);
  if (exeName) info.mainExe = exeName;
}

async function readNsis(file, work, payload, info, log) {
  log('Extracting with 7-Zip');
  const raw = path.join(work, 'nsis');
  await extract7(file, raw);
  const skip = (rel) => /^\$PLUGINSDIR[\\/]/i.test(rel) || /^\[NSIS\]\.nsi$/i.test(rel) || /^uninstall\.exe$/i.test(rel) || /^\$[A-Z_]+[\\/]/.test(rel);
  const outside = [];
  project.walk(raw, (f) => { const rel = path.relative(raw, f); if (/^\$[A-Z_]+[\\/]/.test(rel) && !/^\$PLUGINSDIR/i.test(rel)) outside.push(rel); });
  adopt(raw, payload, skip);
  info.read.push('Files under the install folder');
  info.notRead.push('NSIS script logic, pages, plug-in calls and the uninstaller are not carried over');
  if (outside.length) info.notRead.push(`${outside.length} file(s) installed to other folders were left out: ${outside.slice(0, 5).join(', ')}`);
}

async function readNupkg(nupkg, work, payload, info, log) {
  const raw = path.join(work, 'nupkg');
  await extract7(nupkg, raw);
  const spec = fs.readdirSync(raw).find((f) => /\.nuspec$/i.test(f));
  if (spec) {
    const x = fs.readFileSync(path.join(raw, spec), 'utf8');
    const tag = (t) => { const m = new RegExp(`<${t}>([^<]*)</${t}>`).exec(x); return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"') : ''; };
    info.name = tag('title') || tag('id');
    info.version = tag('version');
    info.publisher = tag('authors');
    info.squirrelId = tag('id');
    info.read.push('Package manifest: id, title, version, authors');
  }
  const lib = path.join(raw, 'lib');
  const fw = fs.existsSync(lib) ? fs.readdirSync(lib).map((d) => path.join(lib, d)).find((d) => fs.statSync(d).isDirectory()) : null;
  if (!fw) throw new Error('The package has no lib folder with files');
  adopt(fw, payload, (rel) => /^squirrel\.exe$/i.test(rel));
  info.read.push(`Files from ${path.relative(raw, fw)} (Squirrel's own Squirrel.exe dropped; the Squirrel target adds it back)`);
}

async function readSquirrel(file, work, payload, info, log) {
  log('Reading the package inside Setup.exe');
  const res = path.join(work, 'setup');
  await extract7(file, res);
  let nupkg = null;
  project.walk(res, (f) => { if (!nupkg && /-full\.nupkg$|\.nupkg$/i.test(f)) nupkg = f; });
  if (!nupkg) throw new Error('No package found inside this Setup.exe');
  info.notRead.push('Squirrel install and update hooks inside the app are not changed; delta packages are not read');
  await readNupkg(nupkg, work, payload, info, log);
}

async function readSfx(file, work, payload, info, log) {
  const bytes = fs.readFileSync(file);
  const a = bytes.indexOf(Buffer.from(';!@Install@!UTF-8!'));
  const b = a >= 0 ? bytes.indexOf(Buffer.from(';!@InstallEnd@!'), a) : -1;
  if (a >= 0 && b > a) {
    const cfg = bytes.slice(a, b).toString('utf8');
    const val = (k) => { const m = new RegExp(`^${k}="((?:[^"\\\\]|\\\\.)*)"`, 'm').exec(cfg); return m ? m[1].replace(/\\(.)/g, '$1') : ''; };
    const title = val('Title');
    const runProgram = val('RunProgram') || val('ExecuteFile');
    if (title) { const m = /^(.*?)\s+v?(\d+(?:\.\d+){1,3})$/.exec(title); info.name = m ? m[1] : title; if (m) info.version = m[2]; }
    if (runProgram) info.mainExe = runProgram.replace(/^"|"$/g, '').split(/\s+(?=[-/])/)[0];
    info.read.push('Self-extractor config: title and program to run');
  }
  log('Extracting with 7-Zip');
  const raw = path.join(work, 'sfx');
  await extract7(file, raw);
  adopt(raw, payload);
  info.read.push('Archive files');
}

async function readArchive(file, work, payload, info, log) {
  log('Extracting with 7-Zip');
  const raw = path.join(work, 'archive');
  await extract7(file, raw);
  // A single top folder in the archive is the app folder.
  let root = raw;
  const ents = fs.readdirSync(raw, { withFileTypes: true });
  if (ents.length === 1 && ents[0].isDirectory()) root = path.join(raw, ents[0].name);
  adopt(root, payload);
  info.read.push('Archive files');
}

async function readInno(file, work, payload, info, log, opts) {
  const ie = tools.locate().innoextract;
  if (ie) {
    log('Trying innoextract');
    const raw = path.join(work, 'inno');
    fs.mkdirSync(raw, { recursive: true });
    const r = await run(ie, ['-e', '-s', '-q', '-d', raw, file]);
    if (r.code === 0 && fs.existsSync(path.join(raw, 'app'))) {
      const l = await run(ie, ['--list', file]);
      const m = /"(.+?)\s+-\s+(.+?)"|Extracting "(.+?)"/.exec(l.out);
      if (m) { info.name = m[1] || m[3] || ''; info.version = m[2] || ''; }
      assertInside(raw);
      adopt(path.join(raw, 'app'), payload);
      info.read.push('Files under {app} via innoextract');
      const others = fs.readdirSync(raw).filter((d) => d !== 'app');
      if (others.length) info.notRead.push(`Files for other folders were left out: ${others.join(', ')}`);
      info.notRead.push('Inno Setup [Code] scripts, tasks and custom pages are not carried over');
      return;
    }
    info.notRead.push(`innoextract ${tools.PINS.innoextract.version} cannot read this installer (Inno Setup 7 or newer): ${(r.out.match(/Could not[^\n]*/) || [''])[0]}`);
  }
  if (!opts.capture) throw new Error('This Inno Setup installer is newer than innoextract can read. Convert again with "capture by installing" turned on: it installs silently for this user into a throwaway folder, copies the files and uninstalls again.');
  await captureInno(file, work, payload, info, log);
}

// Install silently into a throwaway folder, copy the files, uninstall. Only
// for installers the user trusts: the installer's own code runs. The user's
// PATH is saved and restored, as in the install test.
async function captureInno(file, work, payload, info, log) {
  const dir = path.join(work, 'capture', 'App');
  const savedPath = await registry.readUserPath();
  const before = await uninstallKeys();
  // Never capture over an existing install of the same app: Inno would
  // update it, and the uninstall afterwards would remove the real one.
  const norm = (s) => String(s).replace(/[^a-z0-9]/gi, '').toLowerCase();
  const guess = norm(fromFileName(file).name);
  for (const k of before.filter((x) => /_is1$/i.test(x))) {
    const dn = ((await registry.readValue(k, 'DisplayName')) || {}).value || '';
    if (guess && norm(dn).startsWith(guess)) throw new Error(`"${dn}" is already installed for this user. Capture would update and then remove it, so it stopped. Uninstall it first, or convert on another account.`);
  }
  log(`Installing silently into ${dir}`);
  let own = false;
  const r = await run(file, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', '/NOICONS', '/TASKS=', `/DIR=${dir}`], { timeoutMs: 600000 });
  if (r.code !== 0) throw new Error(`The installer exited with ${r.code}`);
  try {
    const added = (await uninstallKeys()).filter((k) => !before.includes(k));
    if (!added.length) throw new Error('The installer did not add a new Apps entry, so it updated an existing install. That install was left as it is; the capture stopped.');
    own = true;
    for (const k of added) {
      const v = async (n) => ((await registry.readValue(k, n)) || {}).value || '';
      info.name = info.name || (await v('DisplayName')).replace(/\s+(version\s+)?v?\d+(\.\d+){1,3}$/i, '');
      info.version = info.version || (await v('DisplayVersion'));
      info.publisher = info.publisher || (await v('Publisher'));
      const m = /\\\{?([0-9A-F-]{36})\}?_is1$/i.exec(k);
      if (m) info.appId = m[1];
    }
    const staged = path.join(work, 'capture', 'copy');
    fs.mkdirSync(staged, { recursive: true });
    project.walk(dir, (f) => {
      const rel = path.relative(dir, f);
      if (/^unins\d+\.(exe|dat|msg)$/i.test(rel)) return;
      const dest = path.join(staged, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(f, dest);
    });
    adopt(staged, payload);
    info.read.push('Files captured from a silent per-user install, plus name, version, publisher and AppId from its Apps entry');
    info.notRead.push('Registry values, shortcuts outside the install folder and [Code] scripts are not captured');
  } finally {
    const unins = own && fs.existsSync(dir) ? fs.readdirSync(dir).find((f) => /^unins\d+\.exe$/i.test(f)) : null;
    if (unins) {
      log('Uninstalling the capture install');
      await run(path.join(dir, unins), ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], { timeoutMs: 300000 }).catch(() => {});
      for (let i = 0; i < 40 && fs.existsSync(path.join(dir, unins)); i++) await sleep(500);
    }
    if ((await registry.readUserPath()) !== savedPath) await registry.restoreUserPath(savedPath);
  }
}

async function uninstallKeys() {
  const r = await run('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall'], { timeoutMs: 30000 });
  return r.out.split(/\r?\n/).map((s) => s.trim()).filter((s) => /^HKEY_/i.test(s)).map((s) => s.replace(/^HKEY_CURRENT_USER/i, 'HKCU'));
}

const READERS = { msi: readMsi, nsis: readNsis, squirrel: readSquirrel, nupkg: (f, w, p, i, l) => readNupkg(f, w, p, i, l), sfx: readSfx, zip: readArchive, '7z': readArchive, inno: readInno };

// Convert `file` into a new project folder under `outRoot`.
async function convert(file, outRoot, opts = {}) {
  const log = opts.log || (() => {});
  file = path.resolve(file);
  if (!fs.existsSync(file)) throw new Error(`Not found: ${file}`);
  const kind = await detect(file);
  log(`Detected: ${kind.label}`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'is-convert-'));
  const staging = path.join(work, 'payload');
  const info = { name: '', version: '', publisher: '', appId: '', mainExe: '', squirrelId: '', registry: [], startMenu: true, desktop: false, read: [], notRead: [] };
  try {
    await READERS[kind.format](file, work, staging, info, log, opts);
    if (!fs.existsSync(staging) || !fs.readdirSync(staging).length) throw new Error('No files were found in this installer');

    const guess = fromFileName(file);
    const main = info.mainExe && fs.existsSync(path.join(staging, info.mainExe)) ? info.mainExe : guessMainExe(staging, info.name || guess.name);
    const vi = main ? versionInfo(path.join(staging, main)) : {};
    const name = (info.name || vi.name || guess.name || 'Converted App').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 80).trim() || 'Converted App';
    // A version resource of 0.0.0.0 means "not set", so the file name wins.
    const viVersion = /^0+(\.0+)*$/.test(vi.version || '') ? '' : vi.version;
    const verRaw = info.version || viVersion || guess.version || '1.0.0';
    const version = (/\d+(\.\d+){0,3}/.exec(verRaw) || ['1.0.0'])[0];
    if (version !== verRaw) info.notRead.push(`Version "${verRaw}" shortened to ${version}`);

    const dirName = project.slug(name);
    const out = path.join(path.resolve(outRoot), dirName);
    if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} already exists and is not empty`);
    const payload = path.join(out, 'payload');
    fs.mkdirSync(out, { recursive: true });
    fs.renameSync(staging, payload);

    const p = project.defaults();
    Object.assign(p, {
      name, version,
      publisher: (info.publisher || vi.publisher || p.publisher).replace(/[<>:"/\\|?*\x00-\x1f]/g, '').slice(0, 80) || p.publisher,
      mainExe: main,
      payload: [{ source: 'payload', dest: '' }],
      registry: info.registry,
      shortcuts: { startMenu: info.startMenu, desktop: info.desktop },
    });
    if (info.appId && /^[0-9A-F-]{36}$/i.test(info.appId)) p.appId = info.appId.toUpperCase();
    if (info.squirrelId) p.squirrel = { ...p.squirrel, id: info.squirrelId };
    // Installer Studio's own update settings file goes back into the project,
    // not into the payload, so a rebuild writes a fresh one.
    const updateFile = path.join(payload, 'app-update.json');
    if (fs.existsSync(updateFile)) {
      try {
        const u = JSON.parse(fs.readFileSync(updateFile, 'utf8'));
        p.squirrel = { ...p.squirrel, feedUrl: String(u.feedUrl || ''), channel: u.channel && u.channel !== 'default' ? String(u.channel) : '' };
        fs.rmSync(updateFile);
        info.read.push(`app-update.json: Squirrel update feed ${p.squirrel.feedUrl || '(none)'}, channel ${p.squirrel.channel || 'default'}`);
      } catch { info.notRead.push('app-update.json could not be read and was kept as a payload file'); }
    }
    p.targets.squirrel = kind.format === 'squirrel' || kind.format === 'nupkg';
    if (!main) { p.targets.sfx = false; p.targets.squirrel = false; info.notRead.push('No main program found: the 7-Zip self-extractor and Squirrel targets were turned off'); }
    const projectFile = path.join(out, `${dirName}.isproj.json`);
    project.save(projectFile, p);

    const files = [];
    project.walk(payload, (f) => files.push({ path: path.relative(payload, f).split(path.sep).join('/'), size: fs.statSync(f).size, sha256: sha256File(f) }));
    const report = {
      source: file, sourceSha256: sha256File(file), format: kind.format, formatLabel: kind.label,
      convertedAt: new Date().toISOString(), method: opts.capture && kind.format === 'inno' ? 'capture by installing' : 'read without running the installer',
      project: { name: p.name, version: p.version, publisher: p.publisher, mainExe: p.mainExe, appId: p.appId, registryValues: p.registry.length },
      read: info.read, notRead: info.notRead, files,
    };
    fs.writeFileSync(path.join(out, 'conversion-report.json'), JSON.stringify(report, null, 2) + '\n');
    fs.writeFileSync(path.join(out, 'conversion-report.md'), reportMarkdown(report));
    log(`Wrote ${projectFile} with ${files.length} files`);
    return { projectFile, report };
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* temp folder; harmless if a handle lingers */ }
  }
}

function reportMarkdown(r) {
  const L = [`# Conversion report: ${r.project.name} ${r.project.version}`, '',
    `- Source: \`${path.basename(r.source)}\` (${r.formatLabel})`,
    `- Source SHA-256: \`${r.sourceSha256}\``,
    `- Method: ${r.method}`,
    `- Converted: ${r.convertedAt}`,
    `- Main program: ${r.project.mainExe || '(none found)'}`, '',
    '## Read', '', ...r.read.map((x) => `- ${x}`), '',
    '## Not carried over', '', ...(r.notRead.length ? r.notRead.map((x) => `- ${x}`) : ['- Nothing noted']), '',
    `## Files (${r.files.length})`, '', '| Path | Size | SHA-256 |', '| --- | ---: | --- |',
    ...r.files.map((f) => `| ${f.path.replace(/\|/g, '\\|')} | ${f.size} | \`${f.sha256.slice(0, 16)}\` |`), ''];
  return L.join('\n');
}

module.exports = { detect, convert, fromFileName, guessMainExe, csv };
