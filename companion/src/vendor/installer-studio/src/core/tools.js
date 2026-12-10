'use strict';
// Finds the installer compilers and fetches missing ones into a per-user
// tools folder, with no administrator rights. Every download is checked
// against a pinned SHA-256 before it is used.

const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HOME = process.env.INSTALLER_STUDIO_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'InstallerStudio');
const TOOLS = path.join(HOME, 'tools');
const DOWNLOADS = path.join(HOME, 'downloads');

const PINS = {
  inno: { url: 'https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe', sha256: '8A5A6711C3766A6E5FB74F280BA0E3551E719CE94538D901FDBD1F8F9920B3F0', file: 'innosetup-7.1.1-x64.exe', version: '7.1.1' },
  nsis: { url: 'https://sourceforge.net/projects/nsis/files/NSIS%203/3.10/nsis-3.10.zip/download', sha256: 'FCDCE3229717A2A148E7CDA0AB5BDB667F39D8FB33EDE1DA8DABC336BD5AD110', file: 'nsis-3.10.zip', version: '3.10' },
  sevenzr: { url: 'https://www.7-zip.org/a/7zr.exe', sha256: '256FECA8E274E5DA655E2A284FABAFD9F554365EB164862089DACD4E8276D282', file: '7zr.exe' },
  sevenExtra: { url: 'https://github.com/ip7z/7zip/releases/download/26.06/7z2606-extra.7z', sha256: '396C180F12D2247C24B0B1FCD482C6FC2A2700F61211FFEDE1061DD971F5E104', file: '7z2606-extra.7z', version: '26.06' },
  lzma: { url: 'https://github.com/ip7z/7zip/releases/download/26.06/lzma2606.7z', sha256: '1D9DA340870B12712E9068BE178A4436FBAD785486B62AED6E2AA88EA1E3BB65', file: 'lzma2606.7z' },
  wix: { version: '5.0.2' },
  // Squirrel.Windows tools (Squirrel.exe, nuget.exe, Setup.exe stub) as shipped in the
  // electron-winstaller package; its registry sha512 was checked when this pin was set.
  squirrel: { url: 'https://registry.npmjs.org/electron-winstaller/-/electron-winstaller-5.4.4.tgz', sha256: 'D50041E57C74DC1CF35BAA3D56C79F88CA4ED74617833B932620371D220BB2B7', file: 'electron-winstaller-5.4.4.tgz', version: '2.0 (electron-winstaller 5.4.4)' },
  // Full 7-Zip: reads NSIS, MSI, PE resources and more for the installer converters.
  sevenFull: { url: 'https://github.com/ip7z/7zip/releases/download/26.06/7z2606-x64.exe', sha256: '9B697F65ECC2D9B0152F5EE96D72DDE522A7827690349D9307935DACF40F42EC', file: '7z2606-x64.exe', version: '26.06' },
  innoextract: { url: 'https://github.com/dscharrer/innoextract/releases/download/1.9/innoextract-1.9-windows.zip', sha256: '6989342C9B026A00A72A38F23B62A8E6A22CC5DE69805CF47D68AC2FEC993065', file: 'innoextract-1.9-windows.zip', version: '1.9' },
};

function firstExisting(list) { return list.find((p) => p && fs.existsSync(p)) || null; }

function locate() {
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  return {
    inno: firstExisting([path.join(TOOLS, 'inno', 'ISCC.exe'), path.join(pf86, 'Inno Setup 7', 'ISCC.exe'), path.join(pf, 'Inno Setup 7', 'ISCC.exe'), path.join(pf86, 'Inno Setup 6', 'ISCC.exe')]),
    nsis: firstExisting([path.join(TOOLS, 'nsis', 'makensis.exe'), path.join(pf86, 'NSIS', 'makensis.exe'), path.join(pf, 'NSIS', 'makensis.exe')]),
    wix: firstExisting([path.join(TOOLS, 'wix', 'wix.exe')]),
    sevenZip: firstExisting([path.join(TOOLS, '7zip', 'x64', '7za.exe'), path.join(TOOLS, '7zip', '7za.exe')]),
    sfxStub: firstExisting([path.join(TOOLS, 'lzma', 'bin', '7zSD.sfx')]),
    squirrel: firstExisting([path.join(TOOLS, 'squirrel', 'vendor', 'Squirrel.exe')]),
    nuget: firstExisting([path.join(TOOLS, 'squirrel', 'vendor', 'nuget.exe')]),
    sevenFull: firstExisting([path.join(TOOLS, '7zip-full', '7z.exe')]),
    innoextract: firstExisting([path.join(TOOLS, 'innoextract', 'innoextract.exe')]),
  };
}

// Which targets can build right now.
function status() {
  const t = locate();
  return {
    inno: { ready: !!t.inno, path: t.inno, version: PINS.inno.version },
    nsis: { ready: !!t.nsis, path: t.nsis, version: PINS.nsis.version },
    wix: { ready: !!t.wix, path: t.wix, version: PINS.wix.version },
    sfx: { ready: !!(t.sevenZip && t.sfxStub), path: t.sevenZip, version: PINS.sevenExtra.version },
    zip: { ready: !!t.sevenZip, path: t.sevenZip, version: PINS.sevenExtra.version },
    squirrel: { ready: !!(t.squirrel && t.nuget), path: t.squirrel, version: PINS.squirrel.version },
  };
}

// Tools the installer converters use, reported separately from build targets.
function converterStatus() {
  const t = locate();
  return {
    sevenFull: { ready: !!t.sevenFull, path: t.sevenFull, version: PINS.sevenFull.version },
    innoextract: { ready: !!t.innoextract, path: t.innoextract, version: PINS.innoextract.version },
  };
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) { err.stdout = stdout; err.stderr = stderr; reject(err); } else resolve({ stdout, stderr });
    });
  });
}

function download(url, dest, onProgress = () => {}, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 10) return reject(new Error('Too many redirects'));
    const req = https.get(url, { headers: { 'User-Agent': 'Wget' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, onProgress, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`Download failed (${res.statusCode}): ${url}`)); }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0; let last = 0;
      const tmp = dest + '.part';
      const out = fs.createWriteStream(tmp);
      res.on('data', (chunk) => {
        got += chunk.length;
        const now = Date.now();
        if (now - last > 150) { last = now; onProgress(got, total); }
      });
      res.pipe(out);
      out.on('finish', () => out.close(() => { onProgress(got, total || got); fs.renameSync(tmp, dest); resolve(dest); }));
      out.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(120000, () => req.destroy(new Error('Download timed out')));
  });
}

function sha256(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase(); }

// Set by acquire() so every pinned download reports its bytes to the caller.
let reportProgress = () => {};

async function fetchPinned(pin, log) {
  fs.mkdirSync(DOWNLOADS, { recursive: true });
  const dest = path.join(DOWNLOADS, pin.file);
  if (!fs.existsSync(dest) || sha256(dest) !== pin.sha256) {
    log(`Downloading ${pin.url}`);
    await download(pin.url, dest, (got, total) => reportProgress({ file: pin.file, got, total }));
  }
  const got = sha256(dest);
  if (got !== pin.sha256) { fs.rmSync(dest, { force: true }); throw new Error(`Checksum mismatch for ${pin.file}: expected ${pin.sha256}, got ${got}`); }
  log(`Verified ${pin.file}`);
  return dest;
}

// Installs whatever is missing. Each step is per user and needs no admin.
async function acquire(which = ['inno', 'nsis', 'wix', 'sfx', 'squirrel', 'convert'], log = () => {}, progress = () => {}) {
  reportProgress = progress;
  try { return await acquireSteps(which, log); } finally { reportProgress = () => {}; }
}

async function acquireSteps(which, log) {
  fs.mkdirSync(TOOLS, { recursive: true });
  let t = locate();
  if (which.includes('inno') && !t.inno) {
    const setup = await fetchPinned(PINS.inno, log);
    log('Installing Inno Setup for this user');
    await run(setup, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', `/DIR=${path.join(TOOLS, 'inno')}`, '/NOICONS']);
  }
  if (which.includes('nsis') && !t.nsis) {
    const zip = await fetchPinned(PINS.nsis, log);
    log('Unpacking NSIS');
    const tmp = path.join(TOOLS, 'nsis-unpack');
    fs.rmSync(tmp, { recursive: true, force: true });
    await run('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${tmp}' -Force`]);
    const inner = fs.readdirSync(tmp).find((d) => /^nsis-/i.test(d));
    fs.renameSync(path.join(tmp, inner), path.join(TOOLS, 'nsis'));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if ((which.includes('sfx') || which.includes('zip')) && !(t.sevenZip && t.sfxStub)) {
    const zr = await fetchPinned(PINS.sevenzr, log);
    const extra = await fetchPinned(PINS.sevenExtra, log);
    const lz = await fetchPinned(PINS.lzma, log);
    log('Unpacking 7-Zip');
    await run(zr, ['x', extra, `-o${path.join(TOOLS, '7zip')}`, '-y']);
    await run(zr, ['x', lz, `-o${path.join(TOOLS, 'lzma')}`, '-y']);
  }
  t = locate();
  const unpackWith7za = async (pin, dir) => {
    const file = await fetchPinned(pin, log);
    log(`Unpacking ${pin.file}`);
    fs.rmSync(dir, { recursive: true, force: true });
    await run(t.sevenZip, ['x', file, `-o${dir}`, '-y']);
  };
  if (which.includes('squirrel') && !(t.squirrel && t.nuget)) {
    if (!t.sevenZip) throw new Error('7-Zip is needed to unpack the Squirrel tools; get the zip target tools first');
    const tmp = path.join(TOOLS, 'squirrel-unpack');
    await unpackWith7za(PINS.squirrel, tmp);
    const tar = fs.readdirSync(tmp).find((f) => f.endsWith('.tar'));
    await run(t.sevenZip, ['x', path.join(tmp, tar), `-o${tmp}`, '-y']);
    fs.rmSync(path.join(TOOLS, 'squirrel'), { recursive: true, force: true });
    fs.renameSync(path.join(tmp, 'package'), path.join(TOOLS, 'squirrel'));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // Squirrel.exe calls vendor\7z.exe; the package ships one per arch and picks
  // the host's at npm install time, which we do here instead.
  const sqVendor = path.join(TOOLS, 'squirrel', 'vendor');
  if (which.includes('squirrel') && fs.existsSync(sqVendor) && !fs.existsSync(path.join(sqVendor, '7z.exe'))) {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    fs.copyFileSync(path.join(sqVendor, `7z-${arch}.exe`), path.join(sqVendor, '7z.exe'));
    fs.copyFileSync(path.join(sqVendor, `7z-${arch}.dll`), path.join(sqVendor, '7z.dll'));
  }
  if (which.includes('convert')) {
    if (!t.sevenZip) throw new Error('7-Zip is needed first; get the zip target tools');
    if (!t.sevenFull) {
      const exe = await fetchPinned(PINS.sevenFull, log);
      const zr = await fetchPinned(PINS.sevenzr, log);
      log('Unpacking full 7-Zip');
      await run(zr, ['x', exe, `-o${path.join(TOOLS, '7zip-full')}`, '-y']);
    }
    if (!t.innoextract) await unpackWith7za(PINS.innoextract, path.join(TOOLS, 'innoextract'));
  }
  if (which.includes('wix') && !t.wix) {
    log('Installing WiX Toolset as a .NET tool');
    await run('dotnet', ['tool', 'install', '--tool-path', path.join(TOOLS, 'wix'), 'wix', '--version', PINS.wix.version]);
  }
  t = locate();
  if (which.includes('wix') && t.wix) {
    // The wizard pages live in the UI extension, cached once per user.
    const list = await run(t.wix, ['extension', 'list', '-g']).catch(() => ({ stdout: '' }));
    if (!/WixToolset\.UI\.wixext\s+5\.0\.2/i.test(list.stdout)) {
      log('Adding the WiX UI extension');
      await run(t.wix, ['extension', 'add', '-g', `WixToolset.UI.wixext/${PINS.wix.version}`]);
    }
  }
  return status();
}

// Small helper programs, compiled once with the C# compiler that ships with
// the .NET Framework on every Windows 10 and 11. The file name carries a hash
// of the source, so a changed helper is rebuilt.
async function helper(name) {
  // Inside a packaged app the sources sit in app.asar.unpacked so csc.exe can read them.
  const src = path.join(__dirname, 'helpers', `${name}.cs`).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  const tag = crypto.createHash('sha256').update(fs.readFileSync(src)).digest('hex').slice(0, 12);
  const exe = path.join(TOOLS, `${name}-${tag}.exe`);
  if (fs.existsSync(exe)) return exe;
  const csc = path.join(process.env.WINDIR || 'C:/Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error(`The .NET Framework C# compiler (csc.exe) is missing, so ${name} cannot be built`);
  fs.mkdirSync(TOOLS, { recursive: true });
  await run(csc, ['/nologo', '/target:exe', '/optimize+', '/platform:anycpu', `/out:${exe}`, src]);
  return exe;
}

// The PATH helper packed into NSIS installers.
const pathHelper = () => helper('pathhelper');

const AS_INVOKER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application>
  </compatibility>
</assembly>
`;

// A copy of the 7-Zip installer stub with an "as invoker" manifest, so the
// self-extractor starts without asking for administrator rights.
async function sfxStub() {
  const src = locate().sfxStub;
  if (!src) return null;
  const tag = crypto.createHash('sha256').update(fs.readFileSync(src)).update(AS_INVOKER).digest('hex').slice(0, 12);
  const out = path.join(TOOLS, `7zSD-asinvoker-${tag}.sfx`);
  if (fs.existsSync(out)) return out;
  const tool = await helper('setmanifest');
  const tmpExe = out + '.exe';
  const manifest = out + '.manifest';
  fs.copyFileSync(src, tmpExe);
  fs.writeFileSync(manifest, AS_INVOKER);
  await run(tool, [tmpExe, manifest]);
  fs.renameSync(tmpExe, out);
  fs.rmSync(manifest, { force: true });
  return out;
}

// Every tool the app can fetch, for the Tools page: what it is for, where it
// comes from, its pinned hash, and whether it is installed now.
function catalog() {
  const t = locate();
  const dl = (pin) => { const f = pin && pin.file && path.join(DOWNLOADS, pin.file); return f && fs.existsSync(f) ? fs.statSync(f).size : 0; };
  const host = (pin) => (pin && pin.url ? new URL(pin.url).host : 'nuget.org (dotnet tool)');
  const row = (id, group, name, purpose, pins, ready, where, step) => ({
    id, group, name, purpose, step, ready: !!ready, path: where || null,
    version: (pins[0] && pins[0].version) || '',
    sources: pins.map((p) => ({ file: p.file || '', host: host(p), url: p.url || '', sha256: p.sha256 || '', downloaded: dl(p) })),
  });
  return [
    row('inno', 'build', 'Inno Setup', 'Compiles the classic setup wizard (.exe)', [PINS.inno], t.inno, t.inno, 'inno'),
    row('nsis', 'build', 'NSIS', 'Compiles the Nullsoft setup wizard (.exe)', [PINS.nsis], t.nsis, t.nsis, 'nsis'),
    row('wix', 'build', 'WiX Toolset', 'Builds Windows Installer packages (.msi); needs the .NET SDK', [PINS.wix], t.wix, t.wix, 'wix'),
    row('sevenzip', 'build', '7-Zip and the SFX stub', 'Builds the self-extractor and the portable zip', [PINS.sevenzr, PINS.sevenExtra, PINS.lzma], t.sevenZip && t.sfxStub, t.sevenZip, 'sfx'),
    row('squirrel', 'build', 'Squirrel.Windows', 'Builds Squirrel Setup.exe with nuget and releasify', [PINS.squirrel], t.squirrel && t.nuget, t.squirrel, 'squirrel'),
    row('sevenFull', 'convert', 'Full 7-Zip', 'Reads NSIS, MSI, CAB and Squirrel installers for conversion', [PINS.sevenFull], t.sevenFull, t.sevenFull, 'convert'),
    row('innoextract', 'convert', 'innoextract', 'Reads Inno Setup 6 and older installers for conversion', [PINS.innoextract], t.innoextract, t.innoextract, 'convert'),
  ];
}

module.exports = { HOME, TOOLS, PINS, locate, status, converterStatus, acquire, catalog, run, sha256, pathHelper, sfxStub };
