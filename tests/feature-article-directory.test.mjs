import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { build, loadDocs } from '../scripts/build-site.mjs';

test('both feature directories link every published article and index translated sections', () => {
  build();
  const output = new URL('../site/dist/', import.meta.url);
  const html = fs.readFileSync(new URL('features/index.html', output), 'utf8');
  const index = { window: {} };
  vm.runInNewContext(fs.readFileSync(new URL('assets/search-index.js', output), 'utf8'), index);
  const directories = [...html.matchAll(/<details><summary>(?:Browse all feature articles|瀏覽全部功能文章)[\s\S]*?<\/details>/g)];
  assert.equal(directories.length, 2);
  const articles = loadDocs().filter(doc => doc.category === 'features' && !doc.isCategory);
  for (const doc of articles) {
    for (const [directory] of directories) assert.ok(directory.includes('href="' + doc.out.slice('features/'.length) + '"'), doc.src);
    assert.ok(doc.yueHtml, doc.src + ' needs a Cantonese translation');
    const page = fs.readFileSync(new URL(doc.out, output), 'utf8');
    for (const id of doc.idList.slice(1)) {
      assert.ok(page.includes('id="yue-' + id + '"'), doc.src);
    }
    assert.ok(index.window.MVL_INDEX.sections.some(section => section.url === doc.out && section.id.startsWith('yue-')), doc.src);
  }
});
