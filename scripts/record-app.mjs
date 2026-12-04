#!/usr/bin/env node
// record-app.mjs: records a short walkthrough of a built Material VM Labs app (the portable
// MaterialVmLabs-<version>.exe, -Docs- or -Build- from build.bat) and writes it, with a receipt,
// to docs/images/recordings/.
//
//   node scripts/record-app.mjs --plan
//   node scripts/record-app.mjs --exe dist\MaterialVmLabs-0.1.0.exe --app manager [--ffmpeg <path>]
//
// How it records: the app is started with a local Chrome DevTools port, and frames come from the
// renderer through DevTools screencasting (Page.startScreencast). That captures the app's own page
// only, never the monitor, so nothing else on the desktop can appear. Start it from an off-screen
// (hidden) desktop session so the window is not shown on the visible desktop either. Frames are
// encoded with ffmpeg to a small WebM (10 frames a second, at most 960 px wide, no audio).
//
// Status: written for Windows with a real build; not yet run there. Until a recording made by
// this script is committed, the README says the recording is missing and why.
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT_DIR = 'docs/images/recordings';
export const MAX_BYTES = 8 * 1024 * 1024; // keep recordings small enough for ordinary Git

// One real path per app: open it, reach the main surfaces, finish one task end to end. Each step
// is a keyboard or click action on the real page plus a pause so a viewer can follow it.
export const PLANS = {
  manager: [
    { say: 'The manager opens on its machines page, empty on a fresh install.', wait: 2000 },
    { say: 'Every page is a tab; move through them with the keyboard.', keys: ['Control+Tab', 'Control+Tab', 'Control+Tab'], wait: 1200 },
    { say: 'Ctrl+Shift+F opens the command palette.', keys: ['Control+Shift+F'], type: 'theme', wait: 1500 },
    { say: 'Choose dark theme from the palette results.', keys: ['Enter'], wait: 1500 },
    { say: 'Open the create-machine form and read the hypervisor check.', click: '#railCreate', wait: 2500 },
    { say: 'Close the form without creating anything.', keys: ['Escape'], wait: 1000 }
  ],
  docs: [
    { say: 'The documentation reader opens on its contents.', wait: 2000 },
    { say: 'Search for a task.', keys: ['Control+Shift+F'], type: 'installer', wait: 1500 },
    { say: 'Open the first result.', keys: ['Enter'], wait: 2500 }
  ],
  build: [
    { say: 'The build app opens and shows the selected repository or says none is chosen.', wait: 2500 },
    { say: 'Open the command palette.', keys: ['Control+Shift+F'], type: 'build', wait: 1500 },
    { say: 'Close it.', keys: ['Escape'], wait: 1000 }
  ]
};

export function parseArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === '--plan') a.plan = true;
    else if (k === '--exe') a.exe = argv[++i];
    else if (k === '--app') a.app = argv[++i];
    else if (k === '--ffmpeg') a.ffmpeg = argv[++i];
    else if (k === '--port') a.port = Number(argv[++i]);
    else throw new Error(`Unknown argument ${k}`);
  }
  if (a.plan) return a;
  if (!a.exe) throw new Error('--exe <path to the built app> is required. Build it with build.bat /s first.');
  if (!PLANS[a.app]) throw new Error(`--app must be one of ${Object.keys(PLANS).join(', ')}.`);
  if (a.port != null && (!Number.isInteger(a.port) || a.port < 1024 || a.port > 65535)) throw new Error('--port must be 1024 to 65535.');
  return a;
}

// ffmpeg reads numbered JPEG frames and writes a small VP9 WebM; nothing is read from a screen
// device (no gdigrab, no x11grab, no avfoundation).
export function ffmpegArgs(frameDir, out, fps = 10) {
  return ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', path.join(frameDir, 'f%05d.jpg'), '-vf', "scale='min(960,iw)':-2", '-an', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '40', '-row-mt', '1', out];
}

export function buildReceipt({ app, commit, exeSha256, recordingSha256, bytes, frames, startedAt, finishedAt, steps }) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('commit must be a full hash');
  if (!/^[a-f0-9]{64}$/.test(exeSha256) || !/^[a-f0-9]{64}$/.test(recordingSha256)) throw new Error('hashes must be SHA-256');
  if (!(frames > 0)) throw new Error('no frames were captured');
  if (bytes > MAX_BYTES) throw new Error(`the recording is ${bytes} bytes; keep it under ${MAX_BYTES}`);
  return { schema: 'mvl-recording', version: 1, app, commit, artifactSha256: exeSha256, recordingSha256, bytes, frames, startedAt, finishedAt, method: 'DevTools Page.startScreencast of the app renderer; never a monitor capture', steps: steps.map((s) => s.say) };
}

async function record(opt) {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  const exeSha256 = createHash('sha256').update(fs.readFileSync(opt.exe)).digest('hex');
  const port = opt.port || 9333;
  const frameDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-recording-'));
  const child = spawn(opt.exe, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1'], { stdio: 'ignore' });
  const startedAt = new Date().toISOString();
  let frames = 0;
  try {
    let browser;
    for (let i = 0; i < 60 && !browser; i += 1) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { await new Promise((r) => setTimeout(r, 500)); } }
    if (!browser) throw new Error('The app did not open its DevTools port within 30 seconds.');
    const page = browser.contexts()[0]?.pages()[0];
    if (!page) throw new Error('The app has no window to record.');
    const cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', async (f) => {
      frames += 1;
      fs.writeFileSync(path.join(frameDir, `f${String(frames).padStart(5, '0')}.jpg`), Buffer.from(f.data, 'base64'));
      await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 960, everyNthFrame: 6 });
    for (const step of PLANS[opt.app]) {
      console.log(step.say);
      if (step.click) await page.click(step.click);
      for (const k of step.keys || []) await page.keyboard.press(k);
      if (step.type) await page.keyboard.type(step.type, { delay: 80 });
      await page.waitForTimeout(step.wait);
    }
    await cdp.send('Page.stopScreencast');
    await browser.close().catch(() => {});
  } finally { child.kill(); }
  const outDir = path.join(ROOT, OUT_DIR);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `${opt.app}.webm`);
  execFileSync(opt.ffmpeg || 'ffmpeg', ffmpegArgs(frameDir, out), { stdio: 'inherit' });
  fs.rmSync(frameDir, { recursive: true, force: true });
  const bytes = fs.statSync(out).size;
  const receipt = buildReceipt({ app: opt.app, commit, exeSha256, recordingSha256: createHash('sha256').update(fs.readFileSync(out)).digest('hex'), bytes, frames, startedAt, finishedAt: new Date().toISOString(), steps: PLANS[opt.app] });
  fs.writeFileSync(path.join(outDir, `${opt.app}.json`), JSON.stringify(receipt, null, 2) + '\n');
  console.log(`Recorded ${frames} frames to ${path.relative(ROOT, out)} (${bytes} bytes).`);
}

async function main() {
  const opt = parseArgs(process.argv.slice(2));
  if (opt.plan) { for (const [app, steps] of Object.entries(PLANS)) { console.log(`${app}:`); steps.forEach((s, i) => console.log(`  ${i + 1}. ${s.say}`)); } return; }
  await record(opt);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(`Recording stopped: ${e.message}`); process.exit(1); });
