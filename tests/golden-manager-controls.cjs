'use strict';
// Launch with the companion's desktop runtime. All manager operations terminate in these inert fixtures.
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-controls-'));
app.setPath('appData', profile);
app.setPath('userData', profile);
const output = process.argv.find((arg) => arg.startsWith('--result='))?.slice(9);
const calls = [],
  wording = [],
  urls = [];
let protocol = { repo: 'example/synthetic-builder', builderProtocol: 1, guestSetup: 'legacy' },
  endpoint = 'http://192.0.2.10:8080/';
const data = {
  'mvl:settings-get': { repo: 'fixture', stateRoot: '', theme: 'system' },
  'mvl:metas': {},
  'mvl:receipts': { receipts: [] },
  'mvl:recovered': [],
  'mvl:media-info': {},
  'mvl:gh-status': {},
  'docs:data': { docs: [] },
  'build:info': { repo: 'fixture' },
  'housekeeping:update': { enabled: false },
  'personal:school-read': { ok: true, record: { v: 1, on: false } },
  'status-report:list': { opted: false, profiles: [] },
};
for (const [key, value] of Object.entries(data)) ipcMain.handle(key, () => value);
ipcMain.handle('mvl:run', (_event, op, params) => {
  if (op === 'ls') return { ok: true, data: [] };
  if (op === 'golden-status') return { ok: true, data: { setup: protocol } };
  if (op === 'golden-report' && params.what === 'status')
    return { ok: true, data: { running: true, runId: 7, downloaded: true, url: endpoint } };
  if (op === 'golden-setup') {
    calls.push(params);
    return { ok: true, data: { repo: 'example/synthetic-builder', builderProtocol: 2, guestSetup: 'per-run' } };
  }
  return { ok: false, error: 'Unavailable in fixture' };
});
ipcMain.handle('mvl:report-wording', (_event, clear, mode) => {
  wording.push([clear, mode]);
  return { ok: true };
});
ipcMain.handle('mvl:open-report', (_event, url) => {
  urls.push(url);
  return true;
});
ipcMain.handle('mvl:copy', (_event, url) => {
  urls.push(url);
  return true;
});
function finish(result) {
  if (output) fs.writeFileSync(output, JSON.stringify(result));
  else console.log(JSON.stringify(result));
  app.exit(result.ok ? 0 : 1);
}
const timer = setTimeout(() => finish({ ok: false, error: 'Timed out' }), 30000);
timer.unref();
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      show: false,
      width: 1100,
      height: 750,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        preload: path.join(root, 'companion/src/manager/preload.js'),
      },
    });
    const js = (s) => win.webContents.executeJavaScript(s);
    async function waitFor(expression) {
      for (let i = 0; i < 100; i++) {
        if (await js(expression)) return;
        await new Promise((r) => setTimeout(r, 40));
      }
      throw new Error('Missing expected control state: ' + expression);
    }
    try {
      await win.loadFile(path.join(root, 'companion/renderer/manager/index.html'));
      await waitFor('window.__mvlReady===true');
      await js(
        "document.querySelector('.onb [data-later]')?.click(); document.querySelector('#tab-media').click()",
      );
      await waitFor("!!document.querySelector('#goldenRefresh')");
      await js("document.querySelector('#goldenRefresh').click()");
      await waitFor(
        "document.querySelector('#goldenStatus').textContent.includes('Refresh the registered repository')",
      );
      assert.equal(await js("document.querySelector('#goldenBuildCm').disabled"), true);
      assert.equal(
        await js(
          "document.querySelector('#goldenSetup').closest('section').querySelectorAll('input[type=password]').length",
        ),
        0,
      );
      assert.equal(await js("document.querySelector('[data-rep=test] [data-link]').hidden"), true);
      protocol = { repo: protocol.repo, builderProtocol: 2, guestSetup: 'legacy' };
      await js("document.querySelector('#goldenRefresh').click()");
      await waitFor("document.querySelector('#goldenBuildEx').disabled");
      protocol = { repo: protocol.repo, builderProtocol: 2, guestSetup: 'per-run' };
      await js("document.querySelector('#goldenRefresh').click()");
      await waitFor(
        "!document.querySelector('#goldenBuildCm').disabled && !document.querySelector('#goldenBuildEx').disabled",
      );
      await js("document.querySelector('#goldenSetup').click(); document.querySelector('[data-yes]').click()");
      await waitFor("!document.querySelector('.scrim')");
      assert.deepEqual(calls, [{ repo: 'synthetic-builder' }]);
      await js(
        "window.MVLI18n.setMode('yue');document.querySelector('#goldenWords').click();document.querySelector('#goldenWordsClear').click()",
      );
      await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(wording, [
        [false, 'yue'],
        [true, 'yue'],
      ]);
      assert.ok((await js("document.querySelector('#goldenStatus').innerText")).includes('建置協定'));
      endpoint = 'http://127.0.0.1:8080/';
      await js("document.querySelector('#goldenRefresh').click()");
      await waitFor("!document.querySelector('[data-rep=test] [data-link]').hidden");
      await js(
        "document.querySelector('[data-rep=test] [data-go=open]').click(); document.querySelector('[data-rep=test] [data-go=copy]').click()",
      );
      await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual(urls, [endpoint, endpoint]);
      finish({
        ok: true,
        setupFields: Object.keys(calls[0]),
        wordingOperations: wording.length,
        loopbackActions: urls.length,
      });
    } catch (e) {
      finish({ ok: false, error: e.message });
    }
  })
  .catch((e) => finish({ ok: false, error: e.message }));
