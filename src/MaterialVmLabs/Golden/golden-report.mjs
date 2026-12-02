#!/usr/bin/env node
// Makes the full report of one golden image build, and the public download page for all of them.
//
//   site <outdir> --meta meta.json --logs <dir>     the full report: details, timeline, every log, problems
//   page <outdir> --builds builds.json              the public download page (no logs, no personal wording)
//
// The full report is only ever published encrypted to the owner's key. Any secret named in GOLDEN_REDACT
// (newline separated, set by the workflow) is removed from every log first. A personal vocabulary in
// GOLDEN_VOCABULARY (base64 of gzip of the JSON) changes the report's own words, never a log, a command,
// a path or a number, and never the public page.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMES = { configmgr: 'Configuration Manager image', exchange: 'Exchange Server image', test: 'Test image' };
const INSIDE = {
  configmgr: 'Windows Server 2025 evaluation with Desktop Experience, SQL Server 2022 Developer prepared as an image, the Windows ADK with its WinPE add-on, and the Configuration Manager media with its prerequisite files.',
  exchange: 'Windows Server 2025 evaluation with Desktop Experience and every Windows update, the Windows features and runtimes Exchange needs, and the Exchange media.',
  test: 'Seeded bytes that prove the whole path: build, encrypt, publish, download, decrypt.',
};
export const human = (bytes) => (bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : bytes >= 1e6 ? (bytes / 1e6).toFixed(1) + ' MB' : bytes + ' bytes');
export const when = (iso) => { const d = new Date(iso); return isNaN(d) ? String(iso ?? '') : d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; };
export const minutes = (seconds) => (seconds < 90 ? Math.round(seconds) + ' s' : seconds < 5400 ? Math.round(seconds / 60) + ' min' : Math.floor(seconds / 3600) + ' h ' + Math.round((seconds % 3600) / 60) + ' min');

export function redact(text, secrets) {
  let out = text;
  for (const s of secrets) if (s && s.length >= 3) out = out.split(s).join('[removed]');
  return out;
}
// A vocabulary too big for one repository secret is split over GOLDEN_VOCABULARY_1, _2, ... in order.
export function joinVocabulary(env) {
  let all = env.GOLDEN_VOCABULARY || '';
  for (let i = 1; i <= 8 && env['GOLDEN_VOCABULARY_' + i]; i++) all += env['GOLDEN_VOCABULARY_' + i];
  return all;
}
export function loadVocabulary(packed) {
  if (!packed) return [];
  let j;
  try { j = JSON.parse(gunzipSync(Buffer.from(packed, 'base64')).toString('utf8')); } catch { return []; }
  const raw = Array.isArray(j.entries) ? j.entries : Array.isArray(j) ? j : Object.entries(j.entries || j.replacements || j.words || {}).map(([from, to]) => ({ from, to }));
  return raw.map((e) => [String(e.from ?? e.match ?? e.term ?? e.original ?? ''), String(e.to ?? e.replace ?? e.replacement ?? e.alias ?? '')])
    .filter(([a, b]) => a && b && a.length <= 120 && b.length <= 120).sort((a, b) => b[0].length - a[0].length);
}
// One pass over the words, longest first, so a replacement is never replaced again.
export function applyVocabulary(text, vocabulary) {
  if (!vocabulary.length) return text;
  const map = new Map(vocabulary.map(([a, b]) => [a.toLowerCase(), b]));
  const rx = new RegExp('(?<![\\p{L}\\p{N}])(' + vocabulary.map(([a]) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![\\p{L}\\p{N}])', 'giu');
  return text.replace(rx, (m) => map.get(m.toLowerCase()) ?? m);
}

const GOLDEN = /GOLDEN (\d\d):(\d\d):(\d\d) (.*)$/;
export function parseMarks(log) {
  const out = []; let day = 0, last = -1;
  for (const line of log.split(/\r?\n/)) {
    const m = GOLDEN.exec(line); if (!m) continue;
    let t = +m[1] * 3600 + +m[2] * 60 + +m[3];
    if (last - t > 43200) day += 86400; // past midnight
    last = t; out.push({ t: t + day, clock: `${m[1]}:${m[2]}:${m[3]}`, text: m[4] });
  }
  return out;
}
export function findProblems(meta, logs) {
  const out = [];
  if (meta.conclusion !== 'success') out.push({ title: 'The build failed', text: meta.reason || 'The reason is at the end of the log.', bad: true });
  for (const [name, text] of Object.entries(logs)) {
    const seen = new Set();
    for (const line of text.split(/\r?\n/)) {
      if (!/GOLDEN-FAILED|##\[error\]|::error::|trying again|timed out|did not finish|exited with [1-9]/i.test(line) || /^\s*(echo|if|for)\b|##\[group\]|\becho "|\$GITHUB|\[36;1m/.test(line)) continue;
      const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim().slice(0, 400);
      if (seen.has(clean) || seen.size >= 50) continue;
      seen.add(clean); out.push({ title: `In ${name}`, text: clean, bad: /FAILED|error/i.test(clean) });
    }
  }
  return out;
}

const FACE = "'Roboto Flex','Segoe UI Variable Text','Segoe UI',system-ui,sans-serif", MONO = "'Roboto Mono','Cascadia Mono',Consolas,monospace";
const CSS = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#101418;color:#e1e6ec;font:16px/25px ${FACE}}main{max-width:1160px;margin:0 auto;padding:32px 24px 56px;display:flex;flex-direction:column;gap:24px}
h1{margin:0;font-size:clamp(34px,4.4vw,56px);line-height:1.05;font-weight:820;letter-spacing:-.03em}h2{margin:0 0 12px;font-size:21px}p{margin:0 0 10px}a{color:#9ecaff}.eyebrow{font-weight:700;font-size:14px;color:#9ecaff;margin:0 0 6px}
.head{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-end;justify-content:space-between}.state{border-radius:18px;padding:12px 18px;font-weight:750;background:#14532d;color:#c6f6d5}.state.bad{background:#7f1d1d;color:#ffe1de}
.tabs{display:flex;flex-wrap:wrap;gap:8px}.tabs button{min-height:52px;border:0;padding:0 26px;border-radius:26px;background:#1f2730;color:#e1e6ec;font:750 16px ${FACE};cursor:pointer;transition:border-radius .25s}.tabs button[aria-selected=true]{background:#9ecaff;color:#0b2036;border-radius:16px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:16px}.card{background:#1a2027;border-radius:28px;padding:28px;min-width:0}.card.bad{background:#3a1f22}.mono{font:13px/20px ${MONO};overflow-wrap:anywhere}
.row{display:grid;grid-template-columns:minmax(130px,240px) 1fr 84px;gap:16px;align-items:center;margin-bottom:12px}.track{background:#29323c;border-radius:12px;height:24px;overflow:hidden}.bar{display:block;height:100%;background:#9ecaff;border-radius:12px;transform-origin:left;animation:grow .9s cubic-bezier(.05,.7,.1,1) both}.num{text-align:right;font-variant-numeric:tabular-nums}
.bar-top{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-end;justify-content:space-between;margin-bottom:12px}label{display:flex;flex-direction:column;gap:6px;font-size:14px}input,select{min-height:48px;border-radius:24px;border:0;padding:0 20px;background:#29323c;color:#fff;font:16px ${FACE};max-width:100%}
pre{margin:0;background:#0a0d10;border-radius:24px;padding:20px;max-height:60vh;overflow:auto;font:14px/23px ${MONO};white-space:pre-wrap;overflow-wrap:anywhere}section[hidden]{display:none}section{animation:rise .45s cubic-bezier(.05,.7,.1,1) both}
button:focus-visible,input:focus-visible,select:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid #fff;outline-offset:2px}img{max-width:100%;border-radius:24px}
@keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}@keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}@media (max-width:600px){.row{grid-template-columns:1fr 72px}.track{grid-column:1/-1;grid-row:2}}`;

export function renderReport(meta, logs, vocabulary, pictures = []) {
  const v = (s) => esc(applyVocabulary(s, vocabulary)); // the report's own words only
  const good = meta.conclusion === 'success', problems = findProblems(meta, logs);
  const steps = (meta.steps || []).map((s) => ({ name: s.name, seconds: Math.max(0, (Date.parse(s.end) - Date.parse(s.start)) / 1000) })).filter((s) => s.seconds >= 1);
  const marks = parseMarks(Object.values(logs).join('\n'));
  const inner = marks.slice(0, -1).map((m, i) => ({ name: m.text, seconds: marks[i + 1].t - m.t })).filter((s) => s.seconds >= 20);
  const bars = (rows, technical) => { const max = Math.max(1, ...rows.map((r) => r.seconds)); return rows.map((r, i) => `<div class="row"><span>${technical ? esc(r.name) : v(r.name)}</span><span class="track"><span class="bar" style="width:${(100 * r.seconds / max).toFixed(1)}%;animation-delay:${i * 50}ms"></span></span><span class="num">${minutes(r.seconds)}</span></div>`).join(''); };
  const total = (Date.parse(meta.finishedUtc) - Date.parse(meta.startedUtc)) / 1000;
  const tab = (id, label, on) => `<button type="button" role="tab" id="t-${id}" aria-controls="s-${id}" aria-selected="${on}">${v(label)}</button>`;
  const names = Object.keys(logs);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${v(NAMES[meta.kind] || meta.kind)}</title><style>${CSS}</style></head><body><main>
<header class="head"><div><p class="eyebrow">${v('Build report')}</p><h1>${v(NAMES[meta.kind] || meta.kind)}</h1></div><span class="state${good ? '' : ' bad'}">${good ? v('Built') : v('Failed')}, ${minutes(total)}</span></header>
<div class="tabs" role="tablist" aria-label="${v('Report')}">${tab('overview', 'Overview', true)}${tab('timeline', 'Timeline', false)}${tab('logs', 'Logs', false)}${tab('problems', `Problems (${problems.length})`, false)}</div>
<section id="s-overview" role="tabpanel" aria-labelledby="t-overview"><div class="grid">
${good ? '' : `<div class="card bad"><h2>${v('Why it stopped')}</h2><p>${esc(meta.reason || '')}</p></div>`}
<div class="card"><h2>${v('What is inside')}</h2><p>${v(INSIDE[meta.kind] || '')}</p></div>
<div class="card"><h2>${v('When')}</h2><p>${esc(when(meta.startedUtc))} ${v('to')} ${esc(when(meta.finishedUtc))}</p></div>
<div class="card"><h2>${v('Sizes')}</h2>${meta.image ? `<p>${v('Disk')}: ${human(meta.image.bytes)}. ${v('Encrypted parts')}: ${esc(meta.image.parts)}, ${human(meta.image.encryptedBytes)}.</p>` : `<p>${v('No image was published.')}</p>`}</div>
<div class="card"><h2>${v('Proof')}</h2>${meta.image && meta.image.sha256 ? `<p class="mono">${esc(meta.image.sha256)}</p><p>${v('SHA-256 of the disk, recorded before it was encrypted.')}</p>` : ''}<p><a href="${esc(meta.runUrl)}">${v('Build run')} ${esc(meta.runId)}</a></p><p class="mono">${v('Key')} ${esc(meta.keyId || '')}<br>${v('Builder commit')} ${esc(meta.commit || '')}</p></div>
</div>${pictures.map((p) => `<div class="card" style="margin-top:16px"><h2>${v('Last screen of the machine')}</h2><img alt="${v('Screenshot of the virtual machine when it stopped')}" src="${esc(p)}"></div>`).join('')}</section>
<section id="s-timeline" role="tabpanel" aria-labelledby="t-timeline" hidden><div class="card"><h2>${v('Steps on the runner')}</h2>${bars(steps, false) || `<p>${v('No step times were recorded.')}</p>`}</div><div class="card" style="margin-top:16px"><h2>${v('Inside the machine')}</h2>${bars(inner, true) || `<p>${v('The machine reported nothing.')}</p>`}</div></section>
<section id="s-logs" role="tabpanel" aria-labelledby="t-logs" hidden><div class="card"><div class="bar-top"><label>${v('Log')}<select id="which">${names.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select></label><label>${v('Find')}<input id="find" type="search" autocomplete="off"></label></div><p id="found" role="status"></p><pre id="log" tabindex="0"></pre><p style="margin-top:12px">${names.map((n) => `<a href="logs/${encodeURIComponent(n)}">${esc(n)}</a>`).join(' · ')}</p></div></section>
<section id="s-problems" role="tabpanel" aria-labelledby="t-problems" hidden><div class="grid">${problems.length ? problems.map((p) => `<div class="card${p.bad ? ' bad' : ''}"><h2>${v(p.title)}</h2><p class="mono">${esc(p.text)}</p></div>`).join('') : `<div class="card"><h2>${v('This build had no problems')}</h2><p>${v('Every step ended normally and nothing was retried.')}</p></div>`}</div></section>
</main><script>var L=${JSON.stringify(Object.values(logs)).replace(/</g, '\\u003c')};var tabs=[].slice.call(document.querySelectorAll('[role=tab]'));function show(t){tabs.forEach(function(x){var on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on;});}
tabs.forEach(function(t,i){t.onclick=function(){show(t)};t.onkeydown=function(e){var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){var n=tabs[(i+d+tabs.length)%tabs.length];show(n);n.focus();}};});
var w=document.getElementById('which'),f=document.getElementById('find'),o=document.getElementById('log'),c=document.getElementById('found');function draw(){var all=(L[w.value]||'').split('\\n'),q=f.value.toLowerCase(),hit=all.filter(function(l){return !q||l.toLowerCase().indexOf(q)>=0});o.textContent=hit.join('\\n');c.textContent=hit.length+' / '+all.length;}w.onchange=f.oninput=draw;show(tabs[0]);draw();</script></body></html>`;
}

export function renderPage(data) {
  const card = (b) => `<article class="card"><div class="head"><h2>${esc(NAMES[b.kind] || b.kind)}</h2><span class="state${b.conclusion === 'success' ? '' : ' bad'}">${b.conclusion === 'success' ? 'Built and checked' : 'Last build failed'}</span></div><p>${esc(INSIDE[b.kind] || '')}</p>
${b.image ? `<dl><dt>Built</dt><dd>${esc(when(b.finishedUtc))}</dd><dt>Build time</dt><dd>${minutes((Date.parse(b.finishedUtc) - Date.parse(b.startedUtc)) / 1000)}</dd><dt>Download</dt><dd>${esc(b.image.parts)} encrypted parts, ${human(b.image.encryptedBytes)}</dd><dt>Opens to</dt><dd>${human(b.image.bytes)}</dd><dt>Disk SHA-256</dt><dd class="mono">${esc(b.image.sha256)}</dd><dt>Key</dt><dd class="mono">${esc(b.keyId || '')}</dd></dl>` : '<p>There is nothing to download from this build.</p>'}
${(b.files || []).length ? `<details><summary>All files in this build</summary><div class="files">${b.files.map((f) => `<div><a href="${esc(f.url)}" download>${esc(f.name)}</a><span>${human(f.size)}</span></div>`).join('')}</div></details>` : ''}<p class="go">${b.releaseUrl ? `<a class="btn" href="${esc(b.releaseUrl)}">Open the download</a> ` : ''}<a class="btn soft" href="${esc(b.runUrl)}">See the build run</a></p>${b.lastFailed ? `<p>A newer build failed. <a href="${esc(b.lastFailed)}">See why</a>. The image above is the last good one.</p>` : ''}</article>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Golden images</title><meta name="description" content="Encrypted lab images to download and open with Material VM Labs."><style>${CSS}
body{background:#121115;color:#e9e3ec}.hero{background:#2a2140;border-radius:48px;padding:clamp(28px,5vw,56px)}.hero{display:flex;flex-wrap:wrap;gap:32px;align-items:center}.hero>div{flex:1 1 440px;min-width:0}.hero svg{flex:0 1 240px;max-width:100%;animation:float 7s ease-in-out infinite}.hero .arc{stroke-dasharray:620;animation:sweep 1.6s cubic-bezier(.2,0,0,1) both}.card{animation:rise .6s cubic-bezier(.05,.7,.1,1) both}.go,.cta{display:flex;flex-wrap:wrap;gap:12px;margin:18px 0 0}.head{margin-bottom:16px}.hero h1{margin:0 0 16px;font-size:clamp(40px,7vw,80px)}.steps{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px}.steps button{min-height:52px;border:0;padding:0 24px;border-radius:26px;background:#d9cdf5;color:#1f1633;font:700 16px ${FACE};cursor:pointer;transition:border-radius .25s}.steps button[aria-pressed=true]{background:#3d2a73;color:#fff;border-radius:16px}.step b{display:block;font-size:24px;line-height:32px;margin-bottom:8px}@keyframes float{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-12px) rotate(-1deg)}}@keyframes sweep{from{stroke-dashoffset:620}to{stroke-dashoffset:0}}.hero p{font-size:18px;line-height:28px;max-width:52ch}.eyebrow,a{color:#cfbcff}.card{background:#1d1b21;border-radius:36px}.card h2{font-size:26px;margin:0}dl{display:grid;grid-template-columns:max-content 1fr;gap:10px 20px;margin:16px 0}dt{color:#b9b0c4}dd{margin:0;min-width:0}
details{background:#26232b;border-radius:24px;padding:4px 20px;margin:12px 0}summary{min-height:48px;display:flex;align-items:center;cursor:pointer;font-weight:700}.files{max-height:240px;overflow:auto;padding-bottom:12px}.files div{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-top:1px solid #3a3542;font:13px/20px ${MONO}}
.btn{display:inline-flex;align-items:center;min-height:52px;padding:0 26px;border-radius:26px;background:#cfbcff;color:#22124a;font-weight:750;text-decoration:none;transition:border-radius .25s}.btn:hover{border-radius:16px}.btn.soft{background:#35303d;color:#efe8ff}.how{background:#efe8ff;color:#1f1633;border-radius:48px;padding:clamp(28px,4vw,40px)}.how h2{font-size:32px}.how li{margin:0 0 12px;max-width:66ch}</style></head><body><main>
<header class="hero"><div><p class="eyebrow">Material VM Labs</p><h1>Golden images</h1><p>Windows Server machines with the slow part already done. Built on a public runner, encrypted to one PC's key, and opened by the Material VM Labs app on that PC.</p><p class="cta"><a class="btn" href="#images">See the images</a> <a class="btn soft" href="#open">How to open one</a></p></div><svg width="240" height="240" viewBox="0 0 240 240" role="img" aria-label="A disk with a key in its centre"><circle cx="120" cy="120" r="112" fill="#3a2f58"/><circle class="arc" cx="120" cy="120" r="98" fill="none" stroke="#cfbcff" stroke-width="14" stroke-linecap="round"/><circle cx="120" cy="120" r="54" fill="#1b1727"/><path d="M104 112a16 16 0 1 1 22 15l26 26-10 10-8-8-7 7-9-9 5-6-5-5a16 16 0 0 1-14-30z" fill="#cfbcff"/></svg></header>
<section id="images" class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,460px),1fr))">${(data.builds || []).map(card).join('') || '<article class="card"><h2>No image yet</h2><p>Nothing has been built here so far.</p></article>'}</section>
<section id="open" class="how"><h2>Opening an image</h2><div class="steps" role="group" aria-label="Steps"><button type="button" aria-pressed="true">1. Download</button><button type="button" aria-pressed="false">2. Choose the folder</button><button type="button" aria-pressed="false">3. Decrypt</button></div><div aria-live="polite"><p class="step"><b>Put every part in one folder</b>Download every part and the JSON files. The app can also download them for you and check each part.</p><p class="step"><b>Open Material VM Labs on the PC with the key</b>On the Media page choose Open downloaded files and pick that folder. Nothing is uploaded.</p><p class="step"><b>The app opens it and checks it</b>Every part is authenticated as it is decrypted, and the finished disk must match the size and SHA-256 its build recorded.</p></div><p>Only the PC with the private key can open these files. The runner that built them cannot, and neither can anyone who downloads them.</p></section>
</main><script>(function(){var b=[].slice.call(document.querySelectorAll('.steps button')),s=[].slice.call(document.querySelectorAll('.step'));function go(n){b.forEach(function(x,i){x.setAttribute('aria-pressed',i===n);s[i].hidden=i!==n;});}b.forEach(function(x,i){x.onclick=function(){go(i)};});go(0);})();</script></body></html>`;
}

// Public metadata comes from workflow steps and generated image metadata, never guest diagnostics.
export function makeMeta(jobs, { env, imageDir, ownerPem }) {
  const job = (jobs.jobs || []).find((j) => /(?:^| \/ )build$/.test(j.name)) || (jobs.jobs || [])[0] || { steps: [] };
  const steps = (job.steps || []).filter((s) => s.completed_at && s.conclusion !== 'skipped').map((s) => ({ name: s.name, start: s.started_at, end: s.completed_at, conclusion: s.conclusion }));
  const failed = steps.find((s) => s.conclusion === 'failure');
  const conclusion = env.JOB_STATUS === 'success' ? 'success' : 'failure';
  let image = null;
  if (conclusion === 'success' && existsSync(path.join(imageDir, 'golden.manifest.json'))) {
    const files = readdirSync(imageDir).filter((f) => /^golden\.part\./.test(f));
    const file = ['golden.image.json', 'golden.test.json'].map((f) => path.join(imageDir, f)).find(existsSync);
    const info = file ? JSON.parse(readFileSync(file, 'utf8')) : {};
    image = { bytes: info.bytes || 0, sha256: info.sha256 || '', parts: files.length, encryptedBytes: files.reduce((n, f) => n + statSync(path.join(imageDir, f)).size, 0) };
  }
  const keyId = ownerPem ? createHash('sha256').update(ownerPem.trim()).digest('hex').slice(0, 16) : '';
  return { version: 1, kind: env.KIND, conclusion, reason: conclusion === 'success' ? '' : (failed ? `The step "${failed.name}" failed.` : 'The build was stopped.'), runId: Number(env.GITHUB_RUN_ID), runUrl: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
    commit: env.GITHUB_SHA, keyId, startedUtc: job.started_at, finishedUtc: new Date().toISOString(), steps, image };
}
// The newest release of each kind, and a failed run when it is newer than that.
export function collectBuilds(releases, runs, readJson) {
  const out = [];
  for (const kind of ['configmgr', 'exchange']) {
    const rel = releases.filter((r) => !r.draft && !r.prerelease && new RegExp(`^golden-${kind}-\\d+$`).test(r.tag_name)).sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)))[0];
    const publishTitle = new RegExp(`^Golden image ${kind}(?: \\[([a-f0-9]{32})\\])?$`);
    const last = runs.filter((r) => publishTitle.test(r.display_title) && r.status === 'completed').sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    let good = null;
    const asset = rel && rel.assets.find((x) => x.name === 'build.json');
    if (asset) { try { good = readJson(asset); } catch { good = null; } }
    if (good) out.push({ ...good, steps: undefined, releaseUrl: rel.html_url, files: rel.assets.map((x) => ({ name: x.name, size: x.size, url: x.browser_download_url })).sort((a, b) => a.name.localeCompare(b.name)), lastFailed: last && last.conclusion === 'failure' && last.created_at > rel.published_at ? last.html_url : '' });
    else if (last && last.conclusion === 'failure') out.push({ kind, conclusion: 'failure', runUrl: last.html_url });
  }
  return { builds: out };
}

function arg(name) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined; }
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [cmd, out] = process.argv.slice(2);
  if (cmd === 'site' && out) {
    const meta = JSON.parse(readFileSync(arg('meta'), 'utf8')), dir = arg('logs');
    const secrets = (process.env.GOLDEN_REDACT || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const logs = {}, pictures = [];
    mkdirSync(path.join(out, 'logs'), { recursive: true });
    for (const f of readdirSync(dir).sort()) {
      if (/\.png$/i.test(f)) { copyFileSync(path.join(dir, f), path.join(out, f)); pictures.push(f); continue; }
      if (!/\.(log|txt)$/i.test(f)) continue;
      logs[f] = redact(readFileSync(path.join(dir, f), 'utf8').replace(/\r/g, ''), secrets);
      writeFileSync(path.join(out, 'logs', f), logs[f]);
    }
    // Guest text is added only to the report directory, which is packaged and then encrypted.
    const failedMark = meta.conclusion === 'failure'
      ? parseMarks(logs['machine.log'] || '').find(({ text }) => text.startsWith('GOLDEN-FAILED '))
      : undefined;
    meta.reason = failedMark ? failedMark.text.slice('GOLDEN-FAILED '.length) : redact(meta.reason || '', secrets);
    writeFileSync(path.join(out, 'report.json'), JSON.stringify(meta, null, 2));
    writeFileSync(path.join(out, 'index.html'), renderReport(meta, logs, loadVocabulary(joinVocabulary(process.env)), pictures));
    console.log(`report: ${Object.keys(logs).length} logs, ${findProblems(meta, logs).length} problems`);
  } else if (cmd === 'meta' && out) {
    const pem = arg('owner');
    writeFileSync(out, JSON.stringify(makeMeta(JSON.parse(readFileSync(arg('jobs'), 'utf8')), { env: process.env, imageDir: arg('image'), ownerPem: pem && existsSync(pem) ? readFileSync(pem, 'utf8') : '' }), null, 2));
  } else if (cmd === 'builds' && out) {
    const gh = (...a) => execFileSync('gh', a, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const repo = process.env.GITHUB_REPOSITORY;
    const releases = JSON.parse(gh('api', `repos/${repo}/releases?per_page=100`));
    const runs = JSON.parse(gh('api', `repos/${repo}/actions/workflows/golden-image.yml/runs?per_page=100`)).workflow_runs;
    writeFileSync(out, JSON.stringify(collectBuilds(releases, runs, (a) => JSON.parse(gh('api', '-H', 'Accept: application/octet-stream', `repos/${repo}/releases/assets/${a.id}`))), null, 2));
  } else if (cmd === 'page' && out) {
    mkdirSync(out, { recursive: true });
    writeFileSync(path.join(out, 'index.html'), renderPage(JSON.parse(readFileSync(arg('builds'), 'utf8'))));
    writeFileSync(path.join(out, '.nojekyll'), '');
    console.log('page written');
  } else { console.error('usage: golden-report.mjs site <out> --meta meta.json --logs dir | page <out> --builds builds.json'); process.exit(2); }
}
