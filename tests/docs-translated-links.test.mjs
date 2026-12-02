import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { loadDocs } from '../scripts/build-site.mjs';
import { printHtml } from '../scripts/build-docs-pdf.mjs';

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

test('the phone edition includes both article bodies, their destinations and the actual illustration', () => {
  const docs = loadDocs({ mode: 'pdf' });
  const article = docs.find(doc => doc.src === 'features/housekeeping-reminders.md');
  const source = readFileSync(new URL('../docs/images/housekeeping-reminder.png', import.meta.url));
  for (const body of [article.html, article.yueHtml]) {
    const image = body.match(/<img\s+src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
    assert.ok(image, 'the output contains the article illustration');
    assert.deepEqual(Buffer.from(image[1], 'base64'), source);
  }
  const printed = printHtml(docs, 'test', '');
  for (const doc of docs) {
    for (const id of [doc.pid, doc.yuePid].filter(Boolean)) {
      assert.ok(printed.includes(`href="#${id}"`), `missing contents entry for ${id}`);
      assert.ok(printed.includes(`id="${id}"`), `missing article ${id}`);
    }
  }
});
