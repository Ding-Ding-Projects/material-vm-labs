import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyArticles } from '../companion/tools/article-inventory.mjs';

test('offline inventory includes nested translations and rejects missing or mismatched rows', t => {
  const root = mkdtempSync(join(tmpdir(), 'offline-articles-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'docs/features'), {recursive: true});
  const id = 'docs/features/guide.yue.md';
  writeFileSync(join(root, id), '# 廣東話指南\n');
  const row = { id, title: '廣東話指南' };
  verifyArticles(root, [row]);
  assert.throws(() => verifyArticles(root, []), /Missing/);
  assert.throws(() => verifyArticles(root, [row, row]), /Duplicate/);
  assert.throws(() => verifyArticles(root, [{...row, title: 'Guide'}]), /title mismatch/);
  assert.throws(() => verifyArticles(root, [row, {...row, id: 'docs/removed.md'}]), /Unknown/);
});
