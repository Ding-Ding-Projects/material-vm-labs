import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import photoPicker from '../companion/src/shared/dimsum-ipc.js';

const catalogUrl = 'https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json';
const photoUrl = 'https://github.com/Ding-Ding-Projects/dim-sum-photos/releases/download/catalog-v1-part-003/fixture.jpg';
const testImage = Buffer.from([255, 216, 255, 0]);
const digest = 'sha256:' + createHash('sha256').update(testImage).digest('hex');
const catalogue = {
  dishes: [
    { name: { en: 'Example dish', zhHant: '點心' }, image: { path: 'images/fixture.jpg' } },
    { name: { en: 'Unpublished dish', zhHant: '另一款點心' }, image: { path: 'images/missing.jpg' } }
  ]
};
const asset = { name: 'fixture.jpg', state: 'uploaded', digest, browser_download_url: photoUrl };
const release = { tag_name: 'catalog-v1-part-003', draft: false, prerelease: false, assets: [asset] };
const json = (value) => ({ body: Buffer.from(JSON.stringify(value)) });

async function makePicker(t, request) {
  const directory = await mkdtemp(join(tmpdir(), 'mvl-photo-source-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let pick;
  photoPicker.register({
    removeHandler() {},
    handle(channel, handler) {
      assert.equal(channel, 'dimsum:pick');
      pick = handler;
    }
  }, { getPath: () => directory }, request);
  return { pick, directory };
}

test('uses later release pages, omits unpublished records and verifies cache bytes', async (t) => {
  let reads = 0;
  const { pick, directory } = await makePicker(t, async (url, asBuffer) => {
    if (url === catalogUrl) return json(catalogue);
    if (url.endsWith('page=1')) return json(Array.from({ length: 100 }, () => ({ tag_name: 'unrelated' })));
    if (url.endsWith('page=2')) return json([release]);
    assert.equal(url, photoUrl);
    assert.equal(asBuffer, true);
    reads++;
    return { body: testImage };
  });
  const result = await pick();
  assert.equal(result.en, 'Example dish');
  assert.equal(result.altYue, '點心');
  assert.match(result.dataUrl, /^data:image\/jpeg;base64,/);
  const cacheDirectory = join(directory, 'dim-sum-cache');
  const record = JSON.parse(await readFile(join(cacheDirectory, 'catalog-cache.json'), 'utf8'));
  assert.equal(record.source, catalogUrl);
  assert.match(record.revision, /^sha256:[a-f0-9]{64}$/);
  assert.equal(record.omittedCount, 1);
  await pick();
  assert.equal(reads, 1);
  await writeFile(join(cacheDirectory, 'photos', digest.slice(7)), 'bad cached bytes');
  assert.deepEqual(await pick(), result);
  assert.equal(reads, 2);
});

test('excludes drafts, unexpected asset paths and bytes with the wrong digest', async (t) => {
  const runs = [
    { releases: [{ ...release, draft: true }], expectedPhoto: false },
    { releases: [{ ...release, assets: [{ ...asset, browser_download_url: 'https://example.com/fixture.jpg' }] }], expectedPhoto: false },
    { releases: [release], expectedPhoto: true }
  ];
  for (const run of runs) {
    let requestedPhoto = false;
    const { pick } = await makePicker(t, async (url, asBuffer) => {
      if (url === catalogUrl) return json(catalogue);
      if (!asBuffer) return json(run.releases);
      requestedPhoto = true;
      return { body: Buffer.from('wrong bytes') };
    });
    assert.equal(await pick(), null);
    assert.equal(requestedPhoto, run.expectedPhoto);
  }
});
