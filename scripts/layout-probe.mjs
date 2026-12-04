#!/usr/bin/env node
// layout-probe.mjs: loads each app renderer and the built documentation site in headless
// Chromium at every width, zoom, language and theme in the layout matrix, measures page
// overflow, elements pushed off-screen, clipped text and overlapping hit targets, and writes
// receipts to verification/layout/layout-probe.json and verification/layout/README.md.
//
//   node scripts/build-site.mjs            (the site tuples need site/dist)
//   node scripts/layout-probe.mjs [--chrome <path>] [--only manager,site-home] [--shots <dir>]
//
// Needs Chrome or Chromium. It uses --chrome, then CHROME_PATH, then the browser that
// `npx playwright-core install chromium` downloads. The GitHub-hosted Windows and Ubuntu images
// ship Google Chrome, so CI can pass --chrome there; nothing here downloads a browser itself.
//
// The apps run without Electron: every main-process bridge (window.mvl and friends) is replaced
// by a stand-in that answers "not available", so the screens show their empty and unavailable
// states. The first-run wizard is marked done so the workspace itself is measured. Network
// requests other than file: and data: URLs are blocked. Screenshots are hashed into the receipt;
// pass --shots to keep the PNG files (they are not committed).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SCHEMA, SCHEMA_VERSION, SURFACES, buildMatrix, judge, renderMarkdown, summarize, validateReport } from './layout-probe-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'verification', 'layout');
const require = createRequire(import.meta.url);

function args(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === '--chrome') a.chrome = argv[++i];
    else if (k === '--only') a.only = String(argv[++i] || '').split(',').filter(Boolean);
    else if (k === '--shots') a.shots = argv[++i];
    else if (k === '--out') a.out = argv[++i];
    else if (k === '--help') a.help = true;
    else throw new Error(`Unknown argument ${k}`);
  }
  return a;
}

// The bridges the preload scripts expose. Each becomes an object whose methods resolve to an
// honest "not available here" answer; on* subscriptions return an unsubscribe function.
const BRIDGES = ['mvl', 'mvlDocs', 'mvlBuild', 'mvlDimsum', 'mvlSafety', 'mvlUpdates', 'mvlStatusReport', 'mvlPublicStatus', 'mvlReminder', 'mvlPersonal', 'mvlOllama', 'mvlMinecraft', 'mvlVdisk', 'mvlExtensions', 'mvlEditor', 'mvlGuidance', 'mvlLocations'];
const stubScript = (lang, theme) => `(function(){
const NA={ok:false,unavailable:true,error:'Not available in the layout probe: there is no main process.'};
const known={mvl:{settings:()=>({stateRoot:'',resolvedRoot:'',defaultNet:'nat',theme:${JSON.stringify(theme)},reduceMotion:false,repo:'bundled'}),run:()=>({ok:true,data:[]}),recovered:()=>[],receipts:()=>({receipts:[],dir:''}),metas:()=>({}),mediaInfo:()=>({receipts:[],files:[]}),runnerWorkflows:()=>[],ghRepos:()=>({ok:true,repos:[]})},mvlDocs:{load:()=>({version:'0.0.0',docs:[]})},mvlBuild:{info:()=>({repo:'',running:null})},mvlStatusReport:{list:()=>({ok:true,profiles:[],connected:''})}};
for(const name of ${JSON.stringify(BRIDGES)}){const own=known[name]||{};window[name]=new Proxy({},{get(_,p){if(typeof p!=='string'||p==='then')return undefined;if(own[p])return(...a)=>Promise.resolve(own[p](...a));if(/^on[A-Z]/.test(p))return()=>()=>{};return()=>Promise.resolve(NA);}});}
try{localStorage.setItem('mvl-lang',${JSON.stringify(lang)});localStorage.setItem('mvl-theme',${JSON.stringify(theme)});localStorage.setItem('mvl-site-settings',JSON.stringify({theme:${JSON.stringify(theme)}}));localStorage.setItem('mvl-reduce-motion','true');
for(const k of ['manager','docs','build'])localStorage.setItem('mvl.onboarding.'+k,'{"v":1,"done":true,"step":0,"results":{},"data":{}}');}catch(e){}
})();`;

// Runs inside the page. Collects raw boxes; judging happens in layout-probe-core.mjs.
function measure() {
  const W = document.documentElement.clientWidth;
  const label = (el) => {
    const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.classList.length ? '.' + [...el.classList].slice(0, 2).join('.') : ''}${name ? ` "${name}"` : ''}`;
  };
  // Screen-reader-only text (1 px boxes, clip or clip-path) is meant to be invisible, and a skip
  // link parked left of the page until it is focused is too; neither is a layout finding.
  const srOnly = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), r = p.getBoundingClientRect();
      if ((r.width <= 1 || r.height <= 1) && (s.overflow !== 'visible' || s.position === 'absolute')) return true;
      if ((s.clip && s.clip !== 'auto') || /inset\(50%|inset\(100%/.test(s.clipPath)) return true;
      if (r.right <= 0 && s.position !== 'static') return true;
    }
    return false;
  };
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('[hidden],[inert],[aria-hidden="true"]') && !srOnly(el);
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX !== 'visible' || s.position === 'fixed') return true;
    }
    return false;
  };
  const all = [...document.body.querySelectorAll('*')].filter((el) => !['SCRIPT', 'STYLE', 'TEMPLATE', 'svg', 'path'].includes(el.tagName) && !(el instanceof SVGElement));
  const shown = all.filter(visible);
  const offscreen = [];
  for (const el of shown) {
    const r = el.getBoundingClientRect();
    if ((r.right > W + 1 || r.left < -1) && !clippedByAncestor(el) && getComputedStyle(el).position !== 'fixed') offscreen.push({ label: label(el), left: Math.round(r.left), right: Math.round(r.right) });
  }
  const textBoxes = [];
  for (const el of shown) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const s = getComputedStyle(el);
    textBoxes.push({ label: label(el), text: el.textContent.trim().replace(/\s+/g, ' '), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: s.overflowY === 'visible' ? el.clientHeight : el.scrollHeight, clientHeight: el.clientHeight, overflow: s.overflowX === 'visible' ? s.overflowY : s.overflowX, textOverflow: s.textOverflow });
  }
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=link],[role=menuitem],[role=checkbox],[role=switch],[role=radio],[tabindex]:not([tabindex="-1"])';
  // The part of a control not cut off by an ancestor that clips its overflow (a chip in a sideways
  // scrolling row can be mostly scrolled out of its row).
  const shownRect = (el) => {
    const r = el.getBoundingClientRect();
    let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
    // Ancestors outside a fixed-position box do not clip it, so the walk stops there.
    for (let p = getComputedStyle(el).position === 'fixed' ? null : el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.position === 'fixed') { if (s.overflowX === 'visible' && s.overflowY === 'visible') break; }
      else if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      const q = p.getBoundingClientRect();
      if (s.overflowX !== 'visible') { left = Math.max(left, q.left); right = Math.min(right, q.right); }
      if (s.overflowY !== 'visible') { top = Math.max(top, q.top); bottom = Math.min(bottom, q.bottom); }
      if (s.position === 'fixed') break;
    }
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  // A control wholly cut off by such an ancestor cannot be seen or clicked, so it is not a target;
  // for one partly cut off, the hit test uses the middle of the part that shows.
  const hits = shown.filter((el) => el.matches(sel)).filter((el) => {
    const v = shownRect(el);
    if (v.width < 1 || v.height < 1) return false;
    const x = Math.min(Math.max(v.left + v.width / 2, 0), W - 1), y = Math.min(Math.max(v.top + v.height / 2, 0), innerHeight - 1);
    const top = document.elementFromPoint(x, y);
    return top && (top === el || el.contains(top) || top.contains(el));
  }).slice(0, 400);
  const index = new Map(hits.map((el, i) => [el, i]));
  // A target's box is the part that shows: the clipped rest of a tab scrolled under the end of a
  // sideways strip cannot be hit, so it cannot overlap the buttons beside the strip.
  const targets = hits.map((el, i) => {
    const r = shownRect(el);
    const ancestors = [];
    for (let p = el.parentElement; p; p = p.parentElement) if (index.has(p)) ancestors.push(index.get(p));
    for (const [other, j] of index) if (j !== i && el.contains(other)) ancestors.push(j);
    return { index: i, label: label(el), rect: { left: r.left, top: r.top, width: r.width, height: r.height }, ancestors };
  });
  // Floating bars: a control inside an element marked data-layout-floating that is position: fixed
  // at this size is drawn over the page on purpose. For each in-flow control it overlaps, scroll
  // that control's own scrolling ancestors (then the page) by exactly the distance needed and check
  // the control is then clear of the bar and is the element actually hit at its centre. Every
  // scroll position is restored. Only pairs that pass go to the judge as scrollsClear.
  const floatOf = (el) => { const f = el.closest('[data-layout-floating]'); return f && getComputedStyle(f).position === 'fixed' ? f : null; };
  const meets = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) >= 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= 2;
  const scrollersOf = (el) => {
    const list = [];
    for (let p = el.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight + 1) list.push(p);
    const d = document.scrollingElement;
    if (d && d.scrollHeight > d.clientHeight + 1 && !list.includes(d)) list.push(d);
    return list;
  };
  const reachable = (el, bar) => {
    const r = el.getBoundingClientRect(), b = bar.getBoundingClientRect();
    if (meets(r, b)) return false;
    const v = shownRect(el);
    if (v.width < 1 || v.height < 1) return false;
    const x = v.left + v.width / 2, y = v.top + v.height / 2;
    if (x < 0 || x >= W || y < 0 || y >= innerHeight) return false;
    const top = document.elementFromPoint(x, y);
    return !!top && (top === el || el.contains(top));
  };
  const scrollsClear = [];
  for (const [i, el] of hits.entries()) {
    const bar = floatOf(el);
    if (!bar) continue;
    for (const [j, other] of hits.entries()) {
      if (floatOf(other) || !meets(el.getBoundingClientRect(), other.getBoundingClientRect())) continue;
      const b = bar.getBoundingClientRect(), o = other.getBoundingClientRect();
      // A bar in the lower half of the window is cleared by scrolling the content up past its top edge;
      // a bar in the upper half by scrolling the content down past its bottom edge.
      const delta = b.top + b.height / 2 > innerHeight / 2 ? Math.ceil(o.bottom - b.top) + 1 : -Math.ceil(b.bottom - o.top) - 1;
      const chain = scrollersOf(other);
      const saved = chain.map((s) => s.scrollTop);
      let ok = false;
      for (const s of chain) {
        s.scrollTop += delta;
        ok = reachable(other, bar);
        chain.forEach((c, k) => { c.scrollTop = saved[k]; });
        if (ok) break;
      }
      if (ok) scrollsClear.push([i, j]);
    }
  }
  return { doc: { scrollWidth: document.documentElement.scrollWidth, clientWidth: W }, offscreen, textBoxes, targets, scrollsClear, lang: document.documentElement.getAttribute('data-lang') || localStorage.getItem('mvl-lang'), theme: document.documentElement.dataset.theme || null };
}

async function main() {
  const opt = args(process.argv.slice(2));
  if (opt.help) { console.log('Usage: node scripts/layout-probe.mjs [--chrome <path>] [--only <surface,...>] [--shots <dir>] [--out <dir>]'); return; }
  const { chromium } = require('playwright-core');
  const executablePath = opt.chrome || process.env.CHROME_PATH || undefined;
  const out = opt.out ? path.resolve(opt.out) : OUT;
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
  const source = { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain').length > 0 };
  const tuples = buildMatrix({ only: opt.only || null });
  if (!tuples.length) throw new Error('No surfaces matched --only.');
  for (const s of SURFACES) if (tuples.some((t) => t.surface === s.id) && !fs.existsSync(path.join(ROOT, s.path))) throw new Error(`${s.path} is missing. For site surfaces run node scripts/build-site.mjs first.`);
  const startedAt = new Date().toISOString();
  let browser;
  try { browser = await chromium.launch({ executablePath, args: ['--allow-file-access-from-files'] }); } catch (e) {
    throw new Error(`Chrome or Chromium could not be started (${e.message.split('\n')[0]}). Pass --chrome <path> or set CHROME_PATH.`);
  }
  const results = [];
  try {
    for (const [n, t] of tuples.entries()) {
      const ctx = await browser.newContext({ viewport: { width: t.viewport.width, height: t.viewport.height }, deviceScaleFactor: t.viewport.deviceScaleFactor, colorScheme: t.theme, reducedMotion: 'reduce', locale: t.lang === 'yue' ? 'zh-HK' : 'en-GB' });
      const page = await ctx.newPage();
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
      page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
      await page.route('**/*', (r) => (/^(file|data|blob|about):/.test(r.request().url()) ? r.continue() : r.abort()));
      await page.addInitScript({ content: stubScript(t.lang, t.theme) });
      const rec = { id: t.id, surface: t.surface, kind: t.kind, window: { width: t.window, height: t.windowHeight }, zoom: t.zoom, lang: t.lang, theme: t.theme, viewport: t.viewport, loaded: false };
      try {
        await page.goto(pathToFileURL(path.join(ROOT, t.path)).href, { waitUntil: 'load', timeout: 30000 });
        await page.evaluate(() => document.fonts && document.fonts.ready);
        await page.waitForTimeout(400);
        const raw = await page.evaluate(measure);
        const png = await page.screenshot({ type: 'png' });
        rec.screenshotSha256 = createHash('sha256').update(png).digest('hex');
        if (opt.shots) { fs.mkdirSync(opt.shots, { recursive: true }); fs.writeFileSync(path.join(opt.shots, `${t.id}.png`), png); }
        rec.observed = { lang: raw.lang, theme: raw.theme };
        Object.assign(rec, judge({ ...raw, loaded: true, errors }), { loaded: true });
      } catch (e) {
        rec.error = e.message.split('\n')[0];
        Object.assign(rec, judge({ loaded: false, errors }));
      }
      results.push(rec);
      await ctx.close();
      process.stdout.write(`[${n + 1}/${tuples.length}] ${rec.pass ? 'pass' : 'FAIL'} ${t.id}\n`);
    }
  } finally { await browser.close(); }
  const report = { schema: SCHEMA, version: SCHEMA_VERSION, route: 'headless-chromium-mocked-bridges', note: 'Renderer and site checks in Chromium with stand-in bridges; not a packaged Electron app receipt.', source, startedAt, finishedAt: new Date().toISOString(), browser: { name: 'Chromium', version: browser.version(), executable: executablePath ? path.basename(executablePath) : 'playwright-core default' }, tuples: results };
  report.summary = summarize(results);
  const problems = validateReport(report);
  if (problems.length) throw new Error(`The report failed its own check: ${problems.join('; ')}`);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'layout-probe.json'), JSON.stringify(report, null, 1) + '\n');
  fs.writeFileSync(path.join(out, 'README.md'), renderMarkdown(report));
  const s = report.summary;
  console.log(`Layout probe: ${s.tuples} tuples, ${s.passed} passed, ${s.failed} failed, ${s.notLoaded} did not load. Receipts in ${path.relative(ROOT, out) || out}.`);
}

main().catch((e) => { console.error(`Layout probe stopped: ${e.message}`); process.exit(1); });
