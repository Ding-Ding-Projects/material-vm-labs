'use strict';
// Installer Studio inside Material VM Labs. The studio is the reference Installer Studio,
// vendored at a pinned commit under src/vendor/installer-studio (scripts/sync-installer-studio.mjs);
// this module only registers its handlers under a prefix and opens its window.
// Channels:
//   installer-studio:*            the studio's own handlers, callable only from the studio window
//   installer-studio-host:status  pinned commit, whether this host can build, and toolchain readiness
//   installer-studio-host:open    opens or focuses the studio window
const path = require('path');
const fs = require('fs');

const PREFIX = 'installer-studio:';
const VENDOR = path.join(__dirname, '..', 'vendor', 'installer-studio');

function readPin() {
  try { return JSON.parse(fs.readFileSync(path.join(VENDOR, 'PIN.json'), 'utf8')); } catch { return null; }
}

function register(ipcMain, app, opts = {}) {
  const electron = opts.electron || require('electron');
  const { BrowserWindow, dialog, shell } = electron;
  const platform = opts.platform || process.platform;
  const host = opts.host || require(path.join(VENDOR, 'src', 'host.js'));
  let studio = null;
  const getWindow = () => studio;
  const reg = host.register({ ipcMain, app, dialog, shell, getWindow, prefix: PREFIX });

  ipcMain.handle('installer-studio-host:status', () => {
    const pin = readPin();
    const out = { commit: pin ? pin.commit : null, source: pin ? pin.source : null, platform, canBuild: platform === 'win32', toolchains: [] };
    if (!out.canBuild) out.reason = 'Installer Studio builds Windows installers with Windows toolchains, so building needs a Windows host. Projects still open and save here.';
    try { out.toolchains = (opts.tools || require(path.join(VENDOR, 'src', 'core', 'tools.js'))).catalog().map(({ id, group, name, purpose, ready, version }) => ({ id, group, name, purpose, ready, version })); } catch (e) { out.toolchainsError = e.message; }
    return out;
  });

  ipcMain.handle('installer-studio-host:open', () => {
    if (studio && !studio.isDestroyed()) { if (studio.isMinimized()) studio.restore(); studio.focus(); return { opened: false, focused: true }; }
    studio = new BrowserWindow(host.windowOptions(PREFIX));
    studio.removeMenu?.();
    host.lockDown(studio, shell);
    studio.once('ready-to-show', () => studio.show());
    studio.on('closed', () => { studio = null; });
    studio.loadFile(host.PAGE);
    return { opened: true, focused: false };
  });

  return { channels: [...reg.channels, 'installer-studio-host:status', 'installer-studio-host:open'], getWindow };
}

module.exports = { register, PREFIX, VENDOR, readPin };
