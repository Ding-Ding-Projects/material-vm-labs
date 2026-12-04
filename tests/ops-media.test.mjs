// Running operations panel and Media page (design/canvases/10-soft-glass/OperationsMedia).
// Static checks of the wiring, icons and Cantonese strings, then a browser check with mocked bridges:
// steps come only from real output lines, and media statuses only from the data the bridges return.
// Run: node --test tests/ops-media.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let playwright;
for (const name of ['playwright', 'playwright-core']) {
  try { playwright = require(name); break; } catch { /* try the other supported distribution */ }
}

test('the manager loads the operations and media modules and the panel header has icon controls', () => {
  const html = read('companion/renderer/manager/index.html');
  for (const f of ['operations.js', 'media-view.js']) assert.match(html, new RegExp(`<script src="${f.replace('.', '\\.')}"></script>`));
  assert.ok(html.indexOf('operations.js') < html.indexOf('src="app.js"'), 'modules load before app.js');
  assert.match(html, /<link rel="stylesheet" href="ops-media\.css">/);
  assert.match(html, /id="actCollapse" aria-controls="activity" aria-expanded="true" aria-label="Collapse the running operations panel"/);
  assert.match(html, /id="actReset" aria-label="Reset the running operations panel"/);
  for (const d of ['top', 'bottom', 'float']) assert.match(html, new RegExp(`data-pn-dock="${d}"[^>]*><span class="ms" data-icon="[a-z_]+" aria-hidden="true"></span>`));
});

test('the media cards keep every element id the app, the tour and the golden controls check use', () => {
  global.window = {};
  vm.runInThisContext(read('companion/renderer/shared/icons.js'));
  vm.runInThisContext(read('companion/renderer/manager/media-view.js'));
  const html = window.MVLMediaView.markup();
  for (const id of ['mList', 'mCheck', 'mFolder', 'serverMakeDc', 'serverMediaChoose', 'serverMediaStatus', 'serverMediaEditions',
    'goldenStatus', 'goldenRepo', 'goldenCheckHashes', 'goldenHashNote', 'goldenSetup', 'goldenRefresh', 'goldenBuild', 'goldenBuildCm',
    'goldenBuildEx', 'goldenDownload', 'goldenDownloadCm', 'goldenDownloadEx', 'goldenReports', 'goldenWords', 'goldenWordsClear', 'goldenOpenFiles']) {
    assert.equal(html.split(`id="${id}"`).length, 2, `#${id} appears exactly once`);
  }
  assert.equal((html.match(/<section class="card mg-card"/g) || []).length, 6, 'six media cards');
  // The golden controls check finds #goldenSetup's section and expects no password field in it.
  const builder = html.slice(html.indexOf('data-media="builder"'), html.indexOf('</section>', html.indexOf('data-media="builder"')));
  assert.match(builder, /id="goldenSetup"/); assert.doesNotMatch(builder, /type="password"/);
  delete global.window;
});

test('every icon the panel and the media page draw is in the bundled font', () => {
  const have = new Set(JSON.parse(read('companion/renderer/shared/fonts/material-symbols-rounded.json')).icons);
  const src = ['companion/renderer/manager/operations.js', 'companion/renderer/manager/media-view.js', 'companion/renderer/manager/index.html'].map(read).join('\n');
  const css = read('companion/renderer/manager/ops-media.css');
  const names = new Set([
    ...[...src.matchAll(/icon\('([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...[...src.matchAll(/data-icon="([a-z0-9_]+)"/g)].map((m) => m[1]),
    ...[...src.matchAll(/\['([a-z0-9_]+)', '(?:ok|busy|warn|bad|off|Done|Running|Failed|Skipped|Cancelled|Waiting)'\]/g)].map((m) => m[1]),
    ...[...src.matchAll(/(?:icon|tile): '([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...[...css.matchAll(/content: "([a-z0-9_]+)"/g)].map((m) => m[1])
  ]);
  assert.ok(names.size > 25, 'found the icon names');
  for (const n of names) assert.ok(have.has(n), `${n} is in the subset font`);
});

test('new panel and media wording has Cantonese', () => {
  global.window = {};
  vm.runInThisContext(read('companion/renderer/shared/i18n-zh-hk.js'));
  const { phrases, rules } = window.MVLI18nZhHK;
  const zh = (s) => phrases[s] || rules.map(([re, f]) => { const m = re.exec(s); return m ? f(m, (x) => phrases[x] || x) : null; }).find(Boolean);
  for (const s of ['Collapse the running operations panel', 'Expand the running operations panel', 'Dock at the top', 'Float over the content',
    'This operation does not report separate steps. Its live output is beside this.', 'Verified', 'Not downloaded', 'Building on GitHub',
    'Last build succeeded', 'Builder not set up', 'Media and golden images', 'Golden image builder', 'Follow the build',
    'Step 3 of 5 running', '2 of 5 steps done', '4 more steps', '2 running, 1 finished', 'none running, 1 finished', 'Lab machine ws-01',
    'On GitHub Actions · run 47256573558 · keeps running if this app closes', 'Last build: failure']) {
    assert.ok(zh(s), `Cantonese for "${s}"`);
  }
  delete global.window;
});

const MOCK = `(function(){const ok=(d)=>Promise.resolve(d);let cb=null;window.__emit=(p)=>cb&&cb(p);window.__runs={};
const golden={repo:'example-user/golden',builderProtocol:2,guestSetup:'per-run',builds:{},lastBuilds:{configmgr:{runId:11,conclusion:'success'},test:{runId:12,conclusion:'failure'}}};
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),
receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok(window.__media||{dir:'C:\\\\media',receipts:[],files:[]}),selectServerMedia:()=>ok({cancelled:true}),copy:()=>ok(true),openFolder:()=>ok(true),
onLine:(f)=>{cb=f},ghStatus:()=>ok({ok:true,user:'you'}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),onRunnerStep:()=>{},
run:(op,params,id)=>{if(op==='ls')return ok({ok:true,data:[]});if(op==='golden-status')return ok({ok:true,data:{setup:golden}});if(op==='golden-report')return ok({ok:true,data:{}});
if(id)return new Promise((r)=>{window.__runs[op]={id,done:r}});return ok({ok:true,data:{}})}};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
for(const k of ['manager','docs','build'])try{localStorage.setItem('mvl.onboarding.'+k,'{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}
})();`;

test('operations show real steps only, and media cards show real status', { skip: !playwright, timeout: 120000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(MOCK);
    await page.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await page.waitForFunction(() => window.__mvlReady === true || !!document.querySelector('#mCheck'));
    await page.evaluate(() => { document.querySelector('.onb [data-later]')?.click(); document.querySelector('#tab-media').click(); });

    // An operation with no step lines: no segments, no rows, says so.
    await page.evaluate(() => { document.querySelector('#mCheck').click(); });
    await page.waitForSelector('.scrim [data-yes]'); await page.click('.scrim [data-yes]');
    await page.waitForFunction(() => window.__runs.media);
    const media = await page.evaluate(() => { const c = document.querySelector('.opcard[data-op="media"]');
      return { jobs: c.querySelector('[data-jobs]').hidden, none: c.querySelector('[data-none]').hidden, rows: c.querySelectorAll('.op-step').length,
        chip: document.querySelector('[data-media="win"] [data-chip]').textContent, prog: document.querySelector('[data-media="win"] [data-prog]').hidden }; });
    assert.deepEqual(media, { jobs: true, none: false, rows: 0, chip: 'Checking', prog: false });

    // "Step N of M" lines make the segmented bar and the rows; durations come from the line stamps.
    await page.evaluate(() => { const id = window.__runs.media.id;
      for (const text of ['10:00:00 [..] Step 1 of 4: first thing.', '10:00:30 [ok] first thing worked.', '10:01:05 [..] Step 2 of 4: second thing.', 'plain line'])
        window.__emit({ id, stream: 'out', text }); });
    const steps = await page.evaluate(() => { const c = document.querySelector('.opcard[data-op="media"]');
      return { segs: [...c.querySelectorAll('.op-jobs > i')].map((i) => i.className), label: c.querySelector('[data-jobs]').getAttribute('aria-label'),
        rows: [...c.querySelectorAll('.op-step')].map((r) => r.textContent), log: [...c.querySelectorAll('.log > div')].map((d) => d.textContent) }; });
    assert.deepEqual(steps.segs, ['s-ok', 's-run', 's-wait', 's-wait']);
    assert.equal(steps.label, 'Step 2 of 4 running');
    assert.deepEqual(steps.rows, ['1. first thing.Done1:05', '2. second thing.Running', '2 more stepsWaiting']);
    assert.equal(steps.log[1], '10:00:30 [ok] first thing worked.', 'the output line text is unchanged');

    // Finishing settles the running step; untouched steps stay not reached.
    await page.evaluate(() => window.__runs.media.done({ ok: false, error: 'stopped by the test' }));
    await page.waitForFunction(() => document.querySelector('.opcard[data-op="media"]').dataset.final === 'failed');
    const after = await page.evaluate(() => [...document.querySelectorAll('.opcard[data-op="media"] .op-jobs > i')].map((i) => i.className));
    assert.deepEqual(after, ['s-ok', 's-bad', 's-wait', 's-wait']);

    // Media cards: the golden status sets each card's chip; nothing is claimed downloaded.
    const chips = await page.evaluate(() => Object.fromEntries(['win', 'server', 'configmgr', 'exchange', 'test', 'builder'].map((k) => [k, document.querySelector(`[data-media="${k}"] [data-chip]`).textContent])));
    assert.deepEqual(chips, { win: 'Not downloaded', server: 'Not inspected yet', configmgr: 'Last build succeeded', exchange: 'No build yet', test: 'Last build: failure', builder: 'Ready' });

    // Collapse hides the cards and is remembered.
    await page.click('#actCollapse');
    assert.equal(await page.evaluate(() => [document.querySelector('#activity').hidden, document.querySelector('#actCollapse').getAttribute('aria-expanded')].join()), 'true,false');
    assert.deepEqual(errors.filter((e) => !/docs-reader/.test(e)), []);
  } finally { await browser.close(); }
});
