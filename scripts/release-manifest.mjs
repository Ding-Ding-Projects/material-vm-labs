// The verified installer the site may offer for download. The site carries a direct download
// button only when site/release-manifest.json (or the file named by MVL_RELEASE_MANIFEST) names a
// published release whose Windows installer was downloaded and checked against GitHub's own
// SHA-256 digest. Anything else (no file, a draft, a missing digest, a URL that is not the exact
// immutable asset address) gives no button: the site links to the releases page instead and says
// that no verified installer is published yet. Write the file with scripts/write-release-manifest.mjs.
import fs from 'node:fs';
import path from 'node:path';

export function validateManifest(m, repoName) {
  const no = (reason) => ({ ok: false, reason });
  if (!m || typeof m !== 'object') return no('There is no release manifest.');
  if (m.verified !== true) return no('The release manifest is not marked verified.');
  if (typeof m.tag !== 'string' || !/^v\d+\.\d+\.\d+[\w.+-]*$/.test(m.tag)) return no('The release tag is not a version tag.');
  if (m.draft || m.prerelease) return no('The release is a draft or a pre-release.');
  if (!Date.parse(m.verifiedAt || '') || !Date.parse(m.publishedAt || '')) return no('The release manifest has no publication or verification time.');
  const installer = (m.assets || []).find((a) => a && a.role === 'installer' && a.platform === 'windows-x64');
  if (!installer) return no('The release has no Windows installer.');
  const expected = `https://github.com/${repoName}/releases/download/${encodeURIComponent(m.tag)}/${encodeURIComponent(installer.name)}`;
  if (installer.url !== expected) return no('The installer URL is not the release asset\'s own address.');
  if (!/^[0-9a-f]{64}$/.test(installer.sha256 || '')) return no('The installer has no SHA-256.');
  if (installer.githubDigest !== 'sha256:' + installer.sha256) return no('The installer\'s SHA-256 does not match the digest GitHub publishes.');
  if (!(Number(installer.size) > 0)) return no('The installer has no size.');
  return { ok: true, version: String(m.version || m.tag.replace(/^v/, '')), tag: m.tag, publishedAt: m.publishedAt, verifiedAt: m.verifiedAt, installer: { name: installer.name, url: installer.url, sha256: installer.sha256, size: Number(installer.size) } };
}

export function readVerifiedRelease(root, repoName) {
  const file = process.env.MVL_RELEASE_MANIFEST || path.join(root, 'site', 'release-manifest.json');
  let m = null;
  try { m = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { ok: false, reason: 'No verified installer is published yet.' }; }
  return validateManifest(m, repoName);
}
