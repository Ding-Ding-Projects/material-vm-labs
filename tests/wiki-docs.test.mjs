import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { build, loadDocs } from '../scripts/build-site.mjs';

const pending = new URL('../docs/wiki/pending/', import.meta.url);
const dist = new URL('../site/dist/', import.meta.url);
const readBuilt = (file) => fs.readFileSync(new URL(file, dist), 'utf8');

test('the wiki inventory is complete and links to the reviewed documentation', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('publication.json', pending), 'utf8'));
  assert.equal(manifest.state, 'pending-first-wiki-save');
  const pages = Object.keys(manifest.pages);
  assert.deepEqual(
    fs.readdirSync(pending).filter((name) => name.endsWith('.md')).sort(),
    pages.flatMap((name) => [name, name.replace(/\.md$/, '.yue.md')]).sort(),
  );

  const siteDocs = loadDocs();
  const pdfDocs = loadDocs({ mode: 'pdf' });
  for (const [name, sources] of Object.entries(manifest.pages)) {
    const relative = `wiki/pending/${name}`;
    const site = siteDocs.find((entry) => entry.src === relative);
    const pdf = pdfDocs.find((entry) => entry.src === relative);
    assert.ok(site?.yueHtml, `Missing Cantonese body for ${name}`);
    assert.ok(pdf?.html, `Missing PDF body for ${name}`);

    const text = fs.readFileSync(new URL(name, pending), 'utf8');
    const references = [...text.matchAll(/\]\((\.\.\/\.\.\/[^)#]+\.md)(?:#[^)]+)?\)/g)]
      .map(([, link]) => path.posix.normalize(path.posix.join('docs/wiki/pending', link)));
    assert.deepEqual([...new Set(references)].sort(), [...sources].sort());
  }

  const review = pdfDocs.find((entry) => entry.src.endsWith('/Review-Build-Evidence.md'));
  assert.match(review.html, /href="#building-receipts--what-a-receipt-proves-and-what-it-does-not"/);
  assert.match(review.html, /href="#wiki-pending-Investigate-a-Run"/);
});

test('the built site links from its home into the wiki and indexes the full articles', () => {
  build();
  assert.match(readBuilt('index.html'), /href="wiki\/index.html"/);
  assert.match(readBuilt('overview.html'), /<td><a href="wiki\/index.html">Lab workflow wiki<\/a><\/td>/);
  assert.match(readBuilt('wiki/index.html'), /href="pending\/Review-Build-Evidence.html#check-outputs-and-evidence"/);
  assert.match(readBuilt('wiki/pending/Investigate-a-Run.html'), /href="\.\.\/\.\.\/getting-started\/create-a-lab-machine.html#if-it-fails"/);
  const search = JSON.parse(readBuilt('assets/search-index.js').replace(/^window\.MVL_INDEX=/, '').trimEnd().slice(0, -1));
  assert.ok(search.sections.some(({ url, id }) => url === 'wiki/pending/Review-Build-Evidence.html' && id === 'match-the-source'));
});
