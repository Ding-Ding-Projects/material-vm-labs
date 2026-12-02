import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedPhotos, selectDish, usedDishIds } from '../scripts/dim-sum-code-name.mjs';

const base = 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/';
const digest = 'a'.repeat(64);
const asset = (name, tag = 'catalog-v1') => ({
  name, state: 'uploaded', content_type: 'image/png', digest: 'sha256:' + digest,
  browser_download_url: base + tag + '/' + name,
});
const release = (assets, extras = {}) => ({ tag_name: 'catalog-v1', draft: false, prerelease: false, assets, ...extras });
const dish = (id, en, zhHant) => ({ id, name: { en, zhHant }, image: { path: 'images/' + id + '.png' } });

test('only published catalog photo assets with verified source identity and digest qualify', () => {
  const photo = asset('first.png');
  assert.deepEqual(publishedPhotos([
    release([photo], { draft: true }),
    release([photo], { prerelease: true }),
    release([asset('first.png', 'desktop-v1')], { tag_name: 'desktop-v1' }),
    release([{ ...photo, state: 'new' }, { ...photo, digest: null },
      { ...photo, browser_download_url: 'https://example.test/first.png' }, asset('first.zip'), photo]),
  ]), [{ name: 'first.png', url: photo.browser_download_url, tag: 'catalog-v1', sha256: digest }]);
});

test('history and unavailable links are skipped while exact bilingual identity and provenance survive', async () => {
  const catalog = { dishes: [dish('first', 'Har Gow', '蝦餃'), dish('second', 'Siu Mai', '燒賣'),
    dish('third', 'Turnip Cake', '蘿蔔糕')] };
  const photos = publishedPhotos([release(['first.png', 'second.png', 'third.png'].map(name => asset(name)))]);
  const used = usedDishIds([{ body: 'Code name dish id: `first`\n' }, { body: 'Catalog record: old-dish' }]);
  assert.deepEqual([...used], ['first', 'old-dish']);
  const probes = [];
  const selected = await selectDish(catalog, photos, used, async url => {
    probes.push(url);
    return url.endsWith('/third.png');
  });
  assert.equal(selected.codeName, 'Turnip Cake · 蘿蔔糕');
  assert.equal(selected.sha256, digest);
  assert.match(selected.releaseUrl, /\/catalog-v1$/);
  assert.match(selected.catalogUrl, /\/catalog\/index\.json$/);
  assert.deepEqual(probes, [base + 'catalog-v1/second.png', base + 'catalog-v1/third.png']);
  assert.equal((await selectDish(catalog, photos, used, async () => false)).codeName, null);
});
