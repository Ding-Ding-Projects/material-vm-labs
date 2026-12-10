#!/usr/bin/env node
// Writes site/release-manifest.json for a published release: reads the release with the GitHub CLI,
// downloads its Windows installer, and records it only when the downloaded file's SHA-256 equals the
// digest GitHub publishes for that asset. Usage: node scripts/write-release-manifest.mjs <tag> [owner/repo]
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateManifest } from './release-manifest.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const [tag, repoArg] = process.argv.slice(2);
const repo = repoArg || process.env.GITHUB_REPOSITORY || 'Ding-Ding-Projects/material-vm-labs';
if (!tag || !/^v\d+\.\d+\.\d+[\w.+-]*$/.test(tag) || !/^[\w.-]+\/[\w.-]+$/.test(repo)) { console.error('usage: node scripts/write-release-manifest.mjs <tag> [owner/repo]'); process.exit(2); }
const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const rel = JSON.parse(gh(['release', 'view', tag, '--repo', repo, '--json', 'tagName,name,isDraft,isPrerelease,publishedAt,assets']));
const asset = (rel.assets || []).find((a) => /Setup.*\.exe$/i.test(a.name));
if (!asset) { console.error(`${tag} has no Setup .exe asset.`); process.exit(1); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-release-'));
try {
  gh(['release', 'download', tag, '--repo', repo, '--pattern', asset.name, '--dir', dir]);
  const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, asset.name))).digest('hex');
  const m = { tag: rel.tagName, version: rel.tagName.replace(/^v/, ''), draft: rel.isDraft, prerelease: rel.isPrerelease, publishedAt: rel.publishedAt, verified: true, verifiedAt: new Date().toISOString(),
    assets: [{ role: 'installer', platform: 'windows-x64', name: asset.name, url: `https://github.com/${repo}/releases/download/${encodeURIComponent(rel.tagName)}/${encodeURIComponent(asset.name)}`, size: asset.size, sha256: sha, githubDigest: asset.digest || null }] };
  const v = validateManifest(m, repo);
  if (!v.ok) { console.error('Not written: ' + v.reason); process.exit(1); }
  fs.writeFileSync(path.join(root, 'site', 'release-manifest.json'), JSON.stringify(m, null, 2) + '\n');
  console.log(`Verified ${asset.name} (${sha}) for ${tag}; site/release-manifest.json written.`);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
