const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const origin = 'mvl-report://view';
const partition = 'mvl-local-report';
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src mvl-report:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const safePicture = /^last-screen\.png$/;
const safeLog = /^(?:machine\.log|runner\.log|qemu\.log|runner-details\.txt|serial\.log)$/;

// Use a private, in-memory browser session. A downloaded HTML document is never executed.
protocol.registerSchemesAsPrivileged([{ scheme: 'mvl-report', privileges: { standard: true, secure: true } }]);
app.commandLine.appendSwitch('disable-logging');
app.commandLine.appendSwitch('disable-breakpad');
app.commandLine.appendSwitch('disable-background-networking');
app.whenReady().then(async () => {
  const { maxWordBytes, parseGoldenWords, readLocalInput } = await import('../golden-local-words.mjs');
  const { renderReport } = await import('../golden-report.mjs');
  const input = JSON.parse(await readLocalInput(process.stdin, maxWordBytes * 2 + 65536));
  const vocabulary = input.words ? parseGoldenWords(input.words) : [];
  const report = await fs.realpath(path.join(input.folder, 'site'));
  const readOwned = async (...parts) => {
    const file = path.join(report, ...parts);
    if (await fs.realpath(file) !== file) throw new Error('The report file is redirected.');
    return fs.readFile(file);
  };
  const meta = JSON.parse(await readOwned('report.json'));
  const logs = {};
  for (const name of await fs.readdir(path.join(report, 'logs'))) {
    if (safeLog.test(name)) logs[name] = (await readOwned('logs', name)).toString('utf8');
  }
  const pictures = (await fs.readdir(report)).filter((name) => safePicture.test(name));
  const screen = pictures.length ? await readOwned(pictures[0]) : null;
  const html = renderReport(meta, logs, vocabulary, pictures);

  const viewer = session.fromPartition(partition);
  viewer.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  viewer.setPermissionCheckHandler(() => false);
  viewer.webRequest.onBeforeRequest((request, callback) => callback({ cancel: !request.url.startsWith(origin + '/') }));
  viewer.protocol.handle('mvl-report', (request) => {
    const url = new URL(request.url);
    if (url.hostname !== 'view') return new Response(null, { status: 404 });
    if (url.pathname === '/') return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': csp } });
    if (url.pathname === '/last-screen.png' && screen) return new Response(screen, { headers: { 'Content-Type': 'image/png' } });
    const match = /^\/logs\/([^/]+)$/.exec(url.pathname);
    if (match && Object.hasOwn(logs, match[1])) return new Response(logs[match[1]], { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    return new Response(null, { status: 404 });
  });

  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 1320, height: 900, minWidth: 360, minHeight: 480,
    title: 'Golden build report', backgroundColor: '#101418',
    webPreferences: { partition, contextIsolation: true, sandbox: true, nodeIntegration: false, devTools: false } });
  const publicRun = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+\/?$/i;
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(origin + '/')) return;
    event.preventDefault();
    if (publicRun.test(url)) shell.openExternal(url);
  });
  await win.loadURL(origin + '/');
}).catch(() => app.exit(1));
app.on('window-all-closed', () => app.quit());
