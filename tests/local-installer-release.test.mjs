// The local build-installer.bat release gate, with stand-ins for gh and git: it refuses with nothing
// uploaded when gh is missing or signed out, the tracked tree has changes, HEAD is not the remote
// default branch, the tag exists, or installer files are missing; a good run creates a normal
// release with every file and reads it back; a bad read-back fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const root = path.resolve(import.meta.dirname, '..');
const HEAD = 'a'.repeat(40);

function setup() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lir-'));
  fs.mkdirSync(path.join(d, 'scripts')); fs.mkdirSync(path.join(d, 'dist', 'installer'), { recursive: true });
  fs.copyFileSync(path.join(root, 'scripts/publish-local-release.mjs'), path.join(d, 'scripts/publish-local-release.mjs'));
  fs.writeFileSync(path.join(d, 'scripts/count-lines.mjs'), "console.log('| Language | Lines |\\n| JS | 10 |')");
  fs.writeFileSync(path.join(d, 'VERSION'), '0.1.0\n');
  for (const f of ['installer/MaterialVmLabsSetup.exe', 'installer/RELEASES', 'installer/MaterialVmLabs-0.1.0-full.nupkg', 'mvl-0.1.0.zip']) fs.writeFileSync(path.join(d, 'dist', f), f);
  const state = path.join(d, 'state.json'); fs.writeFileSync(state, JSON.stringify({ uploads: [] }));
  const fake = (name, body) => { const js = path.join(d, name + '.mjs'); fs.writeFileSync(js, `import fs from 'node:fs'; const a = process.argv.slice(2); const S = JSON.parse(fs.readFileSync(${JSON.stringify(state)}, 'utf8')); const E = process.env; const save = () => fs.writeFileSync(${JSON.stringify(state)}, JSON.stringify(S));\n${body}`); const sh = path.join(d, name); fs.writeFileSync(sh, `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`); fs.chmodSync(sh, 0o755); return sh; };
  const gh = fake('gh', `
if (a[0] === '--version') { if (E.FAKE_NO_GH) process.exit(127); console.log('gh 2.60'); }
else if (a[0] === 'auth') { if (E.FAKE_SIGNED_OUT) { console.error('not logged in'); process.exit(1); } }
else if (a[0] === 'repo') console.log(JSON.stringify({ nameWithOwner: 'o/r', defaultBranchRef: { name: 'main' } }));
else if (a[0] === 'release' && a[1] === 'create') { const files = a.slice(a.indexOf('--notes-file') + 2); S.uploads.push({ tag: a[2], target: a[a.indexOf('--target') + 1], files: files.map((f) => f.split('/').pop()) }); S.tags = (S.tags || []).concat(a[2]); save(); }
else if (a[0] === 'release' && a[1] === 'view') { const u = S.uploads.find((x) => x.tag === a[2]); console.log(JSON.stringify({ tagName: a[2], isDraft: !!E.FAKE_DRAFT, isPrerelease: false, url: 'https://github.com/o/r/releases/tag/' + a[2], assets: u.files.filter((n) => !(E.FAKE_DROP && n === 'RELEASES')).map((name) => ({ name })) })); }
`);
  const git = fake('git', `
if (a[0] === 'status') console.log(E.FAKE_DIRTY ? ' M src/x.js' : '');
else if (a[0] === 'rev-parse') console.log('${HEAD}');
else if (a[0] === 'ls-remote' && a[1] === '--tags') console.log((E.FAKE_TAG_EXISTS || (S.tags || []).includes(a[3].replace('refs/tags/', ''))) ? '${'b'.repeat(40)}\\t' + a[3] : '');
else if (a[0] === 'ls-remote' && a[2].startsWith('refs/tags/')) console.log((S.tags || []).includes(a[2].replace('refs/tags/', '')) ? '${HEAD}\\t' + a[2] : '');
else if (a[0] === 'ls-remote') console.log((E.FAKE_BEHIND ? '${'c'.repeat(40)}' : '${HEAD}') + '\\trefs/heads/main');
`);
  const go = (env, extra = []) => spawnSync(process.execPath, [path.join(d, 'scripts/publish-local-release.mjs'), '--started', '2026-12-10T10:00:00Z', ...extra], { encoding: 'utf8', env: { ...process.env, MVL_ROOT: d, MVL_GH: gh, MVL_GIT: git, ...env } });
  const uploads = () => JSON.parse(fs.readFileSync(state, 'utf8')).uploads;
  return { d, go, uploads };
}

test('every refusal happens before anything is uploaded, and names the fix', () => {
  const t = setup();
  for (const [env, why] of [[{ FAKE_NO_GH: '1' }, /not installed/], [{ FAKE_SIGNED_OUT: '1' }, /not signed in/], [{ FAKE_DIRTY: '1' }, /tracked tree has changes/], [{ FAKE_BEHIND: '1' }, /is not the remote main/], [{ FAKE_TAG_EXISTS: '1' }, /already exists/]]) {
    const r = t.go(env);
    assert.equal(r.status, 1, JSON.stringify(env)); assert.match(r.stderr, why); assert.match(r.stderr, /Nothing was uploaded/);
  }
  fs.unlinkSync(path.join(t.d, 'dist/installer/RELEASES'));
  const r = t.go({}); assert.equal(r.status, 1); assert.match(r.stderr, /Squirrel installer files/);
  assert.deepEqual(t.uploads(), [], 'nothing was uploaded by any refusal');
});

test('a good run publishes a normal release bound to HEAD with every file, and reads it back', () => {
  const t = setup();
  const r = t.go({});
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Published and read back: https:\/\/github\.com\/o\/r\/releases\/tag\/v0\.1\.0-local\.\d{14} \(4 files/);
  const [u] = t.uploads();
  assert.equal(u.target, HEAD); assert.deepEqual(u.files.sort(), ['MaterialVmLabs-0.1.0-full.nupkg', 'MaterialVmLabsSetup.exe', 'RELEASES', 'mvl-0.1.0.zip']);
  const notes = fs.readFileSync(path.join(t.d, 'dist/local-release-notes.md'), 'utf8');
  assert.match(notes, /Unsigned build/); assert.match(notes, /\| RELEASES \| [0-9a-f]{64} \|/); assert.match(notes, /## Lines of code/); assert.match(notes, /Build started: 2026-12-10T10:00:00Z/); assert.match(notes, /Build duration: \d\d:\d\d:\d\d/);
});

test('a failed read-back exits non-zero instead of claiming success', () => {
  for (const env of [{ FAKE_DRAFT: '1' }, { FAKE_DROP: '1' }]) {
    const t = setup(); const r = t.go(env);
    assert.equal(r.status, 1); assert.match(r.stderr, /read-back failed: (it is a draft|missing assets: RELEASES)/);
    assert.doesNotMatch(r.stdout, /Published/);
  }
});

test('build-installer.bat checks gh before building and publishes after a local build, never in Actions', () => {
  const s = fs.readFileSync(path.join(root, 'build-installer.bat'), 'utf8');
  const pre = s.indexOf('gh auth status'), dl = s.indexOf('download-dependencies.bat" /s'), pub = s.indexOf('publish-local-release.mjs" --started');
  assert.ok(pre > 0 && pre < dl, 'gh is checked before anything is built');
  assert.ok(pub > s.indexOf('-Mode installer'), 'publishing comes after the installer build');
  assert.match(s, /GITHUB_ACTIONS%"=="true" set "LOCAL_PUBLISH=0"/);
});
