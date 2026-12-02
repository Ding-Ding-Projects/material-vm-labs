'use strict';
const path = require('node:path');
const { spawn } = require('node:child_process');
const fs = require('node:fs');

// Use the manager installation's local implementation, never a CLI selected with --repo.
// The native picker path travels on stdin. No file contents, names or command output reach the renderer.
function resourceDir(app) {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'report-wording')
    : path.resolve(__dirname, '../../../src/MaterialVmLabs');
}
function compatibleReportBackend(app, repo) {
  if (!repo) return false;
  try {
    const installed = resourceDir(app),
      selected = path.join(repo, 'src', 'MaterialVmLabs');
    const read = (dir, file) =>
      fs
        .readFileSync(path.join(dir, file), 'utf8')
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n');
    return ['Golden/golden-local-words.mjs', 'Private/GoldenReport.ps1'].every(
      (file) => read(installed, file) === read(selected, file),
    );
  } catch {
    return false;
  }
}
async function setWording({ clear, mode, app, dialog, win }) {
  if (typeof clear !== 'boolean') return { ok: false };
  const dir = resourceDir(app);
  if (!fs.existsSync(path.join(dir, 'Golden', 'golden-local-words.mjs'))) return { ok: false, unavailable: true };
  let chosen = '';
  if (!clear) {
    const title =
      mode === 'yue'
        ? '選擇本機桌面報告用詞'
        : mode === 'bi'
          ? 'Choose local desktop report wording · 選擇本機桌面報告用詞'
          : 'Choose local desktop report wording';
    const selection = await dialog.showOpenDialog(win, {
      title,
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (selection.canceled || !selection.filePaths.length) return { ok: false, cancelled: true };
    chosen = selection.filePaths[0];
    if (!/^[a-z]:\\/i.test(chosen) || !chosen.toLowerCase().endsWith('.json')) return { ok: false };
    const info = fs.lstatSync(chosen);
    if (
      !info.isFile() ||
      info.size > 2 * 1024 * 1024 ||
      fs.realpathSync.native(chosen).toLowerCase() !== path.resolve(chosen).toLowerCase()
    )
      return { ok: false };
  }
  const command = [
    "$ErrorActionPreference='Stop'",
    ". '.\\Private\\Common.ps1'",
    ". '.\\Private\\Golden.ps1'",
    ". '.\\Private\\GoldenReport.ps1'",
    "if (!(Get-Command Set-MvlGoldenWords).Parameters.ContainsKey('From')) {exit 3}",
    clear
      ? '$result=Set-MvlGoldenWords -Clear'
      : '$file=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())); $result=Set-MvlGoldenWords -From $file',
    'if ($result.localOnly -ne $true) {exit 4}',
    'exit 0',
  ].join('; ');
  const env = { ...process.env, MVL_NODE: process.execPath };
  delete env.PSModulePath;
  delete env.NODE_OPTIONS;
  delete env.NODE_PATH;
  return new Promise((resolve) => {
    const child = spawn(
      path.join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      ),
      ['-NoProfile', '-NonInteractive', '-Command', command],
      { cwd: dir, env, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] },
    );
    const timer = setTimeout(() => {
      child.kill();
      resolve({ ok: false });
    }, 20000);
    child.once('error', () => {
      clearTimeout(timer);
      resolve({ ok: false });
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 });
    });
    child.stdin.on('error', () => {});
    child.stdin.end(Buffer.from(chosen, 'utf8').toString('base64'));
  });
}
module.exports = { setWording, compatibleReportBackend };
