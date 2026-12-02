import { execFileSync } from 'node:child_process';

const ASSET = 'MaterialVmLabsSetup.exe';

export function installerFromRelease(repo, release) {
  const tag = release.tagName;
  if (release.isDraft !== false || release.isPrerelease !== false ||
      !/^v[0-9][A-Za-z0-9._-]*$/.test(tag) || !Array.isArray(release.assets)) {
    return { state: 'unavailable' };
  }
  const matches = release.assets.filter(asset => asset.name === ASSET);
  if (matches.length === 0) return { state: 'missing' };
  const [asset] = matches;
  if (matches.length !== 1 || asset.state !== 'uploaded' ||
      !Number.isSafeInteger(asset.size) || asset.size <= 0 ||
      !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
      asset.url !== `https://github.com/${repo}/releases/download/${tag}/${ASSET}`) {
    return { state: 'unavailable' };
  }
  return { state: 'verified', tag, url: asset.url, digest: asset.digest };
}

export function publishedInstaller(repo, query = args => JSON.parse(execFileSync('gh', args,
  { encoding: 'utf8', timeout: 12000, stdio: ['ignore', 'pipe', 'pipe'] }))) {
  try {
    const releases = query(['release', 'list', '--repo', repo, '--exclude-drafts',
      '--exclude-pre-releases', '--limit', '1', '--json', 'tagName']);
    if (Array.isArray(releases) && releases.length === 0) return { state: 'missing' };
    return installerFromRelease(repo, query(['release', 'view', '--repo', repo, '--json',
      'tagName,isDraft,isPrerelease,assets']));
  } catch {
    return { state: 'unavailable' };
  }
}
