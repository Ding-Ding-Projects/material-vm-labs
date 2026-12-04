#!/usr/bin/env node
// check-github-records.mjs: checks the repository's GitHub records that live outside Git:
// Discussions (one changelog Announcement per release, the newest pinned, a General category for
// rolling task progress) and a GitHub Project linked to the repository.
//
//   node scripts/check-github-records.mjs [--repo owner/name] [--releases 20] [--json]
//
// It reads through the GitHub CLI (`gh api graphql`), so it needs `gh auth status` to pass. It
// only reads; it never creates a Discussion, a category, a pin or a Project. Exit codes: 0 every
// check passed, 1 a check failed, 3 the check could not run (no gh, not signed in, no access).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const QUERY = `query($owner:String!,$name:String!,$releases:Int!){repository(owner:$owner,name:$name){
hasDiscussionsEnabled
discussionCategories(first:50){nodes{name slug}}
discussions(first:100,orderBy:{field:CREATED_AT,direction:DESC}){nodes{number title createdAt category{slug}}}
pinnedDiscussions(first:10){nodes{discussion{number title category{slug}}}}
releases(first:$releases,orderBy:{field:CREATED_AT,direction:DESC}){nodes{tagName isDraft}}
projectsV2(first:20){nodes{number title url closed}}}}`;

// Judges one snapshot of the GraphQL answer above. Pure, so it is tested without GitHub.
export function evaluate(repo) {
  const checks = [];
  const add = (id, ok, detail) => checks.push({ id, ok, detail });
  if (!repo) return { ok: false, checks: [{ id: 'repository', ok: false, detail: 'The repository was not found or is not visible to this account.' }] };
  add('discussions-enabled', repo.hasDiscussionsEnabled === true, repo.hasDiscussionsEnabled ? 'Discussions are on.' : 'Discussions are off. The owner turns them on in Settings, General, Features.');
  const slugs = new Set((repo.discussionCategories?.nodes || []).map((c) => c.slug));
  add('announcements-category', slugs.has('announcements'), slugs.has('announcements') ? 'An Announcements category exists.' : 'There is no Announcements category.');
  add('progress-category', slugs.has('general'), slugs.has('general') ? 'A General category exists for rolling task progress.' : 'There is no General category for task progress.');
  const announcements = (repo.discussions?.nodes || []).filter((d) => d.category?.slug === 'announcements');
  const tags = (repo.releases?.nodes || []).filter((r) => !r.isDraft).map((r) => r.tagName);
  const missing = [], duplicated = [];
  for (const tag of tags) {
    const n = announcements.filter((d) => d.title.includes(tag)).length;
    if (n === 0) missing.push(tag); else if (n > 1) duplicated.push(tag);
  }
  add('one-announcement-per-release', tags.length > 0 && !missing.length && !duplicated.length,
    !tags.length ? 'There are no published releases to match.' : `${tags.length - missing.length - duplicated.length} of ${tags.length} recent releases have exactly one Announcement.${missing.length ? ` Missing: ${missing.join(', ')}.` : ''}${duplicated.length ? ` More than one: ${duplicated.join(', ')}.` : ''}`);
  const newest = announcements.reduce((a, d) => (!a || d.number > a.number ? d : a), null);
  const pinned = (repo.pinnedDiscussions?.nodes || []).map((p) => p.discussion?.number);
  add('newest-announcement-pinned', !!newest && pinned.includes(newest.number), !newest ? 'There is no Announcement to pin.' : pinned.includes(newest.number) ? `#${newest.number} is pinned.` : `#${newest.number} (${newest.title}) is not pinned.`);
  const projects = (repo.projectsV2?.nodes || []).filter((p) => !p.closed);
  add('project-linked', projects.length > 0, projects.length ? `Linked: ${projects.map((p) => `${p.title} (#${p.number})`).join(', ')}.` : 'No open GitHub Project is linked to this repository.');
  return { ok: checks.every((c) => c.ok), checks };
}

function gh(args) { return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }

function main(argv) {
  const opt = { releases: 20 };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--repo') opt.repo = argv[++i];
    else if (argv[i] === '--releases') opt.releases = Number(argv[++i]);
    else if (argv[i] === '--json') opt.json = true;
    else { console.error(`Unknown argument ${argv[i]}`); return 2; }
  }
  if (!Number.isInteger(opt.releases) || opt.releases < 1 || opt.releases > 100) { console.error('--releases must be 1 to 100.'); return 2; }
  let repoName = opt.repo;
  try {
    gh(['auth', 'status']);
    if (!repoName) repoName = gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
  } catch {
    console.error('Waiting: the GitHub CLI is missing or not signed in, so the GitHub records cannot be read. Run it again after `gh auth status` passes.');
    return 3;
  }
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repoName || '')) { console.error('--repo must look like owner/name.'); return 2; }
  const [owner, name] = repoName.split('/');
  let data;
  try { data = JSON.parse(gh(['api', 'graphql', '-f', `query=${QUERY}`, '-F', `owner=${owner}`, '-F', `name=${name}`, '-F', `releases=${opt.releases}`])); } catch (e) {
    console.error(`Waiting: GitHub did not answer the read (${String(e.stderr || e.message).split('\n')[0]}).`);
    return 3;
  }
  const result = evaluate(data?.data?.repository);
  if (opt.json) console.log(JSON.stringify({ repository: repoName, ...result }, null, 2));
  else for (const c of result.checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.id}: ${c.detail}`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
