#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const catalogUrl = 'https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json';
const source = 'Ding-Ding-Projects/dim-sum-photos';
const sourceUrl = 'https://github.com/' + source;
const arg = name => process.argv[process.argv.indexOf('--' + name) + 1];
const fallback = reason => ({ codeName: null, reason });

function releases(repository, signal) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '')) throw new Error('Invalid release repository');
  signal.throwIfAborted();
  const pages = JSON.parse(execFileSync('gh', ['api', '--paginate', '--slurp', 'repos/' + repository + '/releases?per_page=100'], {
    encoding: 'utf8', timeout: 7000, maxBuffer: 32 * 1024 * 1024, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  }));
  if (!Array.isArray(pages) || pages.some(page => !Array.isArray(page))) throw new Error('Invalid release history');
  return pages.flat();
}

export function publishedPhotos(releases) {
  return releases.flatMap(release => {
    const tag = release.tag_name;
    if (release.draft !== false || release.prerelease !== false || !/^catalog-v1[\w.-]*$/.test(tag || '')) return [];
    return (release.assets || []).flatMap(asset => {
      if (asset.state !== 'uploaded' || !/^[\w.-]+\.(png|jpe?g|webp)$/i.test(asset.name || '') ||
          !/^image\/(png|jpeg|webp)$/i.test(asset.content_type || '') || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest || '')) return [];
      const url = sourceUrl + '/releases/download/' + tag + '/' + asset.name;
      if (url !== asset.browser_download_url) return [];
      return [{ name: asset.name, url, tag, sha256: asset.digest.slice(7).toLowerCase() }];
    });
  });
}

export function usedDishIds(history) {
  return new Set(history.flatMap(({ body }) => Array.from(String(body || '').matchAll(
    /^(?:Code name dish id|Catalog record): `?([\w-]+)`?\s*$/gm), match => match[1],
  )));
}

function safeName(value) {
  return typeof value === 'string' && value.trim().length > 0 && !/[\u0000-\u001f<>\[\]()*`\\]/.test(value);
}

export async function selectDish(catalog, assets, used, available) {
  const byName = Map.groupBy(assets, asset => asset.name);
  let checks = 0;
  for (const dish of catalog.dishes || []) {
    if (!/^[\w-]+$/.test(dish.id || '') || used.has(dish.id) ||
        !safeName(dish.name?.en) || !safeName(dish.name?.zhHant)) continue;
    const file = typeof dish.image?.path === 'string' ? dish.image.path.split('/').pop() : '';
    for (const asset of byName.get(file) || []) {
      if (checks >= 4) return fallback('no unused dish with a verified public photo was found');
      checks += 1;
      if (!await available(asset.url)) continue;
      const { en, zhHant } = dish.name;
      return { codeName: en + ' · ' + zhHant, en, zhHant, id: dish.id, photoUrl: asset.url,
        catalogUrl, releaseUrl: sourceUrl + '/releases/tag/' + asset.tag,
        sha256: asset.sha256, alt: 'Photo of ' + en + ' · ' + zhHant };
    }
  }
  return fallback('no unused dish with a verified public photo was found');
}

async function main() {
  if (['--catalog', '--assets', '--used'].every(flag => process.argv.includes(flag))) {
    return selectDish(JSON.parse(readFileSync(arg('catalog'), 'utf8')),
      publishedPhotos(JSON.parse(readFileSync(arg('assets'), 'utf8'))),
      new Set(JSON.parse(readFileSync(arg('used'), 'utf8'))), async () => true);
  }
  const target = process.env.GITHUB_REPOSITORY;
  if (!target) return fallback('the release repository is unavailable');
  const signal = AbortSignal.timeout(15000);
  const response = await fetch(catalogUrl, { signal });
  if (!response.ok) throw new Error('Public catalog HTTP ' + response.status);
  const catalog = await response.json();
  const assets = publishedPhotos(releases(source, signal));
  const used = usedDishIds(releases(target, signal));
  return selectDish(catalog, assets, used, async url => {
    try {
      const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]) });
      const finalUrl = new URL(response.url);
      const contentType = response.headers.get('content-type') || '';
      // GitHub's attachment storage serves these catalog images as binary downloads.
      return response.ok && finalUrl.origin === 'https://release-assets.githubusercontent.com' &&
        (/^image\//i.test(contentType) || contentType === 'application/octet-stream');
    } catch {
      return false;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(result => console.log(JSON.stringify(result)),
    () => console.log(JSON.stringify(fallback('public catalog metadata or release history is unavailable'))));
}
