// The browser-free parts of scripts/layout-probe.mjs: the matrix, zoom maths, overlap and
// clipping rules, the report check and the Markdown summary. The browser run itself is
// `node scripts/layout-probe.mjs`; its receipts are committed under verification/layout/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SURFACES, ZOOMS, buildMatrix, classifyClips, cssViewport, findOverlaps, judge, renderMarkdown, summarize, validateReport } from '../scripts/layout-probe-core.mjs';

test('the matrix covers both widths, four zooms, three languages and two themes per surface', () => {
  const m = buildMatrix();
  assert.equal(m.length, SURFACES.length * 2 * 4 * 3 * 2);
  assert.equal(new Set(m.map((t) => t.id)).size, m.length, 'tuple ids are unique');
  const manager = m.filter((t) => t.surface === 'manager');
  assert.deepEqual([...new Set(manager.map((t) => t.window))], [1280, 390]);
  assert.deepEqual([...new Set(m.filter((t) => t.kind === 'site').map((t) => t.window))], [1280, 320]);
  assert.deepEqual([...new Set(m.map((t) => t.zoom))], ZOOMS);
  assert.deepEqual([...new Set(m.map((t) => t.lang))], ['en', 'yue', 'bi']);
  assert.equal(buildMatrix({ only: ['site-home'] }).length, 48);
});

test('zoom shrinks the CSS viewport and raises the device scale', () => {
  assert.deepEqual(cssViewport(390, 800, 200), { width: 195, height: 400, deviceScaleFactor: 2 });
  assert.deepEqual(cssViewport(1280, 800, 125), { width: 1024, height: 640, deviceScaleFactor: 1.25 });
  assert.throws(() => cssViewport(390, 800, 110), /zoom must be one of/);
  assert.throws(() => cssViewport(0, 800, 100), /positive/);
});

test('overlapping targets are found, nested and embedded ones are not failures', () => {
  const r = (left, top, width, height) => ({ left, top, width, height });
  const targets = [
    { index: 0, label: 'a', rect: r(0, 0, 100, 40), ancestors: [] },
    { index: 1, label: 'b', rect: r(80, 10, 100, 40), ancestors: [] },
    { index: 2, label: 'card', rect: r(0, 100, 300, 100), ancestors: [3] },
    { index: 3, label: 'inner', rect: r(10, 110, 40, 40), ancestors: [2] },
    { index: 4, label: 'field', rect: r(0, 300, 200, 48), ancestors: [] },
    { index: 5, label: 'clear', rect: r(150, 302, 44, 44), ancestors: [] },
    { index: 6, label: 'touching', rect: r(100, 0, 20, 40), ancestors: [] }
  ];
  const out = findOverlaps(targets);
  assert.deepEqual(out.map((o) => `${o.a}/${o.b}`), ['a/b', 'b/touching']);
  assert.deepEqual(out[0].overlap, { width: 20, height: 30 });
  assert.deepEqual(out.embedded.map((o) => `${o.a}/${o.b}`), ['field/clear']);
});

test('an overlap with a floating bar is excused only for pairs the browser scrolled clear', () => {
  const r = (left, top, width, height) => ({ left, top, width, height });
  const targets = [
    { index: 0, label: 'bar tab', rect: r(0, 700, 80, 80), ancestors: [] },
    { index: 1, label: 'content button', rect: r(10, 690, 120, 48), ancestors: [] },
    { index: 2, label: 'stuck button', rect: r(60, 720, 60, 48), ancestors: [] }
  ];
  const out = findOverlaps(targets, { scrollsClear: [[0, 1]] });
  assert.deepEqual(out.map((o) => `${o.a}/${o.b}`), ['bar tab/stuck button', 'content button/stuck button']);
  assert.deepEqual(out.underFloating.map((o) => `${o.a}/${o.b}`), ['bar tab/content button']);
  assert.equal(findOverlaps(targets).length, 3, 'without a measured scroll every overlap still fails');
  const j = judge({ loaded: true, doc: { scrollWidth: 390, clientWidth: 390 }, targets: targets.slice(0, 2), scrollsClear: [[0, 1]], errors: [] });
  assert.equal(j.pass, true);
  assert.equal(j.counts.underFloatingTargets, 1);
});

test('the receipts explain every overlap exception', () => {
  const md = renderMarkdown(sampleReport());
  assert.match(md, /How overlapping targets are judged/);
  assert.match(md, /data-layout-floating/);
  assert.match(md, /Embedded/);
});

test('clipped text separates silent cuts from ellipses and ignores visible overflow', () => {
  const base = { label: 'x', text: 'Long label', clientWidth: 50, scrollWidth: 90, clientHeight: 20, scrollHeight: 20 };
  const res = classifyClips([
    { ...base, overflow: 'hidden', textOverflow: 'clip' },
    { ...base, overflow: 'hidden', textOverflow: 'ellipsis' },
    { ...base, overflow: 'visible', textOverflow: 'clip' },
    { ...base, overflow: 'hidden', textOverflow: 'clip', scrollWidth: 51 }
  ]);
  assert.equal(res.silent.length, 1);
  assert.deepEqual(res.silent[0].hiddenPx, { x: 40, y: 0 });
  assert.equal(res.ellipsis.length, 1);
});

test('a tuple passes only when it loaded and every checked count is zero', () => {
  const clean = { loaded: true, doc: { scrollWidth: 390, clientWidth: 390 }, offscreen: [], textBoxes: [], targets: [], errors: [] };
  assert.equal(judge(clean).pass, true);
  assert.equal(judge({ ...clean, loaded: false }).pass, false);
  assert.equal(judge({ ...clean, doc: { scrollWidth: 420, clientWidth: 390 } }).counts.pageOverflowPx, 30);
  assert.equal(judge({ ...clean, doc: { scrollWidth: 420, clientWidth: 390 } }).pass, false);
  assert.equal(judge({ ...clean, offscreen: [{ label: 'nav', left: 0, right: 500 }] }).pass, false);
  assert.equal(judge({ ...clean, errors: ['TypeError'] }).pass, true, 'runtime errors are reported but are not layout findings');
});

function sampleReport() {
  const t = { id: 'manager@390px-100pct-en-light', surface: 'manager', viewport: { width: 390, height: 800, deviceScaleFactor: 1 }, loaded: true, screenshotSha256: 'a'.repeat(64), ...judge({ loaded: true, doc: { scrollWidth: 400, clientWidth: 390 }, errors: [] }) };
  const r = { schema: 'mvl-layout-probe', version: 1, source: { commit: 'b'.repeat(40), dirty: false }, startedAt: '2026-12-03T00:00:00Z', finishedAt: '2026-12-03T00:01:00Z', browser: { name: 'Chromium', version: '1' }, tuples: [t] };
  r.summary = summarize(r.tuples);
  return r;
}

test('the report check rejects missing provenance, verdicts and screenshot hashes', () => {
  const good = sampleReport();
  assert.deepEqual(validateReport(good), []);
  assert.match(validateReport({ ...good, source: { commit: 'main', dirty: false } }).join(), /full commit hash/);
  assert.match(validateReport({ ...good, tuples: [] }).join(), /must not be empty/);
  assert.match(validateReport({ ...good, tuples: [{ ...good.tuples[0], screenshotSha256: '' }] }).join(), /screenshot hash/);
  assert.match(validateReport({ ...good, tuples: [{ ...good.tuples[0], pass: undefined }] }).join(), /no verdict/);
  assert.match(validateReport({ ...good, summary: { ...good.summary, tuples: 5 } }).join(), /summary/);
});

test('the Markdown summary lists failing tuples with their first finding', () => {
  const md = renderMarkdown(sampleReport());
  assert.match(md, /Tuples: \*\*1\*\* — passed 0, failed 1/);
  assert.match(md, /manager@390px-100pct-en-light \| 10 \|/);
  assert.match(md, /not a check of the packaged Windows app/);
});

test('committed receipts, when present, pass the same check', () => {
  const file = new URL('../verification/layout/layout-probe.json', import.meta.url);
  if (!fs.existsSync(file)) return;
  const report = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.tuples.length, buildMatrix().length, 'the committed run covers the whole matrix');
});
