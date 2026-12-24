// Builds the documentation site's Design canvas page from design/canvases/. Every canvas, its pages
// and its boards come from the canvas's own canvas.json (or the canvas.fragment.json files of a canvas
// made of parts), with titles exactly as written there. A board shows a rendering only when a
// checked-in frames/*.png exists for it; nothing is drawn in its place.
import fs from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// English and Cantonese for wording built from counts, shown by the site's language mode (the same
// markup as the builder's route labels).
const pair = (en, yue) => `<span class="route-label" data-i18n-skip><span class="route-en" lang="en">${en}</span><span class="route-separator" aria-hidden="true"> · </span><span class="route-yue" lang="yue-Hant-HK">${yue}</span></span>`;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

// A folder name such as 03-tools reads as "Tools" when the canvas has no title of its own.
const folderTitle = (name) => { const t = name.replace(/^\d+-/, '').replace(/-/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

// The rendering for a board: frames/<Board>.png, then frames/<Board>-light.png, then the first
// frames/<Board>-*.png in name order. Returns null when the canvas has none for that board.
function frameFor(framesDir, frameNames, file) {
  const base = path.basename(file).replace(/\.dc\.html$/, '');
  const pick = frameNames.includes(base + '.png') ? base + '.png'
    : frameNames.includes(base + '-light.png') ? base + '-light.png'
      : frameNames.filter((n) => n.startsWith(base + '-') && n.endsWith('.png')).sort()[0];
  return pick ? path.join(framesDir, pick) : null;
}

// Reads every canvas. Board paths are relative to design/canvases/.
export function loadCanvases(root) {
  const out = [];
  for (const dir of fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
    const abs = path.join(root, dir);
    const parts = [];
    let title = folderTitle(dir);
    const main = path.join(abs, 'canvas.json');
    if (fs.existsSync(main)) {
      const j = JSON.parse(fs.readFileSync(main, 'utf8'));
      if (j.title) title = j.title;
      parts.push({ j, base: dir });
    } else {
      for (const sub of fs.readdirSync(abs, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
        const frag = path.join(abs, sub, 'canvas.fragment.json');
        if (fs.existsSync(frag)) parts.push({ j: JSON.parse(fs.readFileSync(frag, 'utf8')), base: null });
      }
    }
    if (!parts.length) continue;
    const framesDir = path.join(abs, 'frames');
    const frameNames = fs.existsSync(framesDir) ? fs.readdirSync(framesDir) : [];
    const pages = [];
    for (const { j, base } of parts) {
      const keys = Array.isArray(j.order) ? j.order.filter((k) => j.boards[k]).concat(Object.keys(j.boards).filter((k) => !j.order.includes(k))) : Object.keys(j.boards || {});
      for (const p of j.pages || []) {
        const boards = keys.filter((k) => j.boards[k].page === p.id).map((k) => {
          const file = base ? `${base}/${k}` : k;
          const frame = frameFor(framesDir, frameNames, file);
          return { file, title: j.boards[k].title || path.basename(k), w: j.boards[k].w, h: j.boards[k].h, frame };
        });
        if (boards.length) pages.push({ id: p.id, name: p.name, boards });
      }
    }
    out.push({ dir, title, pages, boards: pages.reduce((n, p) => n + p.boards.length, 0) });
  }
  return out;
}

// The page body. `copyFrame(absPath, servedPath)` is called for every rendering that is shown.
export function canvasPage(root, links, copyFrame, hosted = new Map()) {
  const canvases = loadCanvases(root).reverse(); // newest design first
  const total = canvases.reduce((n, c) => n + c.boards, 0);
  const tree = `${links.repo}/tree/main/design/canvases`;
  const chips = [`<button type="button" class="chip" data-canvas-filter="all" aria-pressed="true">All <span class="count">${total}</span></button>`]
    .concat(canvases.map((c) => `<button type="button" class="chip" data-canvas-filter="${esc(c.dir)}" aria-pressed="false">${esc(c.title)} <span class="count">${c.boards}</span></button>`)).join('');
  let i = 0;
  const sections = canvases.map((c) => {
    const id = 'canvas-' + slug(c.dir);
    const shown = c.pages.reduce((n, p) => n + p.boards.filter((b) => b.frame).length, 0);
    const pages = c.pages.map((p, pi) => {
      const cards = p.boards.map((b) => {
        const live = hosted.get(b.file);
        const href = live ? live.href : `${links.repo}/blob/main/design/canvases/${b.file.split('/').map(encodeURIComponent).join('/')}`;
        let pic = `<p class="cv-none">No checked-in rendering for this board. Open the board file to see it.</p>`;
        if (live) {
          // The actual board, drawn live on this site and shrunk to fit the card. It takes no clicks here;
          // the title opens it full size.
          pic = `<iframe class="cv-live" src="${esc(live.href)}#preview" title="Live design: ${esc(b.title)}" loading="lazy" tabindex="-1" aria-hidden="true" style="--cv-w:${live.w}px;--cv-h:${live.h}px" width="${live.w}" height="${live.h}"></iframe>`;
        } else if (b.frame) {
          const served = `assets/canvas-frames/${c.dir}/${path.basename(b.frame)}`;
          copyFrame(b.frame, served);
          const size = pngSize(b.frame) || { width: b.w || 1440, height: b.h || 960 };
          pic = `<img src="${served}" width="${size.width}" height="${size.height}" loading="lazy" decoding="async" alt="Rendering of the board ${esc(b.title)}, from the checked-in file ${esc(path.basename(b.frame))}.">`;
        }
        return `<li class="cv-card glass-card arrive" style="--i:${(i++) % 12}"><div class="cv-pic${b.frame || live ? '' : ' empty'}${live ? ' hosted' : ''}">${pic}</div><div class="cv-text"><a class="cv-title" href="${esc(href)}">${esc(b.title)}</a><span class="cv-file">${esc(b.file)}</span>${live ? `<span class="cv-livebadge">Live design on this site</span>` : ''}</div></li>`;
      }).join('');
      const pid = `${id}-page-${pi + 1}`;
      return `<section class="cv-page" aria-labelledby="${pid}"><h3 id="${pid}">${esc(p.name)} <span class="cv-count">${pair(`${p.boards.length} board${p.boards.length === 1 ? '' : 's'}`, `${p.boards.length} 塊設計板`)}</span></h3><ul class="cv-grid">${cards}</ul></section>`;
    }).join('');
    return `<section class="cv-canvas" data-canvas="${esc(c.dir)}" aria-labelledby="${id}"><div class="cv-head"><h2 id="${id}">${esc(c.title)}</h2><p class="cv-meta"><code>design/canvases/${esc(c.dir)}</code> · ${pair(`${c.pages.length} page${c.pages.length === 1 ? '' : 's'} · ${c.boards} board${c.boards === 1 ? '' : 's'} · ${shown ? `${shown} with a checked-in rendering` : 'no checked-in renderings'}`, `${c.pages.length} 頁 · ${c.boards} 塊設計板 · ${shown ? `${shown} 塊有渲染圖` : '冇渲染圖'}`)}</p></div>${pages}</section>`;
  }).join('');
  return `<header class="page-head cv-hero arrive">
<p class="eyebrow">Design</p>
<h1 id="design-canvas">The design canvas</h1>
<p class="lede">${pair(`Every screen is designed on a board before it is built. ${canvases.length} canvases and ${total} boards, newest first. Titles come from each canvas's own file, and each title opens the board file on GitHub.`, `每個畫面整之前都會先喺設計板度設計。${canvases.length} 塊畫布、${total} 塊設計板，最新嘅排最先。標題嚟自每塊畫布自己嘅檔案，撳標題就會喺 GitHub 打開設計板檔案。`)}</p>
<p class="cv-actions"><a class="m3-btn filled" href="${esc(tree)}">Browse the boards on GitHub</a><a class="m3-btn outlined" href="${esc(links.repo)}/blob/main/design/canvases/10-soft-glass/HANDOFF.md">Read the soft glass handoff</a></p>
</header>
<div class="cv-filter" role="group" aria-label="Show one canvas">${chips}</div>
<p class="cv-note" role="note">These are design boards, not screenshots of the built apps. Boards marked Live design are drawn on this site from their board files; elsewhere a picture appears only where the repository has a checked-in rendering of that board; the built screens have not yet been compared with these boards.</p>
<p class="cv-status" role="status" aria-live="polite"></p>
${sections}${hosted.size ? '\n<script src="assets/design-previews.js" defer></script>' : ''}`;
}
