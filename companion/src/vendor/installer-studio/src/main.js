'use strict';
// Electron main process for the stand-alone app: owns the window; every handler lives in host.js.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const host = require('./host');

let win;
host.register({ ipcMain, app, dialog, shell, getWindow: () => win });

function createWindow() {
  win = new BrowserWindow(host.windowOptions());
  win.removeMenu();
  // Capture mode for evidence: render each view without showing the window, save PNGs, quit.
  const capture = process.env.INSTALLER_STUDIO_CAPTURE;
  if (capture) {
    win.webContents.once('did-finish-load', async () => {
      fs.mkdirSync(capture, { recursive: true });
      const views = (process.env.INSTALLER_STUDIO_VIEWS || 'start,workspace,flow,build,convert,tools,disk,projects').split(',');
      await new Promise((r) => setTimeout(r, 2500));
      await win.webContents.executeJavaScript("document.getElementById('app').classList.remove('mv')");
      for (const v of views) {
        // "view!action" switches to the view, clicks the action and waits for it to finish.
        // "view!action#id" also scrolls the element with that id into view.
        const [step, anchor] = v.split('#');
        const [view, act] = step.split('!');
        await win.webContents.executeJavaScript(`document.querySelector('[data-view="${view.replace(/[^a-z]/g, '')}"]').click()`);
        if (act) {
          // "action:N" picks the Nth control with that action, for example "tab:7".
          const [name, idx] = act.split(':');
          const sel = `[data-act="${name.replace(/[^A-Za-z]/g, '')}"]${idx ? `[data-i="${idx.replace(/[^0-9]/g, '')}"]` : ''}`;
          await win.webContents.executeJavaScript(`document.querySelector('${sel}').click()`);
          const until = Date.now() + 10 * 60 * 1000;
          await new Promise((r) => setTimeout(r, 1000));
          while (Date.now() < until && await win.webContents.executeJavaScript("!!document.querySelector('.running')")) await new Promise((r) => setTimeout(r, 1000));
        }
        if (anchor) await win.webContents.executeJavaScript(`document.getElementById('${anchor.replace(/[^a-z0-9-]/gi, '')}')?.scrollIntoView({ block: 'start' })`);
        await new Promise((r) => setTimeout(r, 700));
        win.webContents.invalidate();
        await new Promise((r) => setTimeout(r, 500));
        const img = await win.webContents.capturePage();
        fs.writeFileSync(path.join(capture, `${v.replace(/[^a-z0-9]/gi, '-')}.png`), img.toPNG());
      }
      app.quit();
    });
  } else win.once('ready-to-show', () => win.show());
  win.loadFile(host.PAGE);
  // Links open in the default browser, never inside the app window.
  host.lockDown(win, shell);
}

// Squirrel.Windows runs the app with --squirrel-* during install and update; just exit.
if (process.argv.some((a) => a.startsWith('--squirrel-'))) app.quit();
else app.whenReady().then(() => { Menu.setApplicationMenu(null); createWindow(); });
app.on('window-all-closed', () => app.quit());
