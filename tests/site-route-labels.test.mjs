import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { loadDocs } from '../scripts/build-site.mjs';

test('translated route titles use their paired Markdown heading', () => {
  const docs = loadDocs();
  for (const d of docs) {
    const file = new URL('../docs/' + d.src.replace(/\.md$/, '.yue.md'), import.meta.url);
    let source;
    try { source = readFileSync(file, 'utf8'); } catch (err) { if (err.code === 'ENOENT') { assert.equal(d.yueTitle, undefined); continue; } throw err; }
    const heading = source.match(/^#\s+(.+)$/m)?.[1].trim().replaceAll('`', '');
    assert.equal(d.yueTitle, heading, d.src);
  }
  assert.equal(docs.find(d => d.src === 'features/housekeeping-reminders.md').yueTitle, '設定執拾提醒');
  assert.equal(docs.find(d => d.src === 'features/README.md').yueTitle, '功能同狀態');
});

test('page titles follow an active route, preserve both languages and disclose an English-only heading', () => {
  let mode = 'en';
  const document = { title: '', documentElement: { dataset: {} }, querySelector: () => ({content: 'Original home title'}) };
  const window = { MVLI18n: {mode: () => mode} };
  vm.runInNewContext(readFileSync(new URL('../site/assets/route-labels.js', import.meta.url), 'utf8'), {window, document});
  const labels = window.MVLRouteLabels;
  labels.select({ url: 'article.html', title: 'Article', yueTitle: '文章' });
  assert.equal(document.title, 'Article | Material VM Labs');
  mode = 'yue'; labels.update(); assert.equal(document.title, '文章 | Material VM Labs');
  mode = 'bi'; labels.update(); assert.equal(document.title, 'Article · 文章 | Material VM Labs');
  labels.select({url: 'pending.html', title:'Reference'});
  assert.equal(document.title, 'Reference（英文） | Material VM Labs');
  mode = 'en'; labels.select({url:'index.html',title:'Home',yueTitle:'首頁'});
  assert.equal(document.title, 'Original home title');
});
