import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildWikiBundle } from '../scripts/build-wiki-bundle.mjs';
import { loadDocs } from '../scripts/build-site.mjs';
import { printHtml } from '../scripts/build-docs-pdf.mjs';

test('wiki source reaches the website and print inventories in both languages', () => {
  const web = loadDocs();
  const print = loadDocs({ mode: 'pdf' });
  const html = printHtml(print, '', '');
  const expected = ['wiki/index.html', 'wiki/pending/Home.html',
    'wiki/pending/Prepare-a-disposable-lab.html', 'wiki/pending/Verify-a-build.html',
    'wiki/pending/When-a-job-is-busy-or-fails.html'];
  assert.deepEqual(web.filter(doc => doc.category === 'wiki').map(doc => doc.out), expected);
  for (const doc of web.filter(doc => doc.category === 'wiki')) {
    assert.ok(doc.yueHtml, doc.out);
    const printed = print.find(entry => entry.src === doc.src);
    assert.ok(html.includes('id="' + printed.pid + '"'));
    assert.ok(html.includes('id="' + printed.yuePid + '"'));
  }
  const home = web.find(doc => doc.out === expected[1]);
  assert.match(home.html, /href="Prepare-a-disposable-lab\.html"/);
  assert.match(home.html, /href="\.\.\/\.\.\/reference\/cli\.html"/);
  const lab = print.find(doc => doc.out === expected[2]);
  assert.match(lab.html, /src="data:image\/png;base64,/);
  assert.match(lab.yueHtml, /src="data:image\/png;base64,/);
});

test('wiki bundle is reproducible and preserves the existing illustration', async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'mvl-wiki-'));
  try {
    const first = path.join(temporary, 'first');
    const second = path.join(temporary, 'second');
    const manifest = await buildWikiBundle(first);
    assert.deepEqual(await buildWikiBundle(second), manifest);
    await assert.rejects(buildWikiBundle(first), { code: 'EEXIST' });
    assert.deepEqual(manifest.files.map(file => file.path), [
      'Home-zh-HK.md', 'Home.md', 'Prepare-a-disposable-lab-zh-HK.md',
      'Prepare-a-disposable-lab.md', 'Verify-a-build-zh-HK.md', 'Verify-a-build.md',
      'When-a-job-is-busy-or-fails-zh-HK.md', 'When-a-job-is-busy-or-fails.md',
      'images/manager-machines.png',
    ]);
    for (const item of manifest.files) {
      const bytes = await readFile(path.join(first, 'wiki', item.path));
      assert.equal(bytes.length, item.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256);
      if (item.path.endsWith('.png')) assert.deepEqual(bytes, await readFile(new URL('../' + item.source, import.meta.url)));
    }
    const home = await readFile(path.join(first, 'wiki', 'Home.md'), 'utf8');
    const cantonese = await readFile(path.join(first, 'wiki', 'Home-zh-HK.md'), 'utf8');
    assert.match(home, /\]\(Prepare-a-disposable-lab\)/);
    assert.match(home, /\]\(Home-zh-HK\)/);
    assert.match(cantonese, /\]\(Prepare-a-disposable-lab-zh-HK\)/);
    assert.match(cantonese, /\]\(Home\)/);
    assert.match(home, /https:\/\/ding-ding-projects\.github\.io\/material-vm-labs\/reference\/cli\.html/);
    const lab = await readFile(path.join(first, 'wiki', 'Prepare-a-disposable-lab.md'), 'utf8');
    assert.match(lab, /!\[[^\]]+\]\(images\/manager-machines\.png\)/);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});