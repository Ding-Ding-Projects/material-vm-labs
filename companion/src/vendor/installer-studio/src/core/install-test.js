'use strict';
// Silent install test: installs each built output into a throwaway folder,
// checks every payload file, the PATH entry, registry values and the
// Add/Remove Programs entry, then uninstalls and checks everything is gone.
// The user's PATH is saved first and must come back byte for byte; if it does
// not, the saved value is written back and the test fails.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const project = require('./project');
const { buildProject } = require('./build');
const tools = require('./tools');

const registry = require('./registry');
const system = require('./system-checks');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Runs a program and waits, with a hard time limit so a stuck installer
// (for example one showing a dialog nobody can see) fails the test instead
// of hanging it.
const runWait = (cmd, args, opts = {}) => new Promise((resolve, reject) => {
  const { timeoutMs = 180000, ...rest } = opts;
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

// msiexec parses its own command line, so it gets a verbatim string with
// PROPERTY="value" quoting that Node's own quoting would break.
const msiexec = (argline, timeoutMs) => runWait('msiexec.exe', [argline], { windowsVerbatimArguments: true, timeoutMs });

const { readUserPath, restoreUserPath } = registry;
const hasPathEntry = (saved, dir) => registry.pathEntries(saved).some((e) => e.replace(/\\$/, '').toLowerCase() === dir.toLowerCase());

function checkFiles(dir, files) {
  const missing = files.filter((f) => {
    const p = path.join(dir, f.rel);
    return !fs.existsSync(p) || fs.statSync(p).size !== f.size;
  });
  return missing.map((f) => f.rel);
}

async function waitGone(dir, files, ms = 60000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (!files.some((f) => fs.existsSync(path.join(dir, f.rel)))) return true;
    await sleep(500);
  }
  return false;
}

// Another install still finishing makes msiexec answer 1618; wait and retry.
async function msiexecRetry(argline) {
  for (let i = 0; ; i++) {
    const r = await msiexec(argline);
    if (r.code !== 1618 || i >= 12) return r;
    await sleep(5000);
  }
}

// Uninstalls a test install. Inno and NSIS run the uninstaller they left in
// the folder (or, if the folder is wrong, the one recorded in Apps); the MSI
// is removed by every product code under its upgrade code, so a rebuilt
// package with a new product code still finds the installed one.
async function uninstall(t, built, p, dir, base) {
  if (t === 'wix') {
    const codes = await registry.relatedProducts(p.appId, p.scope);
    let last = { code: 0 };
    for (const code of codes) last = await msiexecRetry(`/x ${code} /qn /norestart /l*v "${path.join(base, 'uninstall.log')}"`);
    return last;
  }
  const exeName = t === 'inno' ? 'unins000.exe' : 'uninstall.exe';
  let exe = path.join(dir, exeName);
  if (!fs.existsSync(exe)) {
    const key = await registry.uninstallKey(t, p.appId, p.scope);
    const loc = key && await registry.readValue(key, 'InstallLocation');
    if (loc) exe = path.join(loc.value, exeName);
  }
  if (!fs.existsSync(exe)) return { code: -1 };
  return t === 'inno' ? runWait(exe, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']) : runWait(exe, ['/S']);
}

async function testOne(t, built, p, files, log) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), `is-test-${t}-`));
  const dir = path.join(base, 'App Folder');
  const notes = [];
  let installed = false;
  let uninstalled = false;
  try {
    if (t === 'zip' || t === 'sfx') {
      if (t === 'zip') {
        const z = tools.locate().sevenZip;
        const r = await runWait(z, ['x', built.output, `-o${dir}`, '-y']);
        if (r.code !== 0) throw new Error('Extract failed');
        const miss = checkFiles(dir, files);
        if (miss.length) throw new Error(`Missing or wrong size: ${miss.join(', ')}`);
        return `${files.length} files extract intact`;
      }
      // The self-extractor runs the main program; the sample writes a marker.
      const marker = path.join(base, 'marker.txt');
      const r = await runWait(built.output, [], { env: { ...process.env, INSTALLER_STUDIO_MARKER: marker } });
      if (r.code !== 0) throw new Error(`Exited with ${r.code}`);
      for (let i = 0; i < 40 && !fs.existsSync(marker); i++) await sleep(250);
      if (!fs.existsSync(marker)) throw new Error('The main program did not run (no marker file)');
      return `extracted and ran ${p.mainExe}: "${fs.readFileSync(marker, 'utf8').slice(0, 60)}..."`;
    }

    if (t === 'squirrel') return await testSquirrel(built, p, files, log);

    // An all-users install writes to HKLM and the system PATH, which needs
    // administrator rights; without them it is refused with a clear reason.
    const machine = p.scope === 'machine';
    if (machine && !(await registry.isElevated())) throw new Error('This is an all-users install, so the test needs administrator rights. Run it from an elevated prompt, or switch the project to per-user to test without them');
    const hive = machine ? 'HKLM' : 'HKCU';
    const regRoot = (x) => (x.root === 'HKLM' ? 'HKLM' : 'HKCU');
    // A per-user install cannot write HKLM, so those values are only checked
    // for all-users installs.
    const testedRegistry = p.registry.filter((x) => machine || x.root !== 'HKLM');
    await system.preflight(p);
    // An earlier install under the same upgrade code (for example from a test
    // that was cut short) makes Windows Installer share components with it,
    // so the checks would mislead. It is refused before anything is installed,
    // so the clean-up never removes an install the test did not make.
    if (t === 'wix') {
      const earlier = await registry.relatedProducts(p.appId, p.scope);
      if (earlier.length) throw new Error(`An earlier install of this MSI is still present (${earlier.join(', ')}). Remove it with msiexec /x <product code>, then test again`);
    }
    log(`installing silently into ${dir}`);
    let r;
    installed = true;
    // The first settings field is answered on the command line, the rest keep
    // their defaults, so both routes are checked.
    const fields = project.settingInputs(p);
    // A value the first field would not get by itself: the other checkbox
    // state, the last choice, or a marker text.
    const f0 = fields[0];
    // The NSIS command line is passed verbatim, so a choice with spaces is skipped.
    let cmdValue = 'from-install-test';
    if (f0 && f0.type === 'checkbox') cmdValue = f0.default === '1' ? '0' : '1';
    if (f0 && f0.type === 'choice') cmdValue = [...f0.choices].reverse().find((c) => c !== f0.default && !/\s/.test(c)) || f0.default;
    const setArg = fields.length ? { inno: [`/${fields[0].name}=${cmdValue}`], nsis: `/${fields[0].name}=${cmdValue} `, wix: ` ${fields[0].name.toUpperCase()}="${cmdValue}"` } : { inno: [], nsis: '', wix: '' };
    if (t === 'inno') r = await runWait(built.output, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', machine ? '/ALLUSERS' : '/CURRENTUSER', ...setArg.inno, `/DIR=${dir}`, `/LOG=${path.join(base, 'install.log')}`]);
    // NSIS reads /D= raw: it must come last and must not be quoted, even
    // with spaces, so the command line is passed verbatim.
    else if (t === 'nsis') r = await runWait(built.output, [`/S ${setArg.nsis}/D=${dir}`], { windowsVerbatimArguments: true });
    else if (t === 'wix') {
      r = await msiexecRetry(`/i "${built.output}" /qn /norestart ${setArg.wix} INSTALLFOLDER="${dir}\\" /l*v "${path.join(base, 'install.log')}"`);
    }
    if (r.code === 1618) throw new Error('Windows Installer stayed busy with another installation (1618) for a minute. Let it finish, or restart the Windows Installer service, then test again');
    if (r.code !== 0) throw new Error(`Installer exited with ${r.code}`);
    const miss = checkFiles(dir, files);
    if (miss.length) throw new Error(`After install, missing or wrong size: ${miss.slice(0, 5).join(', ')}`);
    notes.push(`${files.length} files`);

    if (p.addToPath) {
      if (!hasPathEntry(await registry.readScopePath(p.scope), dir)) throw new Error(`PATH entry was not added to the ${p.scope === 'machine' ? 'system' : 'user'} PATH`);
      notes.push('PATH added');
    }
    for (const reg of testedRegistry) {
      const v = await registry.readValue(`${regRoot(reg)}\\${reg.key}`, reg.name || '');
      if (!v || String(v.value) !== String(reg.value)) throw new Error(`Registry ${regRoot(reg)}\\${reg.key}\\${reg.name} is "${v && v.value}", expected "${reg.value}"`);
    }
    if (p.registry.length) notes.push('registry ok');
    const setKey = `${hive}\\${project.settingsKey(p)}`;
    for (const [i, fl] of fields.entries()) {
      const want = i === 0 ? cmdValue : fl.default;
      const v = await registry.readValue(setKey, fl.name);
      if (!v || String(v.value) !== want) throw new Error(`Setting ${fl.name} is "${v && v.value}", expected "${want}"`);
    }
    if (fields.length) notes.push(`${fields.length} settings saved`);
    notes.push(...(await system.afterInstall(p, dir)));
    const listed = () => registry.isListed(t, p.appId, p.scope);
    if (!(await listed())) throw new Error('No Add/Remove Programs entry');
    notes.push('listed in Apps');

    log('uninstalling');
    uninstalled = true;
    const u = await uninstall(t, built, p, dir, base);
    if (u.code !== 0) throw new Error(`Uninstall exited with ${u.code}`);
    if (!(await waitGone(dir, files))) throw new Error('Files left behind after uninstall');
    await sleep(1500);
    if (await listed()) throw new Error('Apps entry left behind after uninstall');
    if (p.addToPath && hasPathEntry(await registry.readScopePath(p.scope), dir)) throw new Error('PATH entry left behind');
    for (const reg of testedRegistry) {
      if (await registry.readValue(`${regRoot(reg)}\\${reg.key}`, reg.name || '')) throw new Error(`Registry value ${reg.name} left behind`);
    }
    for (const fl of fields) {
      if (await registry.readValue(setKey, fl.name)) throw new Error(`Setting ${fl.name} left behind`);
    }
    await system.afterUninstall(p, dir);
    notes.push('uninstall clean');
    return notes.join(', ');
  } catch (err) {
    // A failed check must not leave the test install behind.
    if (installed && !uninstalled) {
      log('cleaning up after the failure');
      await uninstall(t, built, p, dir, base).catch(() => {});
    }
    if (installed) await system.cleanup(p, dir).catch(() => {});
    throw err;
  } finally {
    try { fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch { /* a log may still be open; the temp folder is harmless */ }
  }
}

// Squirrel always installs per user into %LOCALAPPDATA%\<id>\app-<version>
// and lists itself under the package id. The folder must not exist already,
// so a real installation is never touched by the test.
async function testSquirrel(built, p, files, log) {
  const { packageId, semver } = require('./generators/squirrel');
  const id = packageId(p);
  const root = path.join(process.env.LOCALAPPDATA, id);
  if (fs.existsSync(root)) throw new Error(`${root} already exists; the test will not touch an existing install`);
  const appDir = path.join(root, `app-${semver(p.version)}`);
  const key = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${id}`;
  const update = path.join(root, 'Update.exe');
  let installed = false;
  try {
    log(`installing silently into ${root}`);
    installed = true;
    const r = await runWait(built.output, ['--silent']);
    if (r.code !== 0) throw new Error(`Setup exited with ${r.code}`);
    const miss = checkFiles(appDir, files);
    if (miss.length) throw new Error(`After install, missing or wrong size: ${miss.slice(0, 5).join(', ')}`);
    if (!fs.existsSync(update)) throw new Error('Update.exe was not installed');
    if (!(await registry.readValue(key, 'DisplayName'))) throw new Error('No Add/Remove Programs entry');
    // Setup starts the main program once after installing; let it exit so
    // its files are not locked while Squirrel removes them.
    await sleep(5000);
    log('uninstalling');
    const u = await runWait(update, ['--uninstall', '-s']);
    installed = false;
    if (u.code !== 0) throw new Error(`Uninstall exited with ${u.code}`);
    // Squirrel cannot delete the running Update.exe or programs it just
    // launched, so it removes what it can and leaves a .dead marker; the next
    // Setup run deletes such folders. Everything else must be gone.
    const rest = files.filter((f) => !/\.exe$/i.test(f.rel));
    if (!(await waitGone(appDir, rest))) throw new Error('Files left behind after uninstall');
    await sleep(1500);
    if (await registry.readValue(key, 'DisplayName')) throw new Error('Apps entry left behind after uninstall');
    let tail = 'uninstall clean';
    if (fs.existsSync(root)) {
      if (!fs.existsSync(path.join(root, '.dead'))) throw new Error(`${root} left behind without a .dead marker`);
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      tail = 'uninstall clean apart from Squirrel\'s .dead folder (programs only), removed by the test';
    }
    return `${files.length} files in app-${semver(p.version)}, Update.exe, listed in Apps, ${tail}`;
  } catch (err) {
    if (installed && fs.existsSync(update)) await runWait(update, ['--uninstall', '-s']).catch(() => {});
    throw err;
  }
}

async function testProject(projectFile, opts = {}) {
  const onEvent = opts.onEvent || (() => {});
  const p = project.load(projectFile);
  const built = await buildProject(projectFile, { signPassword: opts.signPassword, onEvent: (e) => { if (e.type === 'fail') onEvent({ target: e.target, line: `build failed: ${e.error}` }); } });
  const files = project.expandPayload(path.dirname(path.resolve(projectFile)), p.payload);
  const savedPath = await readUserPath();
  const savedEnv = await system.snapshot(p);
  const results = [];
  try {
    for (const b of built.results) {
      if (!b.ok) { results.push({ target: b.target, ok: false, detail: `build failed: ${b.error}` }); continue; }
      try {
        const detail = await testOne(b.target, b, p, files, (line) => onEvent({ target: b.target, line }));
        results.push({ target: b.target, ok: true, detail });
      } catch (e) {
        results.push({ target: b.target, ok: false, detail: e.message });
      }
      // PATH must be exactly as it was after every target.
      const after = await readUserPath();
      if (after !== savedPath) {
        await restoreUserPath(savedPath);
        results.push({ target: b.target, ok: false, detail: 'User PATH changed after uninstall; restored the saved value' });
      }
      const envChanged = await system.restore(savedEnv);
      if (envChanged.length) results.push({ target: b.target, ok: false, detail: `Variables changed after uninstall (${envChanged.join(', ')}); restored the saved values` });
    }
  } finally {
    if ((await readUserPath()) !== savedPath) await restoreUserPath(savedPath);
    await system.restore(savedEnv);
  }
  return results;
}

module.exports = { testProject };
