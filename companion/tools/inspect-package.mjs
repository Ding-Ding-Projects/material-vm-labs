import { createHash } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { basename, join, normalize, posix } from 'node:path';
import { extractFile } from '@electron/asar';
import unzipper from 'unzipper';

// The pinned Electron 45.3.4 Windows x64 upstream ZIP is 158,262,038 bytes.
// Half of that, rounded down to 75 MiB, allows for compression differences but rejects a bootstrap shell.
const minimumPackageBytes = 75 * 1024 ** 2;
const applications = ['manager', 'docs', 'build'];

function fileBytes(file) {
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size) throw new Error(`Missing or empty package file: ${file}`);
  return stat.size;
}

function archiveFile(archive, entry) {
  try {
    const contents = extractFile(archive, normalize(entry), false);
    if (!contents.length) throw new Error('empty file');
    return contents;
  } catch (error) {
    throw new Error(`${archive}: cannot read ${entry}: ${error.message}`, { cause: error });
  }
}

function localAsset(archive, owner, url) {
  if (url.startsWith('data:')) return null;
  if (/^(?:[a-z][a-z\d+.-]*:|\/|\\)/i.test(url)) throw new Error(`${owner}: nonlocal renderer asset ${url}`);
  const entry = posix.normalize(posix.join(posix.dirname(owner), url.split(/[?#]/, 1)[0]));
  if (entry.startsWith('../')) throw new Error(`${owner}: renderer asset escapes the package: ${url}`);
  return { entry, contents: archiveFile(archive, entry).toString('utf8') };
}

export function inspectApplication(archive, application, version, generatedDir) {
  const metadata = JSON.parse(archiveFile(archive, 'package.json').toString('utf8'));
  if (metadata.main !== `src/${application}/main.js` || metadata.version !== version) {
    throw new Error(`${archive}: expected the ${application} entry point at version ${version}`);
  }
  for (const surface of applications) {
    for (const file of ['main.js', 'preload.js']) archiveFile(archive, `src/${surface}/${file}`);
    const htmlPath = `renderer/${surface}/index.html`;
    const html = archiveFile(archive, htmlPath).toString('utf8');
    const assets = [...html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/gi)];
    if (!assets.length) throw new Error(`${archive}: no renderer assets declared by ${htmlPath}`);
    for (const [, url] of assets) {
      const asset = localAsset(archive, htmlPath, url);
      if (!asset?.entry.endsWith('.css')) continue;
      for (const [, cssUrl] of asset.contents.matchAll(/url\(\s*["']?([^"'\s)]+)["']?\s*\)/gi)) {
        localAsset(archive, asset.entry, cssUrl);
      }
    }
  }

  for (const file of ['docs.json', 'source-manifest.json', 'source.bundle.json']) {
    const packaged = archiveFile(archive, `generated/${file}`);
    if (!packaged.equals(readFileSync(join(generatedDir, file)))) {
      throw new Error(`${archive}: generated/${file} differs from the current build input`);
    }
  }
  const docs = JSON.parse(archiveFile(archive, 'generated/docs.json').toString('utf8'));
  const source = JSON.parse(archiveFile(archive, 'generated/source.bundle.json').toString('utf8'));
  if (docs.version !== version || !Array.isArray(docs.docs) || !docs.docs.length ||
      source.manifest?.version !== version || source.manifest?.commit !== docs.commit ||
      !source.files?.['build.bat'] || !source.files?.['build-installer.bat']) {
    throw new Error(`${archive}: missing or mismatched offline documentation and build source`);
  }
}

async function hashStream(stream) {
  const hash = createHash('sha256');
  for await (const bytes of stream) hash.update(bytes);
  return hash.digest('hex');
}

export async function inspectFullPackage(fullPackage, unpacked, required) {
  const { files } = await unzipper.Open.file(fullPackage);
  const entries = new Map();
  for (const entry of files) {
    if (entries.has(entry.path)) throw new Error(`${fullPackage}: duplicate entry ${entry.path}`);
    entries.set(entry.path, entry);
  }
  for (const name of required) {
    const packagePath = `lib/net45/${name}`;
    const entry = entries.get(packagePath);
    const diskPath = join(unpacked, name);
    if (!entry || entry.uncompressedSize !== fileBytes(diskPath)) {
      throw new Error(`${fullPackage}: missing or mismatched ${packagePath}`);
    }
    const [packedHash, looseHash] = await Promise.all([
      hashStream(entry.stream()),
      hashStream(createReadStream(diskPath))
    ]);
    if (packedHash !== looseHash) throw new Error(`${fullPackage}: bytes differ for ${packagePath}`);
  }
}

export async function inspectCompanionBuild({ mode, output, productName, version, generatedDir, artifacts }) {
  const unpacked = join(output, 'win-unpacked');
  const required = [
    `${productName}.exe`, 'resources/app.asar', 'icudtl.dat', 'resources.pak',
    'v8_context_snapshot.bin', 'snapshot_blob.bin', 'locales/en-US.pak', 'LICENSE.electron.txt',
    'LICENSES.chromium.html', 'chrome_100_percent.pak', 'chrome_200_percent.pak', 'ffmpeg.dll',
    'd3dcompiler_47.dll', 'dxcompiler.dll', 'vk_swiftshader.dll', 'vulkan-1.dll', 'vk_swiftshader_icd.json'
  ];
  for (const file of required) fileBytes(join(unpacked, file));
  inspectApplication(join(unpacked, 'resources/app.asar'), mode === 'installer' ? 'manager' : mode, version, generatedDir);

  const binaries = artifacts.filter((file) => /(?:\.exe|-full\.nupkg)$/i.test(file));
  const fullPackages = binaries.filter((file) => /-full\.nupkg$/i.test(file));
  if (binaries.filter((file) => /\.exe$/i.test(file)).length !== 1 ||
      fullPackages.length !== (mode === 'installer' ? 1 : 0)) {
    throw new Error(`${mode}: expected one executable and ${mode === 'installer' ? 'one' : 'no'} full Squirrel package`);
  }
  for (const file of binaries) {
    const bytes = fileBytes(file);
    if (bytes < minimumPackageBytes) throw new Error(`${file}: ${bytes} bytes is below the ${minimumPackageBytes}-byte runtime size floor`);
    console.log(`Package size: ${basename(file)} ${bytes} bytes (minimum ${minimumPackageBytes})`);
  }
  if (mode === 'installer') await inspectFullPackage(fullPackages[0], unpacked, required);
  console.log(`Package payload verified: ${mode}, ${version} (runtime, local renderer assets, documentation and source).`);
}
