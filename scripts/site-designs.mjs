// Hosts design boards on the documentation site itself. A canvas whose canvas.json says
// "hosted": true gets one page per board at designs/<canvas>/<Board>.html, drawn live in the browser
// from the board file by assets/design-board.js. Nothing is a screenshot, and nothing links away to
// another site to see the design. Fonts come from the site's own copies, never from a font service.
import fs from 'node:fs';
import path from 'node:path';
import { loadCanvases } from './site-canvases.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Splits a board file into its styles (from <helmet>), its template (the rest of <x-dc>), its logic
// script and the script's props. Links to a font service are dropped.
export function readHostedBoard(file) {
  const src = fs.readFileSync(file, 'utf8');
  const dc = /<x-dc>([\s\S]*?)<\/x-dc>/.exec(src);
  if (!dc) throw new Error(`${path.basename(file)} has no <x-dc> block`);
  const helmet = /<helmet>([\s\S]*?)<\/helmet>/.exec(dc[1]);
  const head = (helmet ? helmet[1] : '').replace(/<link\b[^>]*href="https?:\/\/[^"]*"[^>]*>\s*/g, '');
  const template = dc[1].replace(/<helmet>[\s\S]*?<\/helmet>/, '').trim();
  const script = /<script type="text\/x-dc" data-dc-script(?: data-props='([^']*)')?>([\s\S]*?)<\/script>/.exec(src);
  if (/<\/script/i.test(template)) throw new Error(`${path.basename(file)} has a script inside its template`);
  const title = (/<title>([\s\S]*?)<\/title>/.exec(src) || [])[1] || path.basename(file, '.dc.html');
  return { head, template, logic: script ? script[2] : '', props: script && script[1] ? script[1] : '{}', title };
}

const pageName = (file) => path.basename(file).replace(/\.dc\.html$/, '') + '.html';

// Every hosted board, in canvas page order: { dir, file, title, page, href }.
export function hostedBoards(root) {
  const out = [];
  for (const c of loadCanvases(root)) {
    const main = path.join(root, c.dir, 'canvas.json');
    if (!fs.existsSync(main) || JSON.parse(fs.readFileSync(main, 'utf8')).hosted !== true) continue;
    for (const p of c.pages) for (const b of p.boards) out.push({ dir: c.dir, canvas: c.title, file: b.file, title: b.title, page: p.name, w: b.w || 1440, h: b.h || 960, href: `designs/${c.dir}/${pageName(b.file)}` });
  }
  return out;
}

function boardHtml(root, board, all, version) {
  const b = readHostedBoard(path.join(root, board.file));
  const siblings = all.filter((x) => x.dir === board.dir);
  const at = siblings.indexOf(board);
  const prev = siblings[at - 1], next = siblings[at + 1];
  const nav = siblings.map((x) => `<a class="dh-page${x === board ? ' on' : ''}" href="${esc(pageName(x.file))}"${x === board ? ' aria-current="page"' : ''}>${esc(x.page)}</a>`).join('');
  // Links between boards of the same canvas point at the hosted pages.
  const template = b.template.replace(/href="([A-Za-z0-9_-]+)\.dc\.html"/g, (m, n) => `href="${esc(n)}.html"`);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(board.title)} · ${esc(board.canvas)} · Material VM Labs</title>
<meta name="description" content="The live design board ${esc(board.title)}, drawn from design/${esc(board.file)}.">
<style>
@font-face { font-family: 'Roboto Flex'; src: url('../../shared/fonts/RobotoFlex-latin.woff2') format('woff2'); font-weight: 100 1000; font-display: swap; }
@font-face { font-family: 'Roboto Mono'; src: url('../../shared/fonts/RobotoMono-400-latin.woff2') format('woff2'); font-weight: 400; font-display: swap; }
@font-face { font-family: 'Roboto Mono'; src: url('../../shared/fonts/RobotoMono-500-latin.woff2') format('woff2'); font-weight: 500; font-display: swap; }
</style>
${b.head}
<link rel="stylesheet" href="../../assets/design-host.css?v=${esc(version)}">
</head>
<body class="dh">
<header class="dh-bar">
<a class="dh-back" href="../../canvas.html#canvas-${esc(board.dir.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}"><span aria-hidden="true">←</span> Design canvas</a>
<div class="dh-what"><strong>${esc(board.title)}</strong><span>Live design, drawn from <code>design/canvases/${esc(board.file)}</code>. Not a screenshot.</span></div>
<span class="dh-step">${at + 1} of ${siblings.length}</span>
${prev ? `<a class="dh-btn" href="${esc(pageName(prev.file))}" rel="prev">Previous</a>` : ''}${next ? `<a class="dh-btn filled" href="${esc(pageName(next.file))}" rel="next">Next</a>` : ''}
<nav class="dh-pages" aria-label="Pages of ${esc(board.canvas)}">${nav}</nav>
</header>
<main id="dc-root" class="dh-board" style="--dh-w:${board.w}px" aria-label="${esc(board.title)}"></main>
<script type="text/x-dc-template" id="dc-src">${template}</script>
<script type="text/x-dc-logic" id="dc-logic" data-props="${esc(b.props)}">${b.logic}</script>
<script src="../../assets/design-board.js?v=${esc(version)}"></script>
</body>
</html>
`;
}

// Writes every hosted board page into dist and returns the list.
export function writeHostedBoards(root, dist, version) {
  const all = hostedBoards(root);
  for (const board of all) {
    const out = path.join(dist, board.href);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, boardHtml(root, board, all, version));
  }
  return all;
}
