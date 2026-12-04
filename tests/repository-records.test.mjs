// Repository-side pieces of three features that finish outside this repository: the GitHub
// records check (Discussions and a linked Project), the screen recording script, and the
// repository's operational skill. None of these tests call GitHub or start an app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate } from '../scripts/check-github-records.mjs';
import { PLANS, buildReceipt, ffmpegArgs, parseArgs, MAX_BYTES } from '../scripts/record-app.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const healthy = () => ({
  hasDiscussionsEnabled: true,
  discussionCategories: { nodes: [{ name: 'Announcements', slug: 'announcements' }, { name: 'General', slug: 'general' }] },
  discussions: { nodes: [
    { number: 12, title: 'Changelog: v0.1.0-build00052-build.52', category: { slug: 'announcements' } },
    { number: 9, title: 'Changelog: v0.1.0-build00051-build.51', category: { slug: 'announcements' } },
    { number: 10, title: 'Progress: layout probe', category: { slug: 'general' } }
  ] },
  pinnedDiscussions: { nodes: [{ discussion: { number: 12 } }] },
  releases: { nodes: [{ tagName: 'v0.1.0-build00052-build.52', isDraft: false }, { tagName: 'v0.1.0-build00051-build.51', isDraft: false }, { tagName: 'draft-1', isDraft: true }] },
  projectsV2: { nodes: [{ number: 3, title: 'Material VM Labs', closed: false }] }
});

test('the GitHub records check passes a complete snapshot', () => {
  const r = evaluate(healthy());
  assert.equal(r.ok, true, JSON.stringify(r.checks));
  assert.equal(r.checks.length, 6);
});

test('each missing GitHub record turns its own check red', () => {
  const cases = [
    ['discussions-enabled', (s) => { s.hasDiscussionsEnabled = false; }],
    ['announcements-category', (s) => { s.discussionCategories.nodes.shift(); }],
    ['progress-category', (s) => { s.discussionCategories.nodes.pop(); }],
    ['one-announcement-per-release', (s) => { s.discussions.nodes.splice(1, 1); }],
    ['one-announcement-per-release', (s) => { s.discussions.nodes.push({ number: 8, title: 'Changelog again: v0.1.0-build00051-build.51', category: { slug: 'announcements' } }); }],
    ['newest-announcement-pinned', (s) => { s.pinnedDiscussions.nodes = [{ discussion: { number: 9 } }]; }],
    ['project-linked', (s) => { s.projectsV2.nodes[0].closed = true; }]
  ];
  for (const [id, change] of cases) {
    const s = healthy(); change(s);
    const r = evaluate(s);
    assert.equal(r.ok, false, id);
    assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => c.id), [id]);
  }
  assert.equal(evaluate(null).ok, false);
});

test('the Discussion templates exist for announcements and rolling progress', () => {
  for (const f of ['announcements.yml', 'general.yml']) {
    const text = fs.readFileSync(path.join(root, '.github/DISCUSSION_TEMPLATE', f), 'utf8');
    assert.match(text, /^title: /m);
    assert.match(text, /^body:/m);
  }
});

test('the recording script refuses bad input and never reads a screen device', () => {
  assert.throws(() => parseArgs([]), /--exe/);
  assert.throws(() => parseArgs(['--exe', 'x.exe', '--app', 'desktop']), /--app must be one of/);
  assert.equal(parseArgs(['--plan']).plan, true);
  const args = ffmpegArgs('/tmp/f', '/tmp/o.webm');
  assert.ok(!args.some((a) => /gdigrab|x11grab|avfoundation|dshow|desktop/.test(a)));
  assert.ok(args.includes('-an'));
  for (const steps of Object.values(PLANS)) assert.ok(steps.length >= 3 && steps.every((s) => s.say && s.wait > 0));
});

test('a recording receipt needs real hashes, frames and a small file', () => {
  const ok = { app: 'manager', commit: 'a'.repeat(40), exeSha256: 'b'.repeat(64), recordingSha256: 'c'.repeat(64), bytes: 1000, frames: 30, startedAt: 't0', finishedAt: 't1', steps: PLANS.manager };
  assert.match(buildReceipt(ok).method, /never a monitor capture/);
  assert.throws(() => buildReceipt({ ...ok, frames: 0 }), /no frames/);
  assert.throws(() => buildReceipt({ ...ok, bytes: MAX_BYTES + 1 }), /keep it under/);
  assert.throws(() => buildReceipt({ ...ok, commit: 'main' }), /full hash/);
});

test('the operational skill has its sections and only names scripts that exist', () => {
  const file = path.join(root, '.claude/skills/material-vm-labs-operations/SKILL.md');
  const text = fs.readFileSync(file, 'utf8');
  const front = /^---\nname: ([a-z0-9-]+)\ndescription: >-\n([\s\S]+?)\n---\n/.exec(text);
  assert.ok(front, 'front matter with name and description');
  assert.equal(front[1], path.basename(path.dirname(file)));
  assert.ok(front[2].length > 80 && front[2].length < 1024);
  for (const h of ['Build', 'Test', 'Release', 'Verify', 'Recover']) assert.match(text, new RegExp(`^## ${h}$`, 'm'));
  for (const [, p] of text.matchAll(/node (scripts\/[a-z0-9-]+\.mjs)/g)) assert.ok(fs.existsSync(path.join(root, p)), p);
  for (const [, p] of text.matchAll(/`((?:tests|docs|verification|\.github\/workflows)\/[A-Za-z0-9./-]+\.(?:mjs|ps1|md|yml|json))`/g)) assert.ok(fs.existsSync(path.join(root, p)), p);
});
