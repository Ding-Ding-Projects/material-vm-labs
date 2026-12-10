// Workflow conversion from the manager's Runners page: the CLI arguments, and the screen with a
// stand-in bridge (preview, the two-key confirmation before a push, streamed output and results).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { buildArgs } = require(path.join(root, 'companion/src/shared/mvl-cli.js'));
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('runner-convert builds a fixed argument list and refuses --run without a push', () => {
  assert.deepEqual(buildArgs('runner-convert', { name: 'lab1', repo: 'me/app' }), ['runner', 'convert', 'lab1', '--repo', 'me/app', '--triggers', 'manual', '--push', 'none']);
  assert.deepEqual(buildArgs('runner-convert', { name: 'lab1', repo: 'me/app', triggers: 'keep', push: 'main', installDeps: true, run: true }), ['runner', 'convert', 'lab1', '--repo', 'me/app', '--triggers', 'keep', '--push', 'main', '--install-deps', '--run']);
  assert.throws(() => buildArgs('runner-convert', { name: 'lab1', repo: 'me/app', run: true }), /needs the copies pushed first/);
  assert.throws(() => buildArgs('runner-convert', { name: 'lab1', repo: 'me/app', push: 'force' }), /push/);
  assert.throws(() => buildArgs('runner-convert', { name: 'lab1; rm', repo: 'me/app' }), /name/);
});

const MOCK = `(function(){const ok=(d)=>new Promise((r)=>setTimeout(()=>r(d),20));const lines=[];window.__conv=[];
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),run:(op)=>ok(op==='ls'?{ok:true,data:[{Name:'lab1',OS:'windows',Power:'running',Runners:1}]}:{ok:true,data:{}}),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok({receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),
onLine:(cb)=>{lines.push(cb)},ghStatus:()=>ok({ok:true,user:'you'}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[{nameWithOwner:'me/app'}]}),runnerHost:()=>ok({ok:true}),runnerWorkflows:()=>ok({ok:true,workflows:[]}),runnerRunWorkflow:()=>ok({}),onRunnerStep:()=>{},
runnerConvert:(p)=>{window.__conv.push(p);lines.forEach((f)=>f({id:'convert-lab1',stream:'out',text:'build.yml: created -> .github/workflows/build.lab-runner.yml'}));return ok({ok:true,result:{copies:['.github/workflows/build.lab-runner.yml'],pushed:p.push==='main'?{ref:'refs/heads/main',commit:'abc1234def'}:null,files:[{file:'.github/workflows/build.yml',state:'created',copy:'.github/workflows/build.lab-runner.yml',jobs:[{job:'win',converted:true,from:'windows-latest',to:'[self-hosted, windows, material-vm-labs]'},{job:'linux',converted:false,reason:'not a Windows job'}]}],guestRequirements:['Visual Studio Build Tools'],guestTools:[],runs:[]}})}};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};window.mvlDimsum={pick:()=>ok(null)};
try{localStorage.setItem('mvl.onboarding.manager','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}})();`;

test('the Runners page previews and pushes workflow copies', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(MOCK);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.locator('#ghConvert').waitFor({ state: 'attached', timeout: 30000 });
    await p.evaluate(() => { const b = [...document.querySelectorAll('[role="tab"],button,a')].find((x) => x.textContent.trim() === 'Runners'); b && b.click(); });
    const c = p.locator('#ghConvert');
    await c.locator('#cvRepo').fill('me/app');
    await c.locator('#cvGo').click();
    await c.getByText('written in the private checkout only').waitFor();
    assert.match(await c.locator('#cvLog').textContent(), /build\.yml: created/);
    assert.match(await c.textContent(), /win: windows-latest → \[self-hosted, windows, material-vm-labs\]/);
    assert.match(await c.textContent(), /linux kept: not a Windows job/);
    assert.deepEqual(await p.evaluate(() => window.__conv[0]), { name: 'lab1', repo: 'me/app', triggers: 'manual', push: 'none', installDeps: false, run: false });
    // Pushing asks for the two keys first; nothing is sent without them.
    await c.locator('[data-cv="push"][data-v="main"]').click();
    await c.locator('#cvGo').click();
    await p.locator('.superconfirm').waitFor();
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => window.__conv.length), 1, 'no push without the two keys');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
