// layout-probe-core.mjs: the parts of the layout probe that need no browser, so they can be
// tested with `node --test`. scripts/layout-probe.mjs drives headless Chromium and uses these to
// plan the matrix, judge the measurements and write the receipts.
//
// A receipt here is this repository's own layout record (schema "mvl-layout-probe", version 1).
// It is measured in Chromium with mocked main-process bridges, not inside the packaged Electron
// app on Windows, so it is not the native window receipt that the packaged-app check needs.

export const SCHEMA = 'mvl-layout-probe';
export const SCHEMA_VERSION = 1;

// The matrix the catalogue entry asks for: normal and minimum supported widths, the three
// language modes, light and dark, and four zoom levels. Apps must fit a 390 px window
// (AGENTS.md); the documentation site is checked from 320 px.
export const ZOOMS = [100, 125, 150, 200];
export const LANGUAGES = ['en', 'yue', 'bi'];
export const THEMES = ['light', 'dark'];
export const SURFACES = [
  { id: 'manager', kind: 'app', path: 'companion/renderer/manager/index.html', widths: [1280, 390], height: 800 },
  { id: 'docs-app', kind: 'app', path: 'companion/renderer/docs/index.html', widths: [1280, 390], height: 800 },
  { id: 'build-app', kind: 'app', path: 'companion/renderer/build/index.html', widths: [1280, 390], height: 800 },
  { id: 'site-home', kind: 'site', path: 'site/dist/index.html', widths: [1280, 320], height: 800 },
  { id: 'site-features', kind: 'site', path: 'site/dist/features/index.html', widths: [1280, 320], height: 800 },
  { id: 'site-getting-started', kind: 'site', path: 'site/dist/getting-started/index.html', widths: [1280, 320], height: 800 }
];

// A browser zoom of z% on a window W px wide leaves W / (z / 100) CSS pixels of layout width and
// draws each CSS pixel at z / 100 device pixels. That is what is emulated.
export function cssViewport(width, height, zoom) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error('width and height must be positive numbers');
  if (!ZOOMS.includes(zoom)) throw new Error(`zoom must be one of ${ZOOMS.join(', ')}`);
  const scale = zoom / 100;
  return { width: Math.floor(width / scale), height: Math.floor(height / scale), deviceScaleFactor: scale };
}

export function tupleId(t) {
  return `${t.surface}@${t.window}px-${t.zoom}pct-${t.lang}-${t.theme}`;
}

export function buildMatrix({ surfaces = SURFACES, only = null, zooms = ZOOMS, languages = LANGUAGES, themes = THEMES } = {}) {
  const tuples = [];
  for (const s of surfaces) {
    if (only && !only.includes(s.id)) continue;
    for (const window of s.widths) for (const zoom of zooms) for (const lang of languages) for (const theme of themes) {
      const t = { surface: s.id, kind: s.kind, path: s.path, window, windowHeight: s.height, zoom, lang, theme, viewport: cssViewport(window, s.height, zoom) };
      t.id = tupleId(t);
      tuples.push(t);
    }
  }
  return tuples;
}

const area = (r) => Math.max(0, r.width) * Math.max(0, r.height);
export function intersect(a, b) {
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width), bottom = Math.min(a.top + a.height, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

// Two hit targets overlap when their boxes share at least `minSide` px in both directions and
// neither is nested inside the other (a button inside a clickable card is one target, not two).
// A small control drawn wholly inside a larger one (a clear button inside a search field) is an
// embedded control: it is listed apart and does not fail the tuple.
// A control inside a floating bar (an element marked data-layout-floating that is position: fixed
// at that size, such as the phone navigation bar) is drawn over the page on purpose. Its overlap
// with an in-flow control is listed apart only when the browser run actually scrolled that control
// clear of the bar and found it reachable (`scrollsClear`: [[barTargetIndex, contentTargetIndex]...]).
// Two floating controls overlapping each other, or content that cannot be scrolled clear, still fail.
// `targets` is [{ index, label, rect: {left, top, width, height}, ancestors: [index...] }].
export function findOverlaps(targets, { minSide = 2, scrollsClear = [] } = {}) {
  const out = [];
  out.embedded = [];
  out.underFloating = [];
  const clear = new Set(scrollsClear.flatMap(([f, c]) => [`${f}:${c}`, `${c}:${f}`]));
  for (let i = 0; i < targets.length; i += 1) {
    for (let j = i + 1; j < targets.length; j += 1) {
      const a = targets[i], b = targets[j];
      if ((a.ancestors || []).includes(b.index) || (b.ancestors || []).includes(a.index)) continue;
      const box = intersect(a.rect, b.rect);
      if (!box || box.width < minSide || box.height < minSide) continue;
      const smaller = Math.min(area(a.rect), area(b.rect)) || 1;
      if (area(box) >= smaller * 0.99) { out.embedded.push({ a: a.label, b: b.label }); continue; }
      if (clear.has(`${a.index}:${b.index}`)) { out.underFloating.push({ a: a.label, b: b.label }); continue; }
      out.push({ a: a.label, b: b.label, overlap: { width: Math.round(box.width), height: Math.round(box.height) }, shareOfSmaller: Math.round((area(box) / smaller) * 100) / 100 });
    }
  }
  return out;
}

// Clipped text: an element whose own text is wider or taller than its box while overflow hides
// it. An ellipsis is a deliberate, visible clip and is reported apart from a silent cut.
export function classifyClips(items, { tolerance = 1 } = {}) {
  const silent = [], ellipsis = [];
  for (const it of items) {
    const over = it.scrollWidth - it.clientWidth > tolerance || it.scrollHeight - it.clientHeight > tolerance;
    if (!over || !/^(hidden|clip)$/.test(it.overflow)) continue;
    (it.textOverflow === 'ellipsis' ? ellipsis : silent).push({ label: it.label, text: String(it.text || '').slice(0, 80), hiddenPx: { x: Math.max(0, it.scrollWidth - it.clientWidth), y: Math.max(0, it.scrollHeight - it.clientHeight) } });
  }
  return { silent, ellipsis };
}

// Judges one tuple's raw page measurements. A tuple passes only when the page loaded and every
// count that the matrix checks is zero.
export function judge(raw) {
  const overlaps = findOverlaps(raw.targets || [], { scrollsClear: raw.scrollsClear || [] });
  const clips = classifyClips(raw.textBoxes || []);
  const pageOverflowPx = Math.max(0, (raw.doc?.scrollWidth ?? 0) - (raw.doc?.clientWidth ?? 0));
  const counts = {
    pageOverflowPx,
    offscreenElements: (raw.offscreen || []).length,
    clippedText: clips.silent.length,
    ellipsisText: clips.ellipsis.length,
    overlappingTargets: overlaps.length,
    embeddedTargets: overlaps.embedded.length,
    underFloatingTargets: overlaps.underFloating.length,
    runtimeErrors: (raw.errors || []).length
  };
  const pass = raw.loaded === true && counts.pageOverflowPx <= 1 && counts.offscreenElements === 0 && counts.clippedText === 0 && counts.overlappingTargets === 0;
  return { pass, counts, findings: { offscreen: (raw.offscreen || []).slice(0, 20), clippedText: clips.silent.slice(0, 20), ellipsisText: clips.ellipsis.slice(0, 10), overlappingTargets: overlaps.slice(0, 20), embeddedTargets: overlaps.embedded.slice(0, 10), underFloatingTargets: overlaps.underFloating.slice(0, 10), runtimeErrors: (raw.errors || []).slice(0, 10) } };
}

const HEX = /^[a-f0-9]{40}$|^[a-f0-9]{64}$/;
// Checks a whole report before it is written, so a half-filled or invented report fails loudly.
export function validateReport(report) {
  const problems = [];
  if (report?.schema !== SCHEMA || report?.version !== SCHEMA_VERSION) problems.push('schema or version is wrong');
  if (!HEX.test(String(report?.source?.commit || ''))) problems.push('source.commit must be a full commit hash');
  if (typeof report?.source?.dirty !== 'boolean') problems.push('source.dirty must be true or false');
  if (!Number.isFinite(Date.parse(report?.startedAt)) || !Number.isFinite(Date.parse(report?.finishedAt))) problems.push('startedAt and finishedAt must be timestamps');
  if (!report?.browser?.version) problems.push('browser.version is required');
  if (!Array.isArray(report?.tuples) || report.tuples.length === 0) problems.push('tuples must not be empty');
  for (const [i, t] of (report?.tuples || []).entries()) {
    if (!t.id || !t.surface || !t.viewport) problems.push(`tuples[${i}] is missing its id, surface or viewport`);
    if (typeof t.pass !== 'boolean' || !t.counts) problems.push(`tuples[${i}] has no verdict`);
    if (t.loaded === true && !/^[a-f0-9]{64}$/.test(String(t.screenshotSha256 || ''))) problems.push(`tuples[${i}] loaded but has no screenshot hash`);
  }
  if (report?.summary && report.summary.tuples !== (report.tuples || []).length) problems.push('summary.tuples does not match the tuple list');
  return problems;
}

export function summarize(tuples) {
  const s = { tuples: tuples.length, passed: 0, failed: 0, notLoaded: 0, bySurface: {} };
  for (const t of tuples) {
    const b = (s.bySurface[t.surface] ||= { tuples: 0, passed: 0, pageOverflow: 0, offscreen: 0, clippedText: 0, overlappingTargets: 0, runtimeErrors: 0 });
    b.tuples += 1;
    if (!t.loaded) s.notLoaded += 1;
    if (t.pass) { s.passed += 1; b.passed += 1; } else s.failed += 1;
    if (t.counts.pageOverflowPx > 1) b.pageOverflow += 1;
    if (t.counts.offscreenElements) b.offscreen += 1;
    if (t.counts.clippedText) b.clippedText += 1;
    if (t.counts.overlappingTargets) b.overlappingTargets += 1;
    if (t.counts.runtimeErrors) b.runtimeErrors += 1;
  }
  return s;
}

// How overlaps are judged, written into the receipts so a reader can check each exception.
export const RULES = [
  '## How overlapping targets are judged',
  '',
  'Two hit targets overlap when their boxes share at least 2 px in both directions. These cases are listed in the JSON receipts but do not fail a tuple:',
  '',
  '- **Nested:** one target contains the other in the document (a button inside a clickable card is one target).',
  '- **Embedded:** at least 99% of the smaller target lies inside the larger one, such as the clear button inside a search field. The search field is drawn at the full height of its pill so its clear button really is inside it. Listed as `embeddedTargets`.',
  '- **Under a floating bar:** one target is inside an element marked `data-layout-floating` that is `position: fixed` at that window size (the phone navigation bar of each app), and the other is ordinary page content. The probe scrolls that content control\'s own scrolling containers, then the page, by exactly the distance needed, and excuses the pair only if the control is then clear of the bar and is the element actually hit at the middle of its visible part. Every scroll position is restored before the screenshot. Listed as `underFloatingTargets`. Two floating controls overlapping each other, and content that cannot be scrolled clear, still fail.',
  '',
  'A control that an ancestor with clipped overflow hides completely (for example a tab close button scrolled out of a sideways tab strip) is not visible or clickable, so it is not a target. For a partly hidden control the hit test uses the middle of the part that shows, and only that part counts when targets are compared for overlap. Thresholds are the same for every surface.'
];

const cell = (v) => String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
export function renderMarkdown(report) {
  const s = report.summary;
  const lines = [
    '# Layout probe receipts',
    '',
    `Generated by \`node scripts/layout-probe.mjs\` at commit \`${report.source.commit}\`${report.source.dirty ? ' (with uncommitted changes)' : ''}, from ${report.startedAt} to ${report.finishedAt}, in ${report.browser.name} ${report.browser.version}.`,
    '',
    'What this is: each app renderer and the built documentation site, loaded in headless Chromium with the main-process bridges replaced by empty stand-ins, at every width, zoom, language and theme below. It is not a check of the packaged Windows app; that still needs the Windows build. The raw receipts are in `layout-probe.json` beside this file.',
    '',
    `Tuples: **${s.tuples}** — passed ${s.passed}, failed ${s.failed}, did not load ${s.notLoaded}.`,
    '',
    '| Surface | Tuples | Passed | Page overflow | Off-screen elements | Clipped text | Overlapping targets | Runtime errors |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |'
  ];
  for (const [id, b] of Object.entries(s.bySurface)) lines.push(`| ${id} | ${b.tuples} | ${b.passed} | ${b.pageOverflow} | ${b.offscreen} | ${b.clippedText} | ${b.overlappingTargets} | ${b.runtimeErrors} |`);
  lines.push('', 'Columns after "Passed" count tuples with at least one finding of that kind.', '', ...RULES, '', '## Failing tuples', '');
  const failing = report.tuples.filter((t) => !t.pass);
  if (!failing.length) lines.push('None.');
  else {
    lines.push('| Tuple | Overflow px | Off-screen | Clipped | Overlaps | First finding |', '| --- | --- | --- | --- | --- | --- |');
    for (const t of failing) {
      const f = t.findings || {};
      const first = !t.loaded ? `did not load: ${t.error || 'unknown'}`
        : f.clippedText?.[0] ? `clipped: ${f.clippedText[0].label} "${f.clippedText[0].text}"`
        : f.overlappingTargets?.[0] ? `overlap: ${f.overlappingTargets[0].a} / ${f.overlappingTargets[0].b}`
        : f.offscreen?.[0] ? `off-screen: ${f.offscreen[0].label}` : 'page wider than the window';
      lines.push(`| ${cell(t.id)} | ${t.counts.pageOverflowPx} | ${t.counts.offscreenElements} | ${t.counts.clippedText} | ${t.counts.overlappingTargets} | ${cell(first)} |`);
    }
  }
  lines.push('', '## Next safe action', '', 'Fix findings at their source in the renderer or site stylesheets (owned by the screen in question), rerun `node scripts/layout-probe.mjs`, and commit the refreshed receipts in the same change.', '');
  return lines.join('\n');
}
