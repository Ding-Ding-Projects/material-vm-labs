'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const https = require('node:https');
const { createHash, randomUUID } = require('node:crypto');

const PHOTO_REPOSITORY = 'Ding-Ding-Projects/dim-sum-photos';
const CATALOG_URL = `https://raw.githubusercontent.com/${PHOTO_REPOSITORY}/main/catalog/index.json`;
const RELEASES_URL = `https://api.github.com/repos/${PHOTO_REPOSITORY}/releases`;
const DAY = 24 * 60 * 60 * 1000;
const CACHE_VERSION = 2;
const RELEASE_TAG = /^catalog-v1[\w.-]*$/;
const PHOTO_NAME = /^[\w.-]+\.(png|jpe?g|webp)$/i;
const DIGEST = /^sha256:[a-f\d]{64}$/i;

function get(url, asBuffer, redirects = 0) {
  const { hostname, protocol, username, password, port } = new URL(url);
  const allowedHosts = asBuffer
    ? ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com']
    : ['raw.githubusercontent.com', 'api.github.com'];
  if (protocol !== 'https:' || username || password || port || !allowedHosts.includes(hostname)) {
    return Promise.reject(new Error('Untrusted photo source'));
  }
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: { 'User-Agent': 'material-vm-labs', Accept: asBuffer ? '*/*' : 'application/json' },
      timeout: 15000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        return resolve(Promise.resolve().then(() => get(new URL(res.headers.location, url).href, asBuffer, redirects + 1)));
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`Public photo source answered ${res.statusCode}`));
      }
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > (asBuffer ? 10 : 40) * 1024 * 1024) {
          req.destroy(new Error('Response too large'));
          return;
        }
        chunks.push(chunk);
      });
      res.on('error', reject);
      res.on('end', () => resolve({ body: Buffer.concat(chunks) }));
    });
    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
  });
}

function sha256(bytes) {
  return 'sha256:' + createHash('sha256').update(bytes).digest('hex');
}

async function readReleases(request) {
  const releases = [];
  for (let page = 1; page <= 20; page++) {
    const response = await request(`${RELEASES_URL}?per_page=100&page=${page}`, false);
    const batch = JSON.parse(response.body);
    if (!Array.isArray(batch)) throw new Error('Invalid public release inventory');
    releases.push(...batch);
    if (batch.length < 100) return releases;
  }
  throw new Error('Public release inventory exceeded the supported page limit');
}

function photoUrl(tag, file) {
  return `https://github.com/${PHOTO_REPOSITORY}/releases/download/${tag}/${file}`;
}

function publishedDishes(catalog, releases) {
  const published = new Map();
  for (const release of releases) {
    if (release.draft !== false || release.prerelease !== false || !RELEASE_TAG.test(release.tag_name)) continue;
    for (const asset of release.assets || []) {
      if (!PHOTO_NAME.test(asset.name) || asset.state !== 'uploaded' || !DIGEST.test(asset.digest)) continue;
      if (asset.browser_download_url !== photoUrl(release.tag_name, asset.name) || published.has(asset.name)) continue;
      published.set(asset.name, { tag: release.tag_name, digest: asset.digest.toLowerCase() });
    }
  }
  if (!Array.isArray(catalog.dishes)) throw new Error('Invalid public dish catalogue');
  return catalog.dishes.flatMap((dish) => {
    const en = dish?.name?.en;
    const zhHant = dish?.name?.zhHant;
    const file = dish?.image?.path?.split('/').pop();
    const asset = published.get(file);
    if (!asset || typeof en !== 'string' || !en || typeof zhHant !== 'string' || !zhHant) return [];
    return [{ en, zhHant, file, ...asset, altEn: dish.image.alt?.en, altYue: dish.image.alt?.yue }];
  });
}

function imageType(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return 'jpeg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

async function writeCache(file, bytes) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, bytes, { flag: 'wx' });
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

function validCache(record) {
  return record?.version === CACHE_VERSION && record.source === CATALOG_URL &&
    DIGEST.test(record.revision) && Number.isFinite(record.fetchedAt) && Array.isArray(record.dishes);
}

function register(ipcMain, app, request = get) {
  const dir = path.join(app.getPath('userData'), 'dim-sum-cache');
  const indexFile = path.join(dir, 'catalog-cache.json');

  async function catalog() {
    const stored = await fs.readFile(indexFile, 'utf8').then(JSON.parse).catch(() => null);
    const cached = validCache(stored) ? stored : null;
    if (cached && Date.now() - cached.fetchedAt < DAY) return cached;
    try {
      const [response, releases] = await Promise.all([request(CATALOG_URL, false), readReleases(request)]);
      const parsed = JSON.parse(response.body);
      const dishes = publishedDishes(parsed, releases);
      const record = {
        version: CACHE_VERSION,
        source: CATALOG_URL,
        revision: sha256(response.body),
        fetchedAt: Date.now(),
        omittedCount: parsed.dishes.length - dishes.length,
        dishes
      };
      await writeCache(indexFile, JSON.stringify(record)).catch(() => {});
      return record;
    } catch {
      return cached;
    }
  }

  ipcMain.removeHandler('dimsum:pick');
  ipcMain.handle('dimsum:pick', async () => {
    try {
      const current = await catalog();
      if (!current?.dishes.length) return null;
      const dish = current.dishes[Math.floor(Math.random() * current.dishes.length)];
      if (!PHOTO_NAME.test(dish.file) || !RELEASE_TAG.test(dish.tag) || !DIGEST.test(dish.digest)) return null;
      const imagePath = path.join(dir, 'photos', dish.digest.slice(7));
      let buffer = await fs.readFile(imagePath).catch(() => null);
      if (!buffer || sha256(buffer) !== dish.digest) {
        buffer = (await request(photoUrl(dish.tag, dish.file), true)).body;
        if (sha256(buffer) !== dish.digest || !imageType(buffer)) return null;
        await writeCache(imagePath, buffer).catch(() => {});
      }
      const type = imageType(buffer);
      if (!type) return null;
      return {
        en: dish.en,
        zhHant: dish.zhHant,
        altEn: dish.altEn || `Photo of ${dish.en}`,
        altYue: dish.altYue || dish.zhHant,
        dataUrl: `data:image/${type};base64,${buffer.toString('base64')}`
      };
    } catch {
      return null;
    }
  });
}

module.exports = { register };
