// The guided Ollama installer: the rules in ollama-core.js, the main-process wiring in
// ollama-ipc.js, and the guided card in a browser with a mocked bridge that plays an install,
// a failed check and a cancel. Run: node --test tests/ollama-installer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const core = require('../companion/src/shared/ollama-core.js');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

const release = (over = {}) => ({ tag_name: 'v0.9.0', draft: false, prerelease: false, assets: [{ name: 'OllamaSetup.exe', size: 7e8, digest: 'sha256:' + 'ab'.repeat(32), browser_download_url: 'https://github.com/ollama/ollama/releases/download/v0.9.0/OllamaSetup.exe', ...over }] });

test('only Ollama’s own release asset with a published SHA-256 is accepted', () => {
  const ok = core.pickInstaller(release());
  assert.deepEqual(ok, { ok: true, version: 'v0.9.0', url: 'https://github.com/ollama/ollama/releases/download/v0.9.0/OllamaSetup.exe', size: 7e8, sha256: 'ab'.repeat(32) });
  assert.match(core.pickInstaller(release({ digest: '' })).error, /no SHA-256 digest/);
  assert.match(core.pickInstaller(release({ digest: 'md5:abc' })).error, /no SHA-256 digest/);
  assert.match(core.pickInstaller(release({ browser_download_url: 'https://evil.example/OllamaSetup.exe' })).error, /not on Ollama/);
  assert.match(core.pickInstaller(release({ browser_download_url: 'http://github.com/ollama/ollama/releases/download/x/OllamaSetup.exe' })).error, /not on Ollama/);
  assert.match(core.pickInstaller(release({ browser_download_url: 'https://github.com/someone/ollama/releases/download/x/OllamaSetup.exe' })).error, /not on Ollama/);
  assert.match(core.pickInstaller(release({ size: 5e9 })).error, /not plausible/);
  assert.match(core.pickInstaller({ ...release(), prerelease: true }).error, /pre-release/);
  assert.match(core.pickInstaller({ tag_name: 'v1', assets: [] }).error, /has no OllamaSetup\.exe/);
});

test('downloads may only hop between GitHub hosts over HTTPS, and only an Ollama signature counts', () => {
  assert.equal(core.allowedDownloadHop('https://github.com/ollama/ollama/releases/download/v1/OllamaSetup.exe'), true);
  assert.equal(core.allowedDownloadHop('https://release-assets.githubusercontent.com/x'), true);
  assert.equal(core.allowedDownloadHop('https://objects.githubusercontent.com/x'), true);
  assert.equal(core.allowedDownloadHop('http://objects.githubusercontent.com/x'), false);
  assert.equal(core.allowedDownloadHop('https://example.com/OllamaSetup.exe'), false);
  assert.equal(core.signatureOk('Valid', 'CN=Ollama Inc., O=Ollama Inc., L=Palo Alto, C=US'), true);
  assert.equal(core.signatureOk('Valid', 'CN=Someone Else'), false);
  assert.equal(core.signatureOk('NotSigned', 'CN=Ollama Inc.'), false);
  assert.deepEqual(core.INSTALLER.args, ['/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/SP-']);
});

test('the main process checks the hash and the signature before running anything, and cleans up', () => {
  const ipc = read('companion/src/shared/ollama-ipc.js');
  const at = (s) => { const i = ipc.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at("got.sha256 !== pick.sha256") < at('await runInstaller(file'), 'the hash is compared before the installer runs');
  assert.ok(at('core.signatureOk(sig.status, sig.subject)') < at('await runInstaller(file'), 'the signature is checked before the installer runs');
  assert.match(ipc, /if \(!core\.allowedDownloadHop\(href\)\)/);
  assert.match(ipc, /fs\.promises\.unlink\(file\)/);
  assert.match(ipc, /process\.platform !== 'win32'/);
  for (const f of ['manager', 'build', 'docs']) assert.match(read(`companion/src/${f}/preload.js`), /install: \(\) => ipcRenderer\.invoke\('ollama:install'\)/, f);
  assert.doesNotMatch(read('companion/renderer/shared/tools/system-suites-ollama.js'), /One-click managed installer \(not built yet\)/);
});

const BASE = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok({dir:'',receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},ghStatus:()=>ok({ok:false}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),run:(op)=>ok(op==='ls'?{ok:true,data:[]}:{ok:true,data:{}})};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
window.mvlDimsum={pick:()=>ok(null)};
try{localStorage.setItem('mvl.onboarding.manager','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}
const subs=[];let installed=false;window.__ol={mode:'ok'};
const emit=(d)=>subs.forEach((f)=>f(d));
window.mvlOllama={onEvent:(cb)=>{subs.push(cb);return()=>{}},
status:()=>ok(installed?{ok:true,running:true,installed:true,version:'0.9.0'}:{ok:true,running:false,installed:false,platform:'win32',reason:'Nothing is listening on 127.0.0.1:11434.'}),
system:()=>ok({ok:true,totalRam:32*1024**3,freeDisk:200*1024**3,settings:{contextOverheadBytes:1024**3}}),list:()=>ok({ok:true,models:[]}),ps:()=>ok({ok:true,models:[]}),
cancel:(id)=>{window.__ol.cancelled=id;setTimeout(()=>emit({id,kind:'install',type:'cancelled',error:'Cancelled.'}),20);return ok({ok:true})},
openDownload:()=>ok({ok:true,url:'https://ollama.com/download'}),
install:()=>{const id='install-1';const m=window.__ol.mode;const P=(phase,state,x)=>emit(Object.assign({id,kind:'install',type:'phase',phase,state},x||{}));
 setTimeout(()=>{P('check','running');P('check','done',{detail:'200 GB free.'});P('find','running');P('find','done',{detail:'Ollama v0.9.0, 668 MB.'});P('download','running',{total:7e8});emit({id,kind:'install',type:'progress',phase:'download',completed:3.5e8,total:7e8});
  if(m==='slow')return;
  setTimeout(()=>{P('download','done',{detail:'668 MB downloaded.'});P('verify','running');
   if(m==='bad'){emit({id,kind:'install',type:'error',error:'The SHA-256 of the download does not match the digest GitHub publishes, so it was deleted and nothing was installed.'});return}
   P('verify','done',{detail:'SHA-256 matches GitHub; signed by Ollama Inc..'});P('install','running');P('install','done',{detail:'Installed for you, exit 0.'});P('start','running');installed=true;P('start','done',{detail:'Ollama 0.9.0 answers on 127.0.0.1:11434.'});emit({id,kind:'install',type:'done',version:'0.9.0'})},150)},30);
 return ok({ok:true,id})}};
})();`;

test('the guided card installs step by step, shows a failed check, and cancels', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(BASE);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.waitForFunction(() => !!window.MVLTools, null, { timeout: 30000 });
    errors.length = 0;
    await p.evaluate(() => window.MVLTools.open('ollama-suite'));
    const host = p.locator('dialog.tools-host');
    await host.locator('.sys-isteps').waitFor();
    assert.deepEqual(await host.locator('.sys-istep strong').allTextContents(), ['Check this PC', 'Find the latest release on GitHub', 'Download OllamaSetup.exe', 'Check its SHA-256 and signature', 'Install for you, no administrator', 'Start Ollama and check its API']);

    // A failed check stops before anything is installed and offers Try again.
    await p.evaluate(() => { window.__ol.mode = 'bad'; });
    await host.locator('[data-act="install"]').click();
    await host.getByText('does not match the digest GitHub publishes').first().waitFor();
    assert.equal(await host.locator('.sys-istep[data-phase="verify"]').getAttribute('class'), 'sys-istep is-failed');
    assert.equal(await host.locator('[data-act="install"]').textContent(), 'Try again');

    // Cancel during the download.
    await p.evaluate(() => { window.__ol.mode = 'slow'; });
    await host.locator('[data-act="install"]').click();
    await host.locator('.sys-ibar[aria-valuenow="50"]').waitFor();
    await host.locator('[data-act="install-cancel"]').click();
    await host.getByText('Install cancelled. Nothing was left behind.').waitFor();
    assert.equal(await p.evaluate(() => window.__ol.cancelled), 'install-1');

    // A full install ends with Ollama running and the panel switching to it.
    await p.evaluate(() => { window.__ol.mode = 'ok'; });
    await host.locator('[data-act="install"]').click();
    await host.getByText('Ollama 0.9.0 on 127.0.0.1:11434').waitFor({ timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
