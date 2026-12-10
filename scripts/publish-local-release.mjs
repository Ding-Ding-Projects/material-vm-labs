#!/usr/bin/env node
// Publishes a local build-installer.bat build as a normal GitHub release, the same way the release
// workflow does. Two steps, both refusing before anything is uploaded:
//   node scripts/publish-local-release.mjs --preflight            before building: gh present and signed in
//   node scripts/publish-local-release.mjs --started <ISO time>   after building: checks, publish, read back
// Refuses (exit 1, nothing uploaded) when gh is missing or signed out, the tracked tree has changes,
// HEAD is not the remote default branch, the tag already exists, or an expected installer file is
// missing. After creating the release it reads it back and requires a normal (not draft, not
// prerelease) release with every expected asset and the tag on HEAD; otherwise it exits 1.
// MVL_GH and MVL_GIT may name other gh and git programs (the tests use stand-ins).
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.MVL_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const GH = process.env.MVL_GH || 'gh';
const GIT = process.env.MVL_GIT || 'git';
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: false }); return { code: r.error ? -1 : r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() || (r.error ? r.error.message : '') }; };
const refuse = (why, fix) => { console.error(`Not published: ${why}${fix ? `\nFix: ${fix}` : ''}\nNothing was uploaded.`); process.exit(1); };
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };

function preflight() {
  const v = run(GH, ['--version']);
  if (v.code !== 0) refuse('the GitHub CLI (gh) is not installed or not on PATH.', 'install it from https://cli.github.com, then run build-installer.bat again.');
  const a = run(GH, ['auth', 'status']);
  if (a.code !== 0) refuse('the GitHub CLI is not signed in.', 'run "gh auth login" (see the sign-in guide in the docs), then run build-installer.bat again.');
}

// The files the hosted release attaches: dist zip, exe and pdf, and the Squirrel installer files.
function expectedAssets() {
  const dist = path.join(root, 'dist'); const inst = path.join(dist, 'installer'); const out = [];
  if (fs.existsSync(dist)) for (const f of fs.readdirSync(dist)) if (/\.(zip|exe|pdf)$/i.test(f) && fs.statSync(path.join(dist, f)).isFile()) out.push(path.join(dist, f));
  if (fs.existsSync(inst)) for (const f of fs.readdirSync(inst)) if (/\.(exe|nupkg)$/i.test(f) || f === 'RELEASES') out.push(path.join(inst, f));
  return out;
}

function publish() {
  preflight();
  const started = arg('--started') ? new Date(arg('--started')) : null;
  if (started && isNaN(started)) refuse('--started is not a date.', 'pass the time the build started, for example 2026-12-10T12:00:00Z.');
  const dirty = run(GIT, ['status', '--porcelain', '--untracked-files=no']);
  if (dirty.code !== 0) refuse('git could not read the working tree: ' + dirty.err);
  if (dirty.out) refuse('the tracked tree has changes that are not committed:\n' + dirty.out.split('\n').slice(0, 10).join('\n'), 'commit or stash them, push, then build again.');
  const repoJson = run(GH, ['repo', 'view', '--json', 'nameWithOwner,defaultBranchRef']);
  if (repoJson.code !== 0) refuse('gh could not read this repository: ' + repoJson.err);
  const repo = JSON.parse(repoJson.out); const branch = repo.defaultBranchRef && repo.defaultBranchRef.name;
  if (!branch || !/^[\w./-]+$/.test(branch)) refuse('the default branch could not be read.');
  const head = run(GIT, ['rev-parse', 'HEAD']).out;
  const remote = run(GIT, ['ls-remote', 'origin', `refs/heads/${branch}`]).out.split(/\s+/)[0];
  if (!/^[0-9a-f]{40}$/.test(head)) refuse('HEAD could not be read.');
  if (head !== remote) refuse(`HEAD ${head.slice(0, 12)} is not the remote ${branch} (${(remote || 'missing').slice(0, 12)}).`, `push your commits to ${branch} or check out the pushed ${branch}, then build again.`);
  const version = fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) refuse('VERSION is not a plain version number.');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '');
  const tag = arg('--tag') || `v${version}-local.${stamp}`;
  if (!/^v\d+\.\d+\.\d+[\w.+-]*$/.test(tag)) refuse('the tag is not a version tag.');
  if (run(GIT, ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`]).out) refuse(`the tag ${tag} already exists.`, 'build again (a new tag is made from the time), or remove the old tag yourself.');
  const files = expectedAssets();
  if (!files.some((f) => path.basename(f) === 'RELEASES') || !files.some((f) => /\.nupkg$/i.test(f)) || !files.some((f) => /Setup.*\.exe$/i.test(path.basename(f)))) refuse('the Squirrel installer files (Setup .exe, .nupkg and RELEASES) are not all in dist\\installer.', 'run build-installer.bat to the end first.');
  const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const lines = run(process.execPath, [path.join(root, 'scripts', 'count-lines.mjs')]);
  const end = new Date();
  const dur = started ? Math.round((end - started) / 1000) : null;
  const hh = (n) => String(n).padStart(2, '0');
  const notes = [
    `Material VM Labs ${version}, local build, commit \`${head}\`.`, '',
    'Built and published from a local build-installer.bat run.', '',
    'Unsigned build: Windows SmartScreen may warn because the files are not code-signed.', '',
    '| File | SHA-256 |', '| --- | --- |', ...files.map((f) => `| ${path.basename(f)} | ${sha(f)} |`), '',
    '## Lines of code', '', lines.code === 0 ? lines.out : 'The line counter did not run: ' + lines.err, '',
    started ? `Build started: ${started.toISOString().replace(/\.\d+Z$/, 'Z')}` : 'Build start time was not given.',
    `Build completed: ${end.toISOString().replace(/\.\d+Z$/, 'Z')}`,
    dur != null ? `Build duration: ${hh(Math.floor(dur / 3600))}:${hh(Math.floor(dur / 60) % 60)}:${hh(dur % 60)}` : '',
  ].join('\n');
  const notesFile = path.join(root, 'dist', 'local-release-notes.md'); fs.writeFileSync(notesFile, notes);
  const c = run(GH, ['release', 'create', tag, '--target', head, '--title', `Material VM Labs ${version} local build`, '--notes-file', notesFile, ...files]);
  if (c.code !== 0) { console.error('gh release create failed: ' + c.err); process.exit(1); }
  // Read back before saying published.
  const back = run(GH, ['release', 'view', tag, '--json', 'tagName,isDraft,isPrerelease,assets,url']);
  if (back.code !== 0) { console.error(`Created ${tag}, but reading it back failed: ${back.err}`); process.exit(1); }
  const r = JSON.parse(back.out); const names = new Set((r.assets || []).map((x) => x.name));
  const missing = files.map((f) => path.basename(f)).filter((n) => !names.has(n));
  const tagSha = run(GIT, ['ls-remote', 'origin', `refs/tags/${tag}`]).out.split(/\s+/)[0];
  const problems = [r.isDraft !== false && 'it is a draft', r.isPrerelease !== false && 'it is a prerelease', missing.length && 'missing assets: ' + missing.join(', '), tagSha !== head && `the tag points at ${(tagSha || 'nothing').slice(0, 12)}, not ${head.slice(0, 12)}`].filter(Boolean);
  if (problems.length) { console.error(`Created ${tag}, but the read-back failed: ${problems.join('; ')}.`); process.exit(1); }
  console.log(`Published and read back: ${r.url} (${files.length} files, tag ${tag} on ${head.slice(0, 12)}, normal release).`);
}

if (process.argv.includes('--preflight')) { preflight(); console.log('gh is installed and signed in.'); }
else publish();
