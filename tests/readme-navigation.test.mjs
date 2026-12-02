import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const readme = readFileSync(new URL('README.md', root), 'utf8');

test('README keeps first-reader links and a complete section index above the disclosures', () => {
  const opening = readme.split(/^## /m, 1)[0];
  assert.match(opening, /documentation site: https:\/\//i);
  assert.match(opening, /MaterialVmLabsSetup\.exe/);
  assert.match(opening, /build\.bat --run/);
  assert.doesNotMatch(opening, /<details\b/);

  const headings = [...readme.matchAll(/^## ([^\r\n]+)$/gm)].map(([, heading]) =>
    heading.toLowerCase().replaceAll(' ', '-'));
  const anchors = [...opening.matchAll(/\]\(#([^)]+)\)/g)].map(([, anchor]) => anchor);
  assert.ok(headings.length > 0);
  assert.deepEqual(anchors, headings);
});

test('README uses native labelled disclosures and points to tracked images and contribution guides', () => {
  const disclosures = [...readme.matchAll(/<details>\s*<summary>([^<]+)<\/summary>\r?\n\r?\n([\s\S]*?)<\/details>/g)];
  assert.equal(disclosures.length, [...readme.matchAll(/<details\b/g)].length);
  assert.ok(disclosures.length > 0);
  assert.equal(new Set(disclosures.map(([, label]) => label)).size, disclosures.length);

  for (const [, path] of readme.matchAll(/!\[[^\]]+\]\(([^)]+)\)/g)) {
    assert.ok(existsSync(new URL(path, root)), path);
  }
  for (const path of ['CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md']) {
    assert.ok(existsSync(new URL(path, root)), path);
  }
  assert.match(disclosures.find(([, label]) => label.includes('Domain controller wizard'))?.[2] ?? '',
    /docs\/images\/domain-controller-wizard\.png/);
});
