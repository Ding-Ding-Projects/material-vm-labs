// Every design board ships with its design system's stylesheet. A board written from the shared
// template still holding the stylesheet placeholder renders without the glass shell, colours and
// type of the rest of its canvas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('no design board still holds the stylesheet placeholder', () => {
  const bad = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.dc.html') && fs.readFileSync(p, 'utf8').includes('/*GLASS*/')) bad.push(path.relative(root, p)); } };
  walk(path.join(root, 'design', 'canvases'));
  assert.deepEqual(bad, []);
});

test('every board on the missing-features canvas carries the glass shell', () => {
  const dir = path.join(root, 'design/canvases/11-missing-features');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.dc.html'))) assert.match(fs.readFileSync(path.join(dir, f), 'utf8'), /backdrop-filter/, f);
});
