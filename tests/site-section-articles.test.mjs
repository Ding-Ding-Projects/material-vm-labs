import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDocs } from '../scripts/build-site.mjs';

test('a section using a README for its full article keeps its instructional lists', () => {
  const article = loadDocs().find((doc) => doc.src === 'extensions/README.md');
  assert.equal(article.cards, null);
  assert.match(article.html, /<li><code>extension\.json<\/code>, the manifest/);
  assert.match(article.html, /<li>A program: a Node\.js script/);
});
