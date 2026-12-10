'use strict';
// Builds every enabled target of a project with its real compiler.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const project = require('./project');
const tools = require('./tools');
const signing = require('./signing');
const generators = {
  inno: require('./generators/inno'),
  nsis: require('./generators/nsis'),
  wix: require('./generators/wix'),
  sfx: require('./generators/sfx'),
  squirrel: require('./generators/squirrel'),
};

const LABELS = { inno: 'Inno Setup', nsis: 'NSIS', wix: 'WiX MSI', sfx: '7-Zip self-extractor', zip: 'Portable zip', squirrel: 'Squirrel.Windows' };

function stream(cmd, args, opts, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true, ...opts });
    let tail = '';
    const feed = (buf) => {
      const text = tail + buf.toString();
      const lines = text.split(/\r?\n/);
      tail = lines.pop();
      for (const l of lines) if (l.trim()) onLine(l);
    };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', reject);
    child.on('close', (code) => {
      if (tail.trim()) onLine(tail);
      code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} exited with code ${code}`));
    });
  });
}

// Lay the payload out exactly as it will install, for the archive targets.
// Hard links keep this instant; a copy is the fallback across drives.
function stage(files, dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of files) {
    const dest = path.join(dir, f.rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try { fs.linkSync(f.abs, dest); } catch { fs.copyFileSync(f.abs, dest); }
  }
}

const hashFile = (file) => new Promise((resolve, reject) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
});

// Writes the generated scripts without building, for "export scripts".
async function generateAll(projectFile, p, outDirOverride, opts) {
  const projectDir = path.dirname(path.resolve(projectFile));
  const files = project.expandPayload(projectDir, p.payload);
  const outDir = path.resolve(projectDir, outDirOverride || p.output);
  const workDir = path.join(outDir, '.work');
  fs.mkdirSync(workDir, { recursive: true });
  const ctx = {
    outDir, workDir,
    licenseFile: p.license ? project.resolveSource(projectDir, p.license) : '',
    iconFile: p.icon ? project.resolveSource(projectDir, p.icon) : '',
    loadingGif: p.squirrel && p.squirrel.loadingGif ? project.resolveSource(projectDir, p.squirrel.loadingGif) : '',
    wizardImage: p.branding.wizardImage ? project.resolveSource(projectDir, p.branding.wizardImage) : '',
    headerImage: p.branding.headerImage ? project.resolveSource(projectDir, p.branding.headerImage) : '',
    signing: !!(opts && opts.signing),
    pathHelper: p.targets.nsis && (p.addToPath || p.env.length) ? await tools.pathHelper() : '',
  };
  const scripts = {};
  for (const t of ['inno', 'nsis', 'wix', 'sfx', 'squirrel']) {
    if (!p.targets[t]) continue;
    const g = generators[t].generate(p, files, ctx);
    const file = path.join(workDir, g.file);
    fs.writeFileSync(file, (t === 'nsis' ? '﻿' : '') + g.text);
    if (g.licenseRtf) fs.writeFileSync(path.join(workDir, 'license.rtf'), g.licenseRtf);
    for (const [f, text] of Object.entries(g.extra || {})) fs.writeFileSync(f, text);
    scripts[t] = { ...g, path: file };
  }
  return { files, outDir, workDir, ctx, scripts, projectDir };
}

async function buildProject(projectFile, opts = {}) {
  const onEvent = opts.onEvent || (() => {});
  const p = project.normalize(opts.project || project.load(projectFile));
  const errors = project.validate(p);
  if (p.targets.sfx && !p.mainExe) errors.push('The 7-Zip self-extractor needs a main program');
  if (p.targets.squirrel && !p.mainExe) errors.push('Squirrel needs a main program');
  if (errors.length) throw new Error(errors.join('\n'));
  // Signing: work out the signtool command once, before anything runs.
  let sign = null;
  if (p.sign.enabled && opts.sign !== false) {
    const exe = signing.findSigntool();
    if (!exe) throw new Error('Signing is on but signtool was not found. Install the Windows SDK signing tools, or turn signing off.');
    const pfx = p.sign.mode === 'pfx' ? project.resolveSource(path.dirname(path.resolve(projectFile)), p.sign.pfx) : '';
    if (pfx && !fs.existsSync(pfx)) throw new Error(`Signing: the certificate file ${p.sign.pfx} was not found`);
    const secret = signing.password(p.sign, opts.signPassword);
    const args = signing.signArgs(p.sign, secret, pfx);
    sign = { exe, args, secret, mask: signing.masker(secret), line: signing.commandLine(exe, args) };
  }
  const mask = sign ? sign.mask : (s) => s;
  const gen = await generateAll(projectFile, p, opts.outDir, { signing: !!sign });
  for (const k of ['wizardImage', 'headerImage']) if (gen.ctx[k] && !fs.existsSync(gen.ctx[k])) throw new Error(`The wizard picture ${p.branding[k]} was not found`);
  const bin = tools.locate();
  const results = [];
  const only = opts.targets || project.TARGETS;
  for (const t of project.TARGETS) {
    if (!p.targets[t] || !only.includes(t)) continue;
    const log = (line) => onEvent({ type: 'log', target: t, line: mask(line) });
    const started = Date.now();
    onEvent({ type: 'start', target: t, label: LABELS[t] });
    try {
      let output;
      if (t === 'inno') {
        if (!bin.inno) throw new Error('Inno Setup is not installed yet. Use Get tools.');
        // Inno replaces $f with the quoted file name and $q with a quote mark
        // (its command line cannot carry escaped quotes); a literal $ is $$.
        const innoSign = sign ? sign.line.replace(/\$/g, '$$$$').replace(/"/g, '$$q') : '';
        const innoArgs = sign ? [`/Sstudio=${innoSign} $f`, gen.scripts.inno.path] : [gen.scripts.inno.path];
        await stream(bin.inno, innoArgs, { cwd: gen.workDir }, log);
        output = path.join(gen.outDir, gen.scripts.inno.output);
      } else if (t === 'nsis') {
        if (!bin.nsis) throw new Error('NSIS is not installed yet. Use Get tools.');
        const nsisArgs = ['/V2', '/INPUTCHARSET', 'UTF8'];
        if (sign) nsisArgs.push(`/DSIGNCMD=${sign.line}`);
        await stream(bin.nsis, [...nsisArgs, gen.scripts.nsis.path], { cwd: gen.workDir }, log);
        output = path.join(gen.outDir, gen.scripts.nsis.output);
      } else if (t === 'wix') {
        if (!bin.wix) throw new Error('WiX is not installed yet. Use Get tools.');
        output = path.join(gen.outDir, gen.scripts.wix.output);
        const args = ['build', '-arch', 'x64', '-o', output, gen.scripts.wix.path];
        if (gen.scripts.wix.needsUi) args.push('-ext', `WixToolset.UI.wixext/${tools.PINS.wix.version}`);
        args.push('-culture', gen.scripts.wix.culture);
        await stream(bin.wix, args, { cwd: gen.workDir }, log);
        for (const extra of ['.wixpdb']) fs.rmSync(output.replace(/\.msi$/i, extra), { force: true });
      } else if (t === 'squirrel') {
        if (!bin.squirrel || !bin.nuget) throw new Error('The Squirrel tools are not installed yet. Use Get tools.');
        const sq = gen.scripts.squirrel;
        const pkgDir = path.join(gen.workDir, 'squirrel-stage');
        log(`Staging ${gen.files.length} files for the package`);
        stage(gen.files, pkgDir);
        // Squirrel expects its updater inside the package, as Electron apps ship it.
        fs.copyFileSync(bin.squirrel, path.join(pkgDir, 'Squirrel.exe'));
        if (sq.updateConfig) { fs.writeFileSync(path.join(pkgDir, 'app-update.json'), sq.updateConfig); log('Added app-update.json with the update feed and channel'); }
        const nugetOut = path.join(gen.workDir, 'nuget');
        fs.rmSync(nugetOut, { recursive: true, force: true });
        fs.mkdirSync(nugetOut, { recursive: true });
        await stream(bin.nuget, ['pack', sq.path, '-BasePath', pkgDir, '-OutputDirectory', nugetOut, '-NoDefaultExcludes', '-NonInteractive'], { cwd: gen.workDir }, log);
        // The release folder keeps earlier full packages so Squirrel can make deltas.
        const releaseDir = path.join(gen.outDir, sq.releaseFolder);
        fs.mkdirSync(releaseDir, { recursive: true });
        const args = ['--releasify', path.join(nugetOut, sq.nupkg), '--releaseDir', releaseDir, '--no-msi'];
        if (gen.ctx.iconFile && /\.ico$/i.test(gen.ctx.iconFile)) args.push('--setupIcon', gen.ctx.iconFile);
        if (gen.ctx.loadingGif) args.push('--loadingGif', gen.ctx.loadingGif);
        if (p.squirrel.noDelta) args.push('--no-delta');
        // Squirrel signs Setup.exe and the app's programs itself with these.
        if (sign) args.push('--signWithParams', signing.commandLine('', sign.args.slice(1)).trim());
        await stream(bin.squirrel, args, { cwd: gen.workDir }, log);
        fs.rmSync(pkgDir, { recursive: true, force: true });
        output = path.join(releaseDir, sq.output);
        fs.copyFileSync(path.join(releaseDir, 'Setup.exe'), output);
        if (p.squirrel.feedUrl) fs.writeFileSync(path.join(releaseDir, 'UPLOAD.txt'), [
          'Upload every file in this folder to:', p.squirrel.feedUrl, '',
          `Channel: ${p.squirrel.channel || 'default'}`,
          "The app's updater reads app-update.json from its install folder.", '',
        ].join('\r\n'));
      } else if (t === 'sfx' || t === 'zip') {
        if (!bin.sevenZip) throw new Error('7-Zip is not installed yet. Use Get tools.');
        const stageDir = path.join(gen.workDir, 'stage');
        if (!fs.existsSync(path.join(gen.workDir, '.staged'))) {
          log(`Staging ${gen.files.length} files`);
          stage(gen.files, stageDir);
          fs.writeFileSync(path.join(gen.workDir, '.staged'), '');
        }
        if (t === 'zip') {
          output = path.join(gen.outDir, `${project.outputBase(p)}-portable.zip`);
          fs.rmSync(output, { force: true });
          await stream(bin.sevenZip, ['a', '-tzip', '-mx=9', '-bb1', '-sccUTF-8', output, '.\\*'], { cwd: stageDir }, log);
        } else {
          const stub = await tools.sfxStub();
          if (!stub) throw new Error('The 7-Zip installer stub is missing. Use Get tools.');
          const archive = path.join(gen.workDir, 'payload.7z');
          fs.rmSync(archive, { force: true });
          await stream(bin.sevenZip, ['a', '-t7z', '-mx=9', '-bb1', '-sccUTF-8', archive, '.\\*'], { cwd: stageDir }, log);
          output = path.join(gen.outDir, gen.scripts.sfx.output);
          log('Joining stub, config and archive');
          fs.writeFileSync(output, Buffer.concat([fs.readFileSync(stub), Buffer.from(gen.scripts.sfx.text, 'utf8'), fs.readFileSync(archive)]));
        }
      }
      if (!fs.existsSync(output)) throw new Error(`The compiler finished but ${path.basename(output)} is missing`);
      let signed;
      if (sign && t !== 'zip') {
        // Inno, NSIS and Squirrel signed during the build; the rest are signed here.
        if (t === 'wix' || t === 'sfx') await stream(sign.exe, [...sign.args, output], { cwd: gen.workDir }, log);
        signed = signing.hasSignature(output);
        if (!signed) throw new Error(`${path.basename(output)} was built but carries no signature`);
        log(`Signed: ${path.basename(output)}`);
      }
      const size = fs.statSync(output).size;
      const sha256 = await hashFile(output);
      const r = { target: t, label: LABELS[t], ok: true, output, size, sha256, signed, ms: Date.now() - started };
      results.push(r);
      onEvent({ type: 'done', ...r });
    } catch (err) {
      const r = { target: t, label: LABELS[t], ok: false, error: mask(err.message), ms: Date.now() - started };
      results.push(r);
      onEvent({ type: 'fail', ...r });
    }
  }
  fs.rmSync(path.join(gen.workDir, '.staged'), { force: true });
  fs.rmSync(path.join(gen.workDir, 'stage'), { recursive: true, force: true });
  return { results, outDir: gen.outDir, files: gen.files.length };
}

module.exports = { buildProject, generateAll, LABELS, stage };
