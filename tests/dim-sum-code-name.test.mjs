import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { loadBoundDish, releaseDish, selectDish } from '../scripts/dim-sum-code-name.mjs';

const sha = 'a'.repeat(40);
const photo = (file) => 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1/' + file;
const dish = (id, en, zhHant) => ({ id, name: { en, zhHant }, image: { path: 'images/' + id + '.png' } });
const photos = (...ids) => ids.map((id) => ({ name: id + '.png', url: photo(id + '.png') }));
const catalog = { dishes: [dish('first', 'One', '一'), dish('second', 'Two', '二'), dish('same-name', 'Two', '二'), dish('last', 'Four', '四')] };

test('catalogue selection is ordered and skips missing assets, IDs and duplicate published names', () => {
  assert.equal(selectDish(catalog, photos('first', 'second'), []).id, 'first');
  const result = selectDish(catalog, photos('second', 'same-name', 'last'), ['second', 'Two · 二']);
  assert.equal(result.id, 'last');
  assert.equal(result.codeName, 'Four · 四');
  assert.equal(result.alt, result.codeName);
  assert.equal(selectDish(catalog, photos('second', 'same-name'), ['second', 'Two · 二']).codeName, null);
  assert.equal(selectDish(catalog, [{ name: 'first.png', url: 'https://elsewhere.example/first.png' }], []).codeName, null);
});

test('published history preserves exact bilingual text and rejects an unrelated photo or prerelease', () => {
  const body = 'Material VM Labs 1.2.3, build 1, commit `' + sha + '`.\nCode name: **Four · 四**, from the public dim sum catalogue. [Photo of Four · 四](' + photo('last.png') + ').\nCode name dish id: `last`\n';
  const published = { body, published_at: '2026-12-01T10:00:00Z' };
  assert.deepEqual(releaseDish(published), {
    id: 'last', version: '1.2.3', commit: sha, codeName: 'Four · 四', en: 'Four', zhHant: '四',
    photoUrl: photo('last.png'), publishedAt: '2026-12-01T10:00:00Z',
  });
  assert.equal(releaseDish({ ...published, prerelease: true }), null);
  assert.equal(releaseDish({ body: body.replace('/catalog-v1/', '/desktop-v1/') }), null);
});

test('a packaged app only reads the code name bound to that version and source', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'mvl-release-metadata-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'dish.json');
  const candidate = selectDish(catalog, photos('last'), []);
  writeFileSync(file, JSON.stringify({ ...candidate, version: '1.2.3', commit: sha }));
  assert.equal(loadBoundDish(file, '1.2.3', sha).releaseDish.codeName, 'Four · 四');
  assert.equal(loadBoundDish(file, '1.2.4', sha).releaseDish, null);
  assert.equal(loadBoundDish(file, '1.2.3', 'b'.repeat(40)).releaseDish, null);
  assert.deepEqual(loadBoundDish(undefined, '1.2.3', sha), { releaseDish: null, releaseDishHistory: [] });
});
