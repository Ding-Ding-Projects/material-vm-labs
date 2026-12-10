// Action sounds: one playback path with a documented cue map; the switch, the volume and focus mode
// apply at once and persist across a reload; repeats do not overlap; unavailable audio stays silent
// without changing the action; and confirm, copy, refuse, save and undo are wired to their cues.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
let pw; for (const n of ['playwright', 'playwright-core']) { try { pw = require(n); break; } catch { /* next */ } }

const STUB = `window.__played = []; class O { constructor(){ this.frequency = {}; } connect(x){ return x; } start(t){ window.__played.push(this.frequency.value); } stop(){} }
class G { constructor(){ this.gain = { setValueAtTime(){}, exponentialRampToValueAtTime(v){ window.__peak = Math.max(window.__peak || 0, v); } }; } connect(x){ return x; } }
window.AudioContext = class { constructor(){ if (window.__noAudio) throw new Error('no device'); this.currentTime = 0; this.destination = {}; } createOscillator(){ return new O(); } createGain(){ return new G(); } };`;

test('cues obey the switch, volume and focus mode, persist, and fail silently', { skip: !pw, timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd-'));
  const html = path.join(dir, 'page.html');
  fs.writeFileSync(html, `<!doctype html><html><head><script>${STUB}</script></head><body><div id="c"></div><script src="${pathToFileURL(path.join(root, 'companion/renderer/shared/notify.js')).href}"></script></body></html>`);
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage(); await p.goto(pathToFileURL(html).href);
    const cue = (n) => p.evaluate((n) => window.MVLNotify.cue(n), n);
    assert.deepEqual(await p.evaluate(() => window.MVLNotify.cues()), ['success', 'error', 'info', 'confirm', 'refused', 'copy', 'save', 'undo']);
    assert.equal(await cue('success'), 'played'); assert.deepEqual(await p.evaluate(() => window.__played), [523, 659, 784]);
    assert.equal(await cue('success'), 'skipped', 'an immediate repeat does not overlap');
    await p.evaluate(() => { document.getElementById('c').append(window.MVLNotify.control()); });
    await p.locator('[data-v="volume"]').fill('0'); assert.equal(await cue('copy'), 'muted');
    await p.locator('[data-v="volume"]').fill('100'); await p.evaluate(() => { window.__peak = 0; }); assert.equal(await cue('copy'), 'played');
    assert.ok(Math.abs(await p.evaluate(() => window.__peak) - 0.2) < 1e-9, 'full volume reaches the full peak');
    await p.locator('[data-p="sounds"]').uncheck(); assert.equal(await cue('save'), 'off', 'the switch applies at once');
    await p.reload();
    assert.equal(await cue('save'), 'off', 'the switch persists across a restart');
    assert.equal(await p.evaluate(() => window.MVLNotify.preferences().volume), 100);
    await p.evaluate(() => window.MVLNotify.setPreference('sounds', true));
    await p.evaluate(() => { document.documentElement.dataset.adhdLowStimulation = 'on'; }); assert.equal(await cue('undo'), 'quiet');
    await p.evaluate(() => { delete document.documentElement.dataset.adhdLowStimulation; window.__noAudio = true; });
    assert.equal(await cue('error'), 'unavailable', 'no audio device: silent, no exception');
  } finally { await b.close(); }
});

test('selected actions use the shared cue path', () => {
  const read = (f) => fs.readFileSync(path.join(root, 'companion/renderer/shared', f), 'utf8');
  assert.match(read('superconfirm.js'), /if \(ok && window\.MVLNotify && window\.MVLNotify\.cue\) window\.MVLNotify\.cue\('confirm'\)/);
  assert.match(read('contextmenu.js'), /MVLNotify\.cue\('copy'\)/);
  assert.match(read('pathdrop.js'), /cue\(r\.ok \? 'confirm' : 'refused'\)/);
  const wb = read('tools/web-builder.js'); for (const c of ["sfx('undo')", "sfx('save')", "sfx(r.ok ? 'success' : 'error')"]) assert.ok(wb.includes(c), c);
  assert.match(read('notify.js'), /const tone = \(kind\) => cue\(/, 'notifications use the same path');
});
