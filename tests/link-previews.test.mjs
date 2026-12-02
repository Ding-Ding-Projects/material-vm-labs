import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const dist = new URL('site/dist/', root);
const site = new URL(process.env.PREVIEW_TEST_URL || 'https://ding-ding-projects.github.io/material-vm-labs/');
const live = process.env.PREVIEW_TEST_LIVE === '1';

function readMetadata(html, label) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1];
  assert.ok(head, `${label}: missing head`);
  const tags = new Map();
  for (const match of head.matchAll(/<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]*)"/gi)) {
    if (!/^(og:|twitter:|theme-color$)/.test(match[1])) continue;
    assert.ok(!tags.has(match[1]), `${label}: duplicate ${match[1]}`);
    tags.set(match[1], match[2]);
  }
  return tags;
}

async function fetchPublic(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  assert.ok(response.ok, `${url}: HTTP ${response.status}`);
  return response;
}

test('all built pages serve accurate, content-addressed link-preview metadata', async () => {
  const image = await readFile(new URL('social-preview.png', root));
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const hash = createHash('sha256').update(image).digest('hex').slice(0, 12);
  const imagePath = `assets/social-preview-${hash}.png`;
  const imageUrl = new URL(imagePath, site);
  assert.equal(imageUrl.protocol, 'https:');
  assert.deepEqual(await readFile(new URL(imagePath, dist)), image);

  const entries = await readdir(dist, { recursive: true, withFileTypes: true });
  const pages = entries.filter(entry => entry.isFile() && entry.name.endsWith('.html'));
  assert.ok(pages.length > 1, 'build the site before running the link-preview check');
  const distPath = fileURLToPath(dist);
  let checked = 0;
  for (let offset = 0; offset < pages.length; offset += 6) {
    await Promise.all(pages.slice(offset, offset + 6).map(async entry => {
      const filename = resolve(entry.parentPath, entry.name);
      const fileRoute = relative(distPath, filename).replaceAll('\\', '/');
      const route = fileRoute === 'index.html' ? '' : fileRoute;
      const pageUrl = new URL(route, site);
      const builtTags = readMetadata(await readFile(filename, 'utf8'), route);
      for (const name of ['og:title', 'og:description', 'og:type', 'og:site_name', 'og:image:alt', 'theme-color']) {
        assert.ok(builtTags.get(name)?.trim(), `${route}: missing ${name}`);
      }
      const expected = {
        'og:url': pageUrl.href,
        'og:image': imageUrl.href,
        'og:image:type': 'image/png',
        'og:image:width': String(image.readUInt32BE(16)),
        'og:image:height': String(image.readUInt32BE(20)),
        'twitter:card': 'summary_large_image',
      };
      for (const [name, value] of Object.entries(expected)) {
        assert.equal(builtTags.get(name), value, `${route}: incorrect ${name}`);
      }
      if (live) {
        const response = await fetchPublic(pageUrl);
        const servedTags = readMetadata(await response.text(), response.url);
        for (const [name, value] of builtTags) {
          assert.equal(servedTags.get(name), value, `${route}: unexpected deployed ${name}`);
        }
      }
      checked += 1;
    }));
  }
  if (live) {
    const response = await fetchPublic(imageUrl);
    assert.match(response.headers.get('content-type') || '', /^image\/png\b/i);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), image);
  }
  console.log(`Checked ${checked} ${live ? 'built and deployed' : 'built'} HTML pages at ${site.href}`);
});
