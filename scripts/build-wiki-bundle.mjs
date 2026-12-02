import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const docsRoot = fileURLToPath(new URL('../docs/', import.meta.url));
const sourcePrefix = 'wiki/pending/';
const publicDocs = 'https://ding-ding-projects.github.io/material-vm-labs/';
const wikiRepository = 'https://github.com/Ding-Ding-Projects/material-vm-labs.wiki.git';
const { posix } = path;

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const siteRoute = (source) => source === 'README.md'
  ? 'overview.html'
  : source.replace(/\/README\.md$/, '/index.html').replace(/\.md$/, '.html');

// Source pages use ordinary inline Markdown links so they can be rendered in every edition.
const inlineLink = /(!?\[[^\]\r\n]+\]\()([^\s)]+)(\))/g;
const isExternal = /^(?:[a-z][a-z0-9+.-]*:|#)/i;
const wikiPage = (name) => name.replace(/\.yue\.md$/, '-zh-HK.md');

export async function buildWikiBundle(outputDirectory) {
  const pending = path.join(docsRoot, sourcePrefix);
  const pages = (await readdir(pending)).sort();
  if (!pages.includes('Home.md') || pages.some((name) => !/^[\w-]+(?:\.yue)?\.md$/.test(name))) {
    throw new Error('The wiki source must contain Home.md and use wiki-safe page names.');
  }
  const pageNames = new Set(pages);
  const sourceRoot = await realpath(docsRoot);
  const files = new Map();

  async function localFile(relative) {
    const physical = await realpath(path.join(sourceRoot, relative));
    const fromRoot = path.relative(sourceRoot, physical);
    if (!fromRoot || fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot)) {
      throw new Error('Wiki content must resolve inside the documentation source: ' + relative);
    }
    return readFile(physical);
  }

  for (const name of pages) {
    const source = sourcePrefix + name;
    const markdown = (await localFile(source)).toString('utf8').replace(/\r\n/g, '\n');
    const targets = new Map();
    for (const [, opening, href] of markdown.matchAll(inlineLink)) {
      if (isExternal.test(href) && !opening.startsWith('!')) continue;
      const [target, fragment] = href.split('#', 2);
      const suffix = fragment ? '#' + fragment : '';
      const resolved = posix.normalize(posix.join(sourcePrefix, decodeURIComponent(target)));
      if (opening.startsWith('!')) {
        if (!/^images\/[\w-]+\.(?:png|jpe?g|gif|webp|svg)$/i.test(resolved)) {
          throw new Error('Wiki illustrations must use local documentation images: ' + href);
        }
        if (!files.has(resolved)) files.set(resolved, { bytes: await localFile(resolved), source: resolved });
        targets.set(href, resolved);
      } else if (resolved.startsWith(sourcePrefix)) {
        const english = resolved.slice(sourcePrefix.length);
        const cantonese = english.replace(/\.md$/, '.yue.md');
        const targetName = name.endsWith('.yue.md') && pageNames.has(cantonese) ? cantonese : english;
        if (!pageNames.has(targetName)) throw new Error('Unknown wiki page: ' + href);
        targets.set(href, wikiPage(targetName).slice(0, -3) + suffix);
      } else {
        if (!resolved.endsWith('.md')) throw new Error('Expected a documentation article link: ' + href);
        await localFile(resolved);
        targets.set(href, publicDocs + siteRoute(resolved) + suffix);
      }
    }

    const rendered = markdown.replace(inlineLink, (whole, opening, href, closing) =>
      targets.has(href) ? opening + targets.get(href) + closing : whole);
    const counterpart = name.endsWith('.yue.md') ? name.replace(/\.yue\.md$/, '.md') : name.replace(/\.md$/, '.yue.md');
    if (!pageNames.has(counterpart)) throw new Error('Missing wiki translation counterpart for ' + name);
    const otherLanguage = name.endsWith('.yue.md') ? 'English' : '繁體中文';
    const bytes = Buffer.from(rendered.trimEnd() + '\n\n[' + otherLanguage + '](' + wikiPage(counterpart).slice(0, -3) + ')\n');
    files.set(wikiPage(name), { source, bytes });
  }

  const manifest = {
    schema: 'material-vm-labs/wiki-bundle/1',
    wikiRepository,
    publicationState: 'local-preparation-only',
    files: [],
  };
  const output = path.resolve(outputDirectory);
  await mkdir(output);
  for (const filename of [...files.keys()].sort()) {
    const { source, bytes } = files.get(filename);
    const destination = path.join(output, 'wiki', filename);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: 'wx' });
    manifest.files.push({ path: filename, source: 'docs/' + source, bytes: bytes.length, sha256: hash(bytes) });
  }
  await writeFile(path.join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv.length !== 3) {
    console.error('Usage: node scripts/build-wiki-bundle.mjs <new-output-directory>');
    process.exitCode = 1;
  } else {
    try {
      const manifest = await buildWikiBundle(process.argv[2]);
      console.log('Prepared ' + manifest.files.length + ' wiki files and manifest. No publication was attempted.');
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}