// The documentation site pages are compiled from the design boards; nothing of the template may leak through.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD_PAGES, boardPage, boardCss, scopeCss } from '../scripts/site-boards.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'design', 'canvases', '07-docs-site');

test('every board page is complete and has no template or dead control left', () => {
  assert.deepEqual(BOARD_PAGES.map((p) => p.out), ['domain-lab.html', 'software-center.html', 'golden-images.html', 'downloads.html']);
  for (const p of BOARD_PAGES) {
    const h = boardPage(dir, p);
    assert.ok(!/\{\{|<sc-|onClick|href="#"/.test(h), p.out);
    assert.equal((h.match(/<h1\b/g) || []).length, 1, `${p.out} has one h1`);
    for (const b of h.match(/<button\b[^>]*>/g)) assert.match(b, /data-board-(show|copy)/, 'a picture never shows a button that does nothing');
    const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${p.out} ids are unique`);
  }
});

test('each example state really differs and only the first is shown', () => {
  for (const p of BOARD_PAGES) for (const b of p.boards) {
    const h = boardPage(dir, { ...p, boards: [b] });
    const panes = h.split('data-board-state=').slice(1).map((x) => x.replace(/-s\d+"/g, '"').slice(3));
    assert.equal(panes.length, b.states.length);
    assert.equal(new Set(panes).size, b.states.length, `${b.name} states`);
    assert.equal((h.match(/ hidden>/g) || []).length, b.states.length - 1);
  }
});

test('the wrapper rule never swallows a class that only starts with "app"', () => {
  const css = scopeCss('.app .x{a:1}.apps{b:2}.app-t{c:3}.app::before{d:4}.app.dark .y{e:5}.dark .z{f:6}.app.still *{g:7}', 'T');
  assert.match(css, /^\.board-t \.d-x\{a:1\}$/m);
  assert.match(css, /^\.board-t \.d-apps\{b:2\}$/m);
  assert.match(css, /^\.board-t \.d-app-t\{c:3\}$/m);
  assert.match(css, /^\.board-t::before\{d:4\}$/m);
  assert.match(css, /^:root\[data-theme="dark"\] \.board-t \.d-y\{e:5\}$/m);
  assert.match(css, /^:root\[data-theme="dark"\] \.board-t \.d-z\{f:6\}$/m);
  assert.match(css, /^:root\[data-reduce-motion="true"\] \.board-t \*\{g:7\}$/m);
});

test('board styles never leave their board', () => {
  const css = boardCss(dir);
  assert.ok(!/@font-face|\/_blob\//.test(css));
  for (const line of css.split('\n')) if (/^[.a-z*#][^{]*\{/.test(line)) assert.match(line, /^\.board-/);
});
