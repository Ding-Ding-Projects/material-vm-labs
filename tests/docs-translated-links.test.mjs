import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDocs } from '../scripts/build-site.mjs';

test('both feature indexes navigate to the same bilingual reminder article', () => {
  const docs = loadDocs();
  const index = docs.find((doc) => doc.src === 'features/README.md');
  const article = docs.find((doc) => doc.src === 'features/housekeeping-reminders.md');

  assert.ok(article.yueHtml, 'the destination contains the Cantonese article');
  assert.equal(article.out, 'features/housekeeping-reminders.html');
  for (const html of [index.html, index.yueHtml]) {
    assert.match(html, /href="housekeeping-reminders\.html"/);
    assert.doesNotMatch(html, /href="housekeeping-reminders\.yue\.(?:md|html)"/);
  }
});
