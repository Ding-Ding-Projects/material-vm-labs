'use strict';
// Installer Studio's main-process side as a module, so the stand-alone app and any app that
// embeds the studio register exactly the same handlers. The host passes in Electron's objects,
// the studio window getter, and an optional channel prefix so the channels cannot clash with its own.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const project = require('./core/project');
const tools = require('./core/tools');
const { buildProject, generateAll } = require('./core/build');
const vhd = require('./core/vhd');

const PRELOAD = path.join(__dirname, 'preload.js');
const PAGE = path.join(__dirname, 'renderer', 'index.html');

function register({ ipcMain, app, dialog, shell, getWindow, prefix = '', isTrusted }) {
  if (!ipcMain || !app || !dialog || !shell || typeof getWindow !== 'function') throw new Error('register needs ipcMain, app, dialog, shell and getWindow');
  if (!/^([a-z][a-z-]*:)?$/.test(prefix)) throw new Error('The channel prefix is lower-case letters and hyphens ending in one colon, or empty');
  if (typeof isTrusted !== 'function') isTrusted = (sender) => { const w = getWindow(); return !!w && !w.isDestroyed() && sender === w.webContents; };
  const channels = [];
  const RECENT = path.join(tools.HOME, 'recent.json');

  function send(msg) { const w = getWindow(); if (w && !w.isDestroyed()) w.webContents.send(prefix + 'studio:event', msg); }

  function readRecent() {
    try { return JSON.parse(fs.readFileSync(RECENT, 'utf8')).filter((f) => typeof f === 'string'); } catch { return []; }
  }
  function pushRecent(file) {
    const list = [file, ...readRecent().filter((f) => f !== file)].slice(0, 12);
    fs.mkdirSync(path.dirname(RECENT), { recursive: true });
    fs.writeFileSync(RECENT, JSON.stringify(list, null, 2));
  }

  function opened(file) {
    const p = project.load(file);
    pushRecent(file);
    return { file, project: p, errors: project.validate(p) };
  }

  const rebase = project.rebase;

  function sevenZip() {
    const z = tools.locate().sevenZip;
    if (!z) throw new Error('7-Zip is not installed yet. Use Get tools first.');
    return z;
  }
  function run(cmd, args) {
    return new Promise((resolve, reject) => {
      execFile(cmd, args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (err, out, errOut) => (err ? reject(new Error(errOut || err.message)) : resolve(out)));
    });
  }

  function handle(ch, fn) {
    channels.push(prefix + ch);
    ipcMain.handle(prefix + ch, async (e, ...args) => {
      // Only the studio's own window may call in, so a host app's other pages cannot drive builds.
      if (!isTrusted(e.sender)) return { ok: false, error: 'This window may not use Installer Studio' };
      try { return { ok: true, value: await fn(...args) }; } catch (err) { return { ok: false, error: err.message }; }
    });
  }

  handle('project:new', () => ({ file: null, project: project.normalize({}), errors: [] }));
  handle('project:recent', () => readRecent().filter((f) => fs.existsSync(f)));
  handle('project:openPath', (file) => opened(file));
  handle('project:open', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { filters: [{ name: 'Installer Studio project', extensions: ['json'] }], properties: ['openFile'] });
    return r.canceled ? null : opened(r.filePaths[0]);
  });
  handle('project:validate', (p) => project.validate(project.normalize(p)));
  handle('project:save', (file, p) => { project.save(file, project.normalize(p)); pushRecent(file); return file; });
  handle('project:saveAs', async (file, p) => {
    const r = await dialog.showSaveDialog(getWindow(), { defaultPath: `${project.slug(p.name || 'App')}.isproj.json`, filters: [{ name: 'Installer Studio project', extensions: ['json'] }] });
    if (r.canceled) return null;
    const out = r.filePath;
    // A new project has paths relative to nothing yet; keep absolute ones absolute.
    const next = file ? rebase(project.normalize(p), path.dirname(file), path.dirname(out)) : project.normalize(p);
    project.save(out, next);
    pushRecent(out);
    return { file: out, project: next };
  });

  // Export: either the project file alone (paths rebased to where it lands) or a
  // self-contained bundle zip that carries the payload files too.
  handle('project:export', async (file, p, mode) => {
    const base = path.dirname(file || path.join(os.homedir(), 'x'));
    if (mode === 'bundle') {
      if (!file) throw new Error('Save the project before exporting a bundle');
      const r = await dialog.showSaveDialog(getWindow(), { defaultPath: `${project.slug(p.name)}-bundle.zip`, filters: [{ name: 'Zip bundle', extensions: ['zip'] }] });
      if (r.canceled) return null;
      const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'is-bundle-'));
      try {
        const np = project.normalize(p);
        const copyIn = (src, sub) => {
          const abs = project.resolveSource(base, src);
          const dest = path.join(stage, sub, path.basename(abs));
          fs.cpSync(abs, dest, { recursive: true });
          return path.relative(stage, dest).split(path.sep).join('/');
        };
        np.payload = np.payload.map((e, i) => ({ ...e, source: copyIn(e.source, `payload/${i}`) }));
        if (np.license) np.license = copyIn(np.license, 'extras');
        if (np.icon) np.icon = copyIn(np.icon, 'extras');
        project.save(path.join(stage, `${project.slug(np.name)}.isproj.json`), np);
        fs.rmSync(r.filePath, { force: true });
        await run(sevenZip(), ['a', '-tzip', '-mx=5', r.filePath, path.join(stage, '*')]);
        return r.filePath;
      } finally { fs.rmSync(stage, { recursive: true, force: true }); }
    }
    const r = await dialog.showSaveDialog(getWindow(), { defaultPath: `${project.slug(p.name)}.isproj.json`, filters: [{ name: 'Installer Studio project', extensions: ['json'] }] });
    if (r.canceled) return null;
    project.save(r.filePath, rebase(project.normalize(p), base, path.dirname(r.filePath)));
    return r.filePath;
  });

  handle('project:import', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { filters: [{ name: 'Project or bundle', extensions: ['json', 'zip'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    if (!/\.zip$/i.test(src)) return opened(src);
    const d = await dialog.showOpenDialog(getWindow(), { title: 'Choose an empty folder to unpack the bundle into', properties: ['openDirectory', 'createDirectory'] });
    if (d.canceled) return null;
    const dest = d.filePaths[0];
    if (fs.readdirSync(dest).length) throw new Error('Pick an empty folder for the bundle');
    await run(sevenZip(), ['x', '-y', `-o${dest}`, src]);
    const proj = fs.readdirSync(dest).find((f) => f.endsWith('.isproj.json'));
    if (!proj) throw new Error('No .isproj.json found in that bundle');
    return opened(path.join(dest, proj));
  });

  handle('project:exportScripts', async (file, p) => {
    if (!file) throw new Error('Save the project first so paths can be resolved');
    const d = await dialog.showOpenDialog(getWindow(), { title: 'Folder for generated scripts', properties: ['openDirectory', 'createDirectory'] });
    if (d.canceled) return null;
    const g = await generateAll(file, project.normalize(p), d.filePaths[0]);
    return { dir: g.workDir, files: Object.values(g.scripts).map((s) => s.path) };
  });

  handle('payload:expand', (file, p) => {
    const dir = file ? path.dirname(file) : os.homedir();
    const np = project.normalize(p);
    const out = [];
    for (const [i, e] of np.payload.entries()) {
      const abs = project.resolveSource(dir, e.source);
      if (!fs.existsSync(abs)) { out.push({ entry: i, rel: e.dest || path.basename(abs), size: 0, missing: true, abs }); continue; }
      try {
        for (const f of project.expandPayload(dir, [e])) out.push({ entry: i, rel: f.rel, size: f.size, abs: f.abs });
      } catch (err) { out.push({ entry: i, rel: e.source, size: 0, error: err.message, abs }); }
    }
    return out;
  });
  handle('payload:pickFiles', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  });
  handle('payload:pickFolder', async () => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openDirectory'] });
    return r.canceled ? [] : r.filePaths;
  });
  handle('dialog:pickFile', async (filters) => {
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile'], filters: filters || [] });
    return r.canceled ? null : r.filePaths[0];
  });

  // The built-in file browser. Async reads keep a slow drive from freezing the window.
  handle('fs:list', async (dir) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const out = [];
    for (const e of entries) {
      if (!e.isDirectory() && !e.isFile()) continue;
      let size = 0;
      if (e.isFile()) { try { size = (await fs.promises.stat(path.join(dir, e.name))).size; } catch { /* unreadable */ } }
      out.push({ name: e.name, dir: e.isDirectory(), size, path: path.join(dir, e.name) });
    }
    out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    return { dir, parent: path.dirname(dir) === dir ? null : path.dirname(dir), entries: out };
  });
  // The file browser starts in the home folder; capture mode with a demo
  // home uses that folder's parent, so screenshots show no account path.
  function browseHome() {
    return process.env.INSTALLER_STUDIO_CAPTURE && process.env.INSTALLER_STUDIO_HOME ? path.dirname(process.env.INSTALLER_STUDIO_HOME) : os.homedir();
  }
  // Drive letters without touching each drive, so an unresponsive drive cannot stall us.
  handle('fs:drives', () => new Promise((resolve) => {
    execFile('fsutil', ['fsinfo', 'drives'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      const list = err ? ['C:\\'] : (out.match(/[A-Z]:\\/g) || ['C:\\']);
      resolve([browseHome(), ...list]);
    });
  }));
  handle('shell:reveal', (p) => { shell.showItemInFolder(p); return true; });
  handle('shell:open', (p) => shell.openPath(p));

  handle('tools:status', () => tools.status());
  handle('tools:get', async (which) => {
    await tools.acquire(which, (line) => send({ type: 'tools', line }), (pr) => send({ type: 'toolProgress', ...pr }));
    return tools.status();
  });
  handle('tools:catalog', () => tools.catalog());
  handle('sign:status', () => ({ signtool: require('./core/signing').findSigntool() }));
  handle('tools:folder', () => { fs.mkdirSync(tools.TOOLS, { recursive: true }); return shell.openPath(tools.TOOLS); });
  // Removes a tool this app installed under its own tools folder; tools found
  // elsewhere on the machine (for example Program Files) are never touched.
  handle('tools:remove', (id) => {
    const dirs = { inno: ['inno'], nsis: ['nsis'], wix: ['wix'], sevenzip: ['7zip', 'lzma'], squirrel: ['squirrel'], sevenFull: ['7zip-full'], innoextract: ['innoextract'] }[id];
    if (!dirs) throw new Error(`Unknown tool ${id}`);
    let removed = 0;
    for (const d of dirs) {
      const full = path.join(tools.TOOLS, d);
      if (path.dirname(full) !== tools.TOOLS) throw new Error('Refusing a path outside the tools folder');
      if (fs.existsSync(full)) { fs.rmSync(full, { recursive: true, force: true }); removed++; }
    }
    if (!removed) throw new Error('That tool is not in the Installer Studio tools folder, so there is nothing to remove');
    return tools.catalog();
  });

  // Installer converters: read an existing installer into a new project.
  handle('convert:status', () => tools.converterStatus());
  handle('convert:pickInstaller', async () => {
    // Capture mode picks the evidence file without a dialog.
    if (process.env.INSTALLER_STUDIO_CAPTURE && process.env.INSTALLER_STUDIO_CONVERT) return process.env.INSTALLER_STUDIO_CONVERT;
    const r = await dialog.showOpenDialog(getWindow(), { properties: ['openFile'], filters: [{ name: 'Installers and packages', extensions: ['exe', 'msi', 'nupkg', 'zip', '7z'] }, { name: 'All files', extensions: ['*'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('convert:detect', (file) => require('./core/convert').detect(file));
  handle('convert:run', async (file, outRoot, capture) => {
    const { convert } = require('./core/convert');
    const r = await convert(file, outRoot, { capture: !!capture, log: (line) => send({ type: 'log', target: 'convert', line }) });
    pushRecent(r.projectFile);
    return r;
  });
  handle('convert:defaultOut', () => (process.env.INSTALLER_STUDIO_CAPTURE && process.env.INSTALLER_STUDIO_CONVERT_OUT) || path.join(app.getPath('documents'), 'Installer Studio', 'Converted'));

  handle('build:run', async (file, p, targets, signPassword) => {
    if (!file) throw new Error('Save the project first');
    project.save(file, project.normalize(p));
    // The certificate password lives only for this call; it is never saved.
    const r = await buildProject(file, { targets, signPassword: typeof signPassword === 'string' ? signPassword : '', onEvent: (e) => send({ ...e, channel: 'build' }) });
    return r.results;
  });
  handle('test:run', async (file, p, signPassword) => {
    if (!file) throw new Error('Save the project first');
    project.save(file, project.normalize(p));
    const { testProject } = require('./core/install-test');
    return testProject(file, { signPassword: typeof signPassword === 'string' ? signPassword : '', onEvent: (e) => send({ ...e, channel: 'test' }) });
  });

  handle('vhd:pick', async (mode, name) => {
    if (mode === 'new') {
      const r = await dialog.showSaveDialog(getWindow(), { defaultPath: `${project.slug(name || 'Payload')}.vhdx`, filters: [{ name: 'Virtual disk', extensions: ['vhdx'] }] });
      return r.canceled ? null : r.filePath;
    }
    const r = await dialog.showOpenDialog(getWindow(), { filters: [{ name: 'Virtual disk', extensions: ['vhdx', 'vhd'] }], properties: ['openFile'] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('vhd:create', async (file, mb, label) => { const d = await vhd.create(file, mb, label); shell.openPath(d.root); return d; });
  handle('vhd:attach', async (file) => { const d = await vhd.attach(file); shell.openPath(d.root); return d; });
  handle('vhd:detach', (file) => vhd.detach(file));
  // Copy the disk into <project>/disk-payload and make sure the project references it.
  handle('vhd:sync', (file, p, root) => {
    if (!file) throw new Error('Save the project first');
    const dest = path.join(path.dirname(file), 'disk-payload');
    const r = vhd.syncInto(root, dest);
    const np = project.normalize(p);
    if (!np.payload.some((e) => e.source === 'disk-payload')) np.payload.push({ source: 'disk-payload', dest: '' });
    project.save(file, np);
    return { ...r, project: np };
  });
  // No-admin alternative: a plain folder in the project that File Explorer opens.
  handle('staging:open', (file, p) => {
    if (!file) throw new Error('Save the project first');
    const dest = path.join(path.dirname(file), 'staging');
    fs.mkdirSync(dest, { recursive: true });
    const np = project.normalize(p);
    if (!np.payload.some((e) => e.source === 'staging')) np.payload.push({ source: 'staging', dest: '' });
    project.save(file, np);
    shell.openPath(dest);
    return { dest, project: np };
  });

  // Removes every handler this call registered, for a host that unloads the studio.
  return { channels, unregister() { for (const ch of channels) ipcMain.removeHandler(ch); } };
}

// Options for the studio window: sandboxed, isolated, no Node in the page. The prefix reaches
// the preload as an argument so it calls the same prefixed channels.
function windowOptions(prefix = '') {
  return {
    width: 1440, height: 920, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b0d14', title: 'Installer Studio', show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true, additionalArguments: prefix ? [`--studio-prefix=${prefix}`] : [] },
  };
}

// Keeps the studio page inside its window: https links open in the browser, nothing else navigates.
function lockDown(win, shell) {
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

module.exports = { register, windowOptions, lockDown, PRELOAD, PAGE };
