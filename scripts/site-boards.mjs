// Compiles the documentation site's design boards (design/canvases/07-docs-site/*.dc.html) into site pages, so a
// page and its board cannot drift. Each example state of a board (its Tweaks) becomes a labelled button.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const BOARD_PAGES = [
  { out: 'domain-lab.html', title: 'Windows domain lab', description: 'A guided domain controller, joined machines, users, and one-click Configuration Manager and Exchange.',
    boards: [
      { name: 'DomainLab', states: [['While it is created', {}], ['When it is ready', { promoted: true }]] },
      { name: 'Roles', states: [['Steps', {}], ['If a step fails', { failure: true }]] },
    ], more: [['Read the domain lab guide', 'features/domain-lab.html']] },
  { out: 'software-center.html', title: 'Software Center catalog', description: 'Every installable public Ding Ding Projects app, checked by SHA-256 and offered in Software Center.',
    boards: [{ name: 'Catalog', states: [['Everything matches', {}], ['An installer does not match', { mismatch: true }]] }],
    more: [['Read about the catalog', 'features/domain-lab.html']] },
  { out: 'golden-images.html', title: 'Encrypted golden images', description: 'Build images on GitHub that only your PC can open.',
    boards: [
      { name: 'Encryption', states: [['Untouched', {}], ['A part was changed', { tampered: true }]] },
      { name: 'KeySafety', states: [['Hash checks on', {}], ['Hash checks off', { hashCheck: false }]] },
    ], more: [['Read the golden images guide', 'features/golden-images.html']] },
  { out: 'downloads.html', title: 'Downloads that survive Wi-Fi drops', description: 'Downloads wait for the connection with no time limit, resume from the bytes they have, and stop only for a real error.',
    boards: [
      { name: 'Downloads', states: [['Online', {}], ['Wi-Fi is off', { offline: true }], ['The file is wrong', { error: true }]] },
      { name: 'Reliability', states: [['A stall', {}], ['Slow but moving', { stalled: false }]] },
    ], more: [['All documentation', 'overview.html']] },
];

// ---------- template ----------
const get = (scope, expr) => expr.trim().split('.').reduce((v, k) => (v == null ? undefined : v[k]), scope);
const fill = (s, scope) => s.replace(/\{\{([^}]+)\}\}/g, (m, e) => { const v = get(scope, e); return v == null || typeof v === 'function' ? '' : esc(v); });

function blockEnd(src, tag, from) {
  const re = new RegExp(`<${tag}\\b|</${tag}>`, 'g');
  re.lastIndex = from;
  for (let depth = 0, m; (m = re.exec(src));) {
    depth += m[0][1] === '/' ? -1 : 1;
    if (!depth) return m.index;
  }
  throw new Error(`unclosed <${tag}>`);
}

function render(src, scope) {
  let out = '', i = 0;
  for (;;) {
    const m = /<(sc-if|sc-for)\b([^>]*)>/.exec(src.slice(i));
    if (!m) return out + fill(src.slice(i), scope);
    const start = i + m.index, bodyStart = start + m[0].length, end = blockEnd(src, m[1], start);
    out += fill(src.slice(i, start), scope);
    const body = src.slice(bodyStart, end), attr = (n) => (new RegExp(`\\b${n}="([^"]*)"`).exec(m[2]) || [])[1];
    const expr = (s) => s.replace(/^\{\{|\}\}$/g, '');
    if (m[1] === 'sc-if') { if (get(scope, expr(attr('value')))) out += render(body, scope); }
    else for (const item of get(scope, expr(attr('list'))) || []) out += render(body, { ...scope, [attr('as')]: item });
    i = end + m[1].length + 3;
  }
}

// ---------- board to html ----------
const cls = (names) => names.split(/\s+/).filter(Boolean).map((n) => 'd-' + n).join(' ');

function toHtml(markup, stateIndex) {
  let h = markup
    .replace(/<helmet>[\s\S]*?<\/helmet>/g, '')
    .replace(/<header class="topbar">[\s\S]*?<\/header>/g, '')
    .replace(/<footer[\s\S]*?<\/footer>/g, '')
    .replace(/\s+on[A-Z]\w*="[^"]*"/g, '')
    .replace(/\s+hint-[\w-]+="[^"]*"/g, '');
  // A copy button copies its command. Every other button on a board is part of a picture, so it becomes plain text.
  h = h.replace(/(<code>)([^<]*)(<\/code>)\s*<button\b[^>]*>([\s\S]*?)<\/button>/g, (m, a, code, b, inner) => `${a}${code}${b}<cp>${inner}</cp>`);
  h = h.replace(/<button\b([^>]*)>/g, (m, a) => `<span${(/\sclass="[^"]*"/.exec(a) || [''])[0]}>`).replace(/<\/button>/g, '</span>');
  h = h.replace(/<a\b([^>]*)href="#"([^>]*)>/g, (m, a, b) => `<span${(/\sclass="[^"]*"/.exec(a + b) || [''])[0]}>`).replace(/<\/a>/g, '</span>');
  h = h.replace(/<label\b/g, '<span').replace(/<\/label>/g, '</span>');
  h = h.replace(/<cp>([\s\S]*?)<\/cp>/g, (m, inner) => `<button type="button" class="icon-btn" data-board-copy aria-label="Copy the command">${inner}</button>`);
  h = h.replace(/\sclass="([^"]*)"/g, (m, c) => ` class="${cls(c)}"`);
  if (stateIndex > 0) {
    h = h.replace(/\s(id|aria-labelledby)="([^"]*)"/g, (m, k, v) => ` ${k}="${v}-s${stateIndex}"`);
    h = h.replace(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/g, (m, n, a, t) => `<div role="heading" aria-level="${n}"${a}>${t}</div>`);
  }
  return h;
}

export function readBoard(dir, name) {
  const src = fs.readFileSync(path.join(dir, `${name}.dc.html`), 'utf8').replace(/\r\n/g, '\n');
  const css = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  const dc = /<x-dc>([\s\S]*?)<\/x-dc>/.exec(src)[1];
  const sm = /<script type="text\/x-dc"[^>]*data-props='([^']*)'[^>]*>([\s\S]*?)<\/script>/.exec(src);
  const defaults = Object.fromEntries(Object.entries(JSON.parse(sm[1])).filter(([k]) => k[0] !== '$').map(([k, v]) => [k, v.default]));
  const ctx = vm.createContext({});
  const Component = vm.runInContext(`class DCLogic { constructor(p) { this.props = p; } setState() {} }\n${sm[2]}\nComponent`, ctx);
  const inner = /^\s*(?:<helmet>[\s\S]*?<\/helmet>)?\s*<div class="\{\{cls\}\}"[^>]*>([\s\S]*)<\/div>\s*$/.exec(dc);
  if (!inner) throw new Error(`${name}: the board has no single app wrapper`);
  return { css, html: (props) => render(inner[1], new Component({ ...defaults, ...props }).renderVals()) };
}

// ---------- css ----------
function rules(css) {
  const out = [];
  for (let i = 0; i < css.length;) {
    const open = css.indexOf('{', i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    for (; depth && j < css.length; j++) depth += css[j] === '{' ? 1 : css[j] === '}' ? -1 : 0;
    out.push([css.slice(i, open).trim(), css.slice(open + 1, j - 1)]);
    i = j;
  }
  return out;
}

export function scopeCss(source, name) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const root = `.board-${name.toLowerCase()}`, pre = name.toLowerCase() + '-';
  const frames = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const anim = (body) => body.replace(/animation(-name)?\s*:([^;}]*)/g, (m, n, v) => `animation${n || ''}:` + v.replace(/[\w-]+/g, (w) => (frames.includes(w) ? pre + w : w)));
  const classes = (s) => s.replace(/\.([A-Za-z_][\w-]*)/g, '.d-$1');
  const sel = (one) => {
    let s = one.trim(), lead = '';
    // ".app" is the board's wrapper; ".apps" and ".app-t" are ordinary classes.
    const strip = (re) => { const m = re.exec(s); if (m) s = s.slice(m[0].length); return !!m; };
    let wrapper = false;
    if (strip(/^\.app\.dark(?![\w-])/)) { lead = ':root[data-theme="dark"] '; wrapper = true; }
    else if (strip(/^\.dark(?![\w-])/)) lead = ':root[data-theme="dark"] ';
    else if (strip(/^\.app\.still(?![\w-])/)) { lead = ':root[data-reduce-motion="true"] '; wrapper = true; }
    else wrapper = strip(/^\.app(?![\w-])/);
    if (s === '') return lead + root;
    const joined = wrapper && /^[.:[>]/.test(s);   // ".app::before" and ".app>*" belong to the wrapper itself
    return lead + root + (joined ? '' : ' ') + classes(s.trim());
  };
  const emit = (list) => list.map(([head, body]) => {
    if (/^@font-face/.test(head) || /^(:root|html|body)\b/.test(head)) return '';
    if (/^\.dark$/.test(head)) return '';                                // the site has its own dark tokens
    if (/^@keyframes/.test(head)) return `@keyframes ${pre}${head.replace(/^@keyframes\s+/, '')}{${body}}`;
    if (/^@/.test(head)) return `${head}{${emit(rules(body))}}`;
    if (/topbar|tb-row|sitenav|searchbtn|\.foot|pbar|psheet|pnav|pfoot|\.phone/.test(head)) return '';
    if (head === '.app' && /^\s*width:\s*\d+px;\s*height:/.test(body)) return '';   // the board's own canvas size
    return `${head.split(',').map(sel).join(',')}{${anim(body)}}`;
  }).filter(Boolean).join('\n');
  return emit(rules(css));
}

// ---------- pages ----------
export function boardPage(dir, page) {
  let first = true;
  const body = page.boards.map(({ name, states }) => {
    const b = readBoard(dir, name), id = name.toLowerCase();
    const panes = states.map(([label, props], i) => {
      let h = toHtml(b.html(props), i);
      if (first && i === 0) { h = h.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/, '<h1$1>$2</h1>'); first = false; }
      return `<div class="board board-${id}" data-board-state="${i}" id="${id}-state-${i}"${i ? ' hidden' : ''}>${h}</div>`;
    }).join('\n');
    const buttons = states.length < 2 ? '' : `<div class="board-states" role="group" aria-label="Choose an example"><span class="board-states-label">Example:</span>${states.map(([label], i) => `<button type="button" class="m3-btn ${i ? 'outlined' : 'tonal'}" data-board-show="${i}" aria-pressed="${i ? 'false' : 'true'}" aria-controls="${id}-state-${i}">${esc(label)}</button>`).join('')}</div>`;
    return `<div class="board-group" data-board>${buttons}\n${panes}</div>`;
  }).join('\n');
  return `${body}\n<nav class="board-more" aria-label="Read more">${page.more.map(([t, h]) => `<a class="m3-btn filled" href="${h}">${esc(t)}</a>`).join('')}</nav>`;
}

export function boardCss(dir, pages = BOARD_PAGES) {
  return pages.flatMap((p) => p.boards).map(({ name }) => `/* ${name} */\n${scopeCss(readBoard(dir, name).css, name)}`).join('\n');
}
