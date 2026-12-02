import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(root, 'companion/renderer/shared/fonts');
const manifestPath = path.join(root, 'scripts/fonts-manifest.json');
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const designs = {
  'faces.css': 'design/canvases/02-material-vm-labs-expressive/Appearance.dc.html',
  'faces-compact.css': 'design/canvases/01-material-vm-labs/Main.dc.html',
};
const localeSheet = 'faces-hk.css';
const localeFontUrl = 'https://fonts.googleapis.com/css2?family=Noto+Sans+HK:wght@100..900&display=swap';
const sources = { ...designs, [localeSheet]: null };
const expectedFaceCounts = {
  'faces.css': new Map([["Roboto Flex|100 1000", 6], ["Roboto Mono|400", 6], ["Roboto Mono|500", 6], ["Roboto Mono|700", 6]]),
  'faces-compact.css': new Map([["Roboto Flex|300 800", 6], ["Roboto Mono|400", 6], ["Roboto Mono|500", 6], ["Roboto Mono|700", 6]]),
  'faces-hk.css': new Map([["Noto Sans HK|100 900", 109]]),
};
const licenses = ['OFL-Roboto-Flex.txt', 'OFL-Roboto-Mono.txt', 'OFL-Noto-Sans-HK.txt'];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const normalizedText = (file) => fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

function designUrl(file) {
  const html = fs.readFileSync(path.join(root, file), 'utf8');
  const url = html.match(/href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)"/)?.[1];
  if (!url) throw new Error(`Missing Google Fonts request in ${file}`);
  return url.replaceAll('&amp;', '&');
}

function sourceFiles(css, sheet) {
  const faces = css.match(/@font-face\s*\{[^}]+\}/g) ?? [];
  const expected = expectedFaceCounts[sheet];
  const counts = new Map();
  const declarations = new Set();
  const files = faces.map((face) => {
    const src = [...face.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^\s)]+)\)\s+format\('woff2'\)/g)];
    const family = face.match(/font-family:\s*'([^']+)';/)?.[1];
    const weight = face.match(/font-weight:\s*(\d+(?:\s+\d+)?);/)?.[1];
    const range = face.match(/unicode-range:\s*(U\+[^;]+);/i)?.[1];
    if (src.length !== 1 || !family || !weight || !range) {
      throw new Error(`Unrecognized Google Fonts declaration: ${face}`);
    }
    const key = `${family}|${weight}`;
    const declaration = `${key}|${range}`;
    if (declarations.has(declaration)) throw new Error(`Duplicate font range in ${sheet}: ${key}`);
    declarations.add(declaration);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    return { url: src[0][1], variable: /(?:font-weight|font-stretch):\s*\d+%?\s+\d+%?;/.test(face) };
  });
  if (counts.size !== expected.size || [...expected].some(([key, count]) => counts.get(key) !== count)) {
    throw new Error(`Incomplete or changed font face inventory for ${sheet}`);
  }
  if ([...css.matchAll(/url\(/g)].length !== files.length) {
    throw new Error(`Unexpected URL outside the expected font declarations in ${sheet}`);
  }
  return files;
}

function checkVariation(bytes, variable, url) {
  if (bytes.length < 48 || bytes.toString('ascii', 0, 4) !== 'wOF2' || bytes.readUInt32BE(8) !== bytes.length) {
    throw new Error(`Invalid WOFF2 file: ${url}`);
  }
  let offset = 48;
  let hasFvar = false;
  function skipLength() {
    for (let i = 0; i < 5 && offset < bytes.length; i++) {
      if ((bytes[offset++] & 0x80) === 0) return;
    }
    throw new Error(`Invalid WOFF2 table length: ${url}`);
  }
  for (let i = 0; i < bytes.readUInt16BE(12); i++) {
    if (offset >= bytes.length) throw new Error(`Truncated WOFF2 table directory: ${url}`);
    const flags = bytes[offset++];
    const tag = flags & 63;
    const version = flags >>> 6;
    const customTag = tag === 63 ? bytes.toString('ascii', offset, offset + 4) : '';
    if (tag === 63) offset += 4;
    hasFvar ||= tag === 47 || customTag === 'fvar';
    skipLength();
    const isGlyfOrLoca = tag === 10 || tag === 11 || customTag === 'glyf' || customTag === 'loca';
    if (isGlyfOrLoca ? version !== 3 : version !== 0) skipLength();
  }
  if (variable && !hasFvar) throw new Error(`Variable declaration lacks an fvar table: ${url}`);
}

async function download(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  }).catch((error) => {
    throw new Error(`Font download failed for ${url}: ${error.message}`, { cause: error });
  });
  if (!response.ok) throw new Error(`Font download failed for ${url}: HTTP ${response.status}`);
  return response;
}

const localCss = (css, files) => css.replace(/url\((https:\/\/fonts\.gstatic\.com\/[^\s)]+)\)/g, (_, url) => `url("./${files[url].file}")`);

async function vendor() {
  const manifest = { version: 1, userAgent, sources: {}, files: {}, licenses: {} };
  const staged = new Map();
  for (const [sheet, design] of Object.entries(sources)) {
    const url = design ? designUrl(design) : localeFontUrl;
    const css = (await (await download(url)).text()).replaceAll('\r\n', '\n');
    manifest.sources[sheet] = { design, url, css };
    const faces = [...new Map(sourceFiles(css, sheet).map((face) => [face.url, face])).values()];
    const missing = faces.filter(({ url: font }) => !manifest.files[font]);
    for (let i = 0; i < missing.length; i += 8) {
      await Promise.all(missing.slice(i, i + 8).map(async ({ url: font, variable }) => {
        const bytes = Buffer.from(await (await download(font)).arrayBuffer());
        checkVariation(bytes, variable, font);
        const sha256 = digest(bytes);
        const file = `${sha256.slice(0, 24)}.woff2`;
        manifest.files[font] = { file, sha256 };
        staged.set(file, bytes);
      }));
    }
    staged.set(sheet, localCss(css, manifest.files));
  }
  for (const file of licenses) manifest.licenses[file] = digest(normalizedText(path.join(directory, file)));
  const previous = fs.existsSync(manifestPath)
    ? Object.values(JSON.parse(normalizedText(manifestPath)).files).map(({ file }) => file)
    : ['RobotoFlex-latin.woff2', 'RobotoMono-400-latin.woff2', 'RobotoMono-500-latin.woff2'];
  const stale = new Set(previous.filter((file) => /^[A-Za-z0-9-]+\.woff2$/.test(file) && !staged.has(file)));
  for (const file of fs.readdirSync(directory)) {
    if (file.endsWith('.woff2') && !staged.has(file) && !stale.has(file)) {
      throw new Error(`Unmanaged WOFF2 file in font directory: ${file}`);
    }
  }
  // Fetch and validate the complete provider response before changing any checked-in file.
  for (const [file, contents] of staged) fs.writeFileSync(path.join(directory, file), contents);
  manifest.files = Object.fromEntries(Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  for (const file of stale) fs.rmSync(path.join(directory, file), { force: true });
  verifyVendoredFonts();
}

export function verifyVendoredFonts() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.version !== 1 || manifest.userAgent !== userAgent ||
      Object.keys(manifest.sources).length !== Object.keys(sources).length) {
    throw new Error('Font manifest format or source inventory differs');
  }
  const urls = new Set();
  for (const [sheet, design] of Object.entries(sources)) {
    const source = manifest.sources[sheet];
    if (!source || source.design !== design || source.url !== (design ? designUrl(design) : localeFontUrl)) {
      throw new Error(`Font source changed for ${sheet}`);
    }
    for (const { url, variable } of sourceFiles(source.css, sheet)) {
      const entry = manifest.files[url];
      if (!entry || !/^[a-f0-9]{64}$/.test(entry.sha256) || entry.file !== `${entry.sha256.slice(0, 24)}.woff2`) {
        throw new Error(`Missing or invalid font manifest entry: ${url}`);
      }
      const bytes = fs.readFileSync(path.join(directory, entry.file));
      if (digest(bytes) !== entry.sha256) throw new Error(`Font digest mismatch: ${entry.file}`);
      checkVariation(bytes, variable, url);
      urls.add(url);
    }
    if (fs.readFileSync(path.join(directory, sheet), 'utf8').replaceAll('\r\n', '\n') !== localCss(source.css, manifest.files)) {
      throw new Error(`Generated font stylesheet differs: ${sheet}`);
    }
  }
  const expectedFiles = new Set([...urls].map((url) => manifest.files[url].file));
  const actualFiles = fs.readdirSync(directory).filter((file) => file.endsWith('.woff2'));
  if (urls.size !== Object.keys(manifest.files).length ||
      actualFiles.length !== expectedFiles.size || actualFiles.some((file) => !expectedFiles.has(file))) {
    throw new Error('Bundled WOFF2 inventory differs from the font manifest');
  }
  for (const file of licenses) {
    const license = normalizedText(path.join(directory, file));
    if (digest(license) !== manifest.licenses[file] || !license.includes('SIL OPEN FONT LICENSE')) {
      throw new Error(`Missing or changed font license: ${file}`);
    }
  }
  return { files: expectedFiles.size, sources: Object.keys(sources).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length === 3 && process.argv[2] === '--refresh') await vendor();
  else if (process.argv.length !== 2) throw new Error('Usage: node scripts/vendor-fonts.mjs [--refresh]');
  const { files, sources } = verifyVendoredFonts();
  console.log(`Verified ${files} bundled font binaries from ${sources} pinned font requests.`);
}
