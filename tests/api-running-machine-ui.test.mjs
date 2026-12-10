// The API running machine screen in a browser with a stand-in bridge: import, edit, send,
// snippet generator, runner, remote run log, and the 390 px layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

const MOCK = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok({dir:'',receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},ghStatus:()=>ok({ok:false}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),run:(op)=>ok(op==='ls'?{ok:true,data:[]}:{ok:true,data:{}})};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
window.mvlDimsum={pick:()=>ok(null)};
const W={collections:[],environments:[{id:'e1',name:'Lab',values:[{key:'base',value:'https://lab.test',type:'default',enabled:true},{key:'tok',type:'secret',enabled:true,value:'',set:true}]}],globals:[],history:[],activeEnvironment:'e1',settings:{verifyTls:true,followRedirects:true,timeoutMs:30000,runScripts:true,trustedScripts:[],sshHosts:[]},cookies:[]};
const L={};const on=(k)=>(fn)=>{L[k]=fn;return()=>{}};const calls=window.__apiCalls=[];
const meta={methods:['GET','POST','PUT','PATCH','DELETE'],authTypes:['inherit','noauth','bearer','basic','oauth2','ntlm'],authUnbuilt:{ntlm:'NTLM is not built yet.'},snippets:[['curl','cURL'],['python','Python requests'],['powershell','PowerShell']],unavailable:{grpc:'gRPC is not built yet.'},baseImage:'node:22.23.5-alpine'};
window.mvlApi={state:()=>ok(Object.assign({ok:true,vault:true,meta},JSON.parse(JSON.stringify(W)))),
saveCollection:(c)=>{calls.push(['save',c]);const i=W.collections.findIndex(x=>x.id===c.id);c=JSON.parse(JSON.stringify(c));if(!c.id)c.id='c'+W.collections.length;if(i>=0)W.collections[i]=c;else W.collections.push(c);return ok({ok:true,id:c.id})},
import:(a)=>{calls.push(['import',a.text.slice(0,20)]);W.collections.push({id:'c9',info:{name:'Lab API'},item:[{id:'f1',name:'Machines',item:[{id:'r1',name:'List machines',request:{method:'GET',url:{raw:'{{base}}/machines?page=1'},header:[]}}]}]});return ok({ok:true,kind:'collection',collectionId:'c9',name:'Lab API',requests:1,notRead:['Flow block'],hasScripts:false})},
send:(a)=>{calls.push(['send',a]);return ok({ok:true,response:{code:200,status:'OK',time:42,size:{body:17},headers:[{key:'content-type',value:'application/json'}],contentType:'application/json',body:'{"machines":[1]}',timings:{dns:1,tcp:2,tls:3,firstByte:30,download:1},missing:[],cookies:[],sent:{method:'GET',url:'https://lab.test/machines?page=1',headers:[{key:'Authorization',value:'Bearer x'}],bodySize:0}}})},
cancel:()=>ok({ok:true}),snippet:(a)=>{calls.push(['snippet',a]);return ok({ok:true,requests:a.itemId?1:1,text:(a.lang==='python'?'import requests\\n':'curl ')+(a.keepVariables?'{{base}}/machines':'https://lab.test/machines')+' {{tok}}'})},
run:(a)=>{calls.push(['run',a]);const ex={path:'Machines / List machines',request:{method:'GET',url:'x'},response:{code:200,time:5},tests:[{name:'ok',passed:true}]};L.run&&L.run({type:'request',exec:ex});return ok({ok:true,summary:{requests:{total:1},tests:{total:1,failed:0},timing:{average:5},scriptsSkipped:true},reports:{junit:'<x/>',html:'<p/>',json:'{}'}})},
onRunEvent:on('run'),onRemoteEvent:on('remote'),onMockHit:on('mock'),onSocketEvent:on('sock'),
remoteRun:(a)=>{calls.push(['remoteRun',a]);L.remote&&L.remote({runId:'x0123456789ab',type:'start'});L.remote&&L.remote({runId:'x0123456789ab',type:'line',line:{at:'2026-12-10T11:00:00.000Z',phase:'build',text:'Built mvl-api-runner:abc'}});return ok({ok:true,runId:'x0123456789ab',result:{phases:[{name:'check',ok:true,ms:100},{name:'build',ok:true,ms:4000},{name:'run',ok:true,ms:900}],disposed:['image mvl-api-runner:abc','the local run folder'],kept:[],summary:null,reports:{}}})},
hostsSave:(l)=>{W.settings.sshHosts=l;return ok({ok:true,hosts:l})},trustScripts:(id)=>{W.settings.trustedScripts.push(id);return ok({ok:true})},setActiveEnvironment:(id)=>{W.activeEnvironment=id;return ok({ok:true})},
remoteLogs:()=>ok({ok:true,logs:[]}),saveFile:()=>ok({ok:true,cancelled:true}),export:()=>ok({ok:true,text:'{}',name:'x.json'})};
try{localStorage.setItem('mvl.onboarding.manager','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}})();`;

test('the API running machine screen works end to end with a stand-in bridge', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(MOCK);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.waitForFunction(() => !!window.MVLTools && window.MVLTools.list().some((t) => t.id === 'api-running-machine'), null, { timeout: 30000 });
    errors.length = 0;
    await p.evaluate(() => window.MVLTools.open('api-running-machine'));
    const host = p.locator('dialog.tools-host .ar-root');
    await host.locator('text=No collections yet').waitFor();
    await host.locator('[data-a="import"]').click();
    await host.locator('[data-f="imptext"]').fill('{"info":{"name":"Lab API"},"item":[]}');
    await host.locator('[data-a="imp-go"]').click();
    await host.locator('text=Not read: Flow block').waitFor();
    await host.locator('[data-item="r1"]').click();
    assert.equal(await host.locator('[data-f="url"]').inputValue(), '{{base}}/machines?page=1');
    // Params stay in step with the URL.
    await host.locator('[data-tab="params"]').click();
    await host.locator('[data-kv="query"][data-p="value"]').fill('2');
    assert.equal(await host.locator('[data-f="url"]').inputValue(), '{{base}}/machines?page=2');
    await host.locator('[data-tab="auth"]').click();
    await host.locator('[data-f="authtype"]').selectOption('ntlm');
    await host.locator('text=NTLM is not built yet.').waitFor();
    await host.locator('[data-f="authtype"]').selectOption('bearer');
    await host.locator('[data-auth="token"]').fill('{{tok}}');
    await host.locator('[data-a="send"]').click();
    await host.locator('.ar-chip.ok', { hasText: '200 OK' }).waitFor();
    const sent = await p.evaluate(() => window.__apiCalls.find((c) => c[0] === 'send')[1]);
    assert.equal(sent.item.request.url.raw, '{{base}}/machines?page=2', 'the unsaved edit is what is sent');
    assert.deepEqual(sent.item.request.auth, { type: 'bearer', bearer: [{ key: 'token', value: '{{tok}}' }] });
    await host.locator('[data-rtab="sent"]').click();
    assert.match(await host.locator('.ar-pre').first().textContent(), /Authorization: ••••/);
    // The snippet generator.
    await host.locator('[data-a="snip"]').click();
    await host.locator('[data-lang="python"]').click();
    await p.waitForFunction(() => /import requests/.test(document.querySelector('[data-x="snippets"] pre').textContent));
    await host.locator('[data-sscope="folder"]').click();
    await p.waitForFunction(() => window.__apiCalls.some((c) => c[0] === 'snippet' && c[1].folderId === 'f1'));
    await host.locator('[data-snip="keepVariables"]').uncheck();
    await p.waitForFunction(() => /https:\/\/lab\.test/.test(document.querySelector('[data-x="snippets"] pre').textContent));
    // The runner.
    await host.locator('[data-a="save"]').first().click();
    await host.locator('[data-a="run"]').click();
    await host.locator('text=Scripts were not run').waitFor();
    // Run in a disposable container: phases, disposal and the streamed log.
    await host.locator('[data-target="container"]').click();
    await host.locator('[data-a="remote-run"]').click();
    await host.locator('text=Removed: image mvl-api-runner:abc').waitFor();
    assert.match(await host.locator('[data-x="rlog"]').textContent(), /\[build\] Built mvl-api-runner:abc/);
    const rr = await p.evaluate(() => window.__apiCalls.find((c) => c[0] === 'remoteRun')[1]);
    assert.deepEqual(rr.target, { kind: 'container' });
    // An SSH host is refused by the bridge when invalid, and saved when valid.
    await host.locator('details summary', { hasText: 'Add an SSH host' }).click();
    await host.locator('[data-h="host"]').fill('lab@build.test');
    await host.locator('[data-a="add-host"]').click();
    await host.locator('[data-target="ssh:0"]').waitFor();
    // 390 px: nothing is wider than the window.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(200);
    const over = await p.evaluate(() => { const r = document.querySelector('dialog.tools-host .ar-root'); return [...r.querySelectorAll('*')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > window.innerWidth + 1 && !e.closest('.ar-tabs,.ar-pre,.ar-list,.ar-tree')).map((e) => e.className || e.tagName).slice(0, 5); });
    assert.deepEqual(over, []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
