import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const repository = 'Ding-Ding-Projects/material-vm-labs';
const dedicatedGroup = 'mvl-public-build';
const workflows = ['build.yml', 'release.yml', 'pages.yml'].map((name) => repository + '/.github/workflows/' + name + '@refs/heads/main');
const platforms = {
  windows: { hosted: 'windows-2025', dedicated: 'mvl-public-windows' },
  linux: { hosted: 'ubuntu-24.04', dedicated: 'mvl-public-linux' },
};
const labelNames = (runner) => (runner.labels || []).map(({ name }) => name.toLowerCase());
const hasLabels = (runner, labels) => labels.every((label) => labelNames(runner).includes(label));

const trustedProductEvent = ({ repo, owner, ref, workflow, event }) => repo === repository &&
  owner === 'Ding-Ding-Projects' && ref === 'refs/heads/main' && workflows.includes(workflow) &&
  ['push', 'workflow_dispatch'].includes(event);

export function observeRunnerInventory(context, api) {
  if (!Object.hasOwn(platforms, context.platform)) throw new Error('Unknown runner platform');
  const hosted = platforms[context.platform].hosted;
  const result = { target: hosted, choice: hosted, group: '', repositoryRunners: null, eligibleGroupRunners: null };
  if (!trustedProductEvent(context)) return { ...result, reason: 'The event is outside the repository inventory scope.' };
  try {
    const count = api('repos/' + context.repo + '/actions/runners?per_page=1', false, '.total_count');
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid aggregate count');
    return { ...result, repositoryRunners: count, reason: 'Repository inventory was read. Dedicated selection was outside the approved protected-runner scope.' };
  } catch {
    return { ...result, reason: 'Repository runner inventory was unavailable to the default workflow token.' };
  }
}

function records(pages, property) {
  if (!Array.isArray(pages) || !pages.length || pages.some((page) => !Array.isArray(page[property]))) {
    throw new Error('Incomplete inventory');
  }
  const entries = pages.flatMap((page) => page[property]);
  if (pages[0].total_count !== entries.length) throw new Error('Inventory changed while paging');
  return entries;
}

export function selectRunner({ platform, repo, owner, ref, protectedRef, workflow, event, actor, triggeringActor, groupId }, api) {
  if (!Object.hasOwn(platforms, platform)) throw new Error('Unknown runner platform');
  const { hosted, dedicated } = platforms[platform];
  const result = { target: hosted, group: '', choice: hosted, reason: '', repositoryRunners: null, eligibleGroupRunners: null };
  const fallback = (reason) => ({ ...result, reason });
  if (!trustedProductEvent({ repo, owner, ref, workflow, event }) || !protectedRef ||
      !/^[A-Za-z0-9-]{1,39}$/.test(actor) || actor !== triggeringActor) {
    return fallback('The event is outside the trusted protected-branch scope.');
  }

  let repoRunners;
  try {
    repoRunners = records(api('repos/' + repo + '/actions/runners', true), 'runners');
    result.repositoryRunners = repoRunners.length;
  } catch {
    return fallback('Repository runner inventory was unavailable.');
  }

  let groups;
  try {
    groups = records(api('orgs/' + owner + '/actions/runner-groups', true), 'runner_groups');
  } catch {
    return fallback('Organization runner-group eligibility was unavailable.');
  }
  if (!repoRunners.length) return fallback('The repository has no eligible self-hosted runner registrations.');
  if (!/^[1-9]\d{0,14}$/.test(groupId)) return fallback('No dedicated public runner group was approved for this repository.');

  try {
    const caller = api('repos/' + repo + '/collaborators/' + actor + '/permission');
    if (!['admin', 'maintain'].includes(caller.permission)) return fallback('The dispatch actor is outside the approved owner roles.');
    const approved = groups.filter(({ id }) => String(id) === groupId);
    const nameMatches = groups.filter(({ name }) => typeof name === 'string' && name.toLowerCase() === dedicatedGroup);
    const group = approved[0];
    if (approved.length !== 1 || nameMatches.length !== 1 || group.name !== dedicatedGroup || group.inherited !== false ||
        group.visibility !== 'selected' || group.allows_public_repositories !== true ||
        group.restricted_to_workflows !== true || !Array.isArray(group.selected_workflows) ||
        !group.selected_workflows.includes(workflow) || group.selected_workflows.some((name) => !workflows.includes(name))) {
      return fallback('The approved runner group does not restrict access to the expected workflows.');
    }
    const endpoint = 'orgs/' + owner + '/actions/runner-groups/' + groupId;
    const repos = records(api(endpoint + '/repositories', true), 'repositories');
    if (repos.length !== 1 || repos[0].full_name !== repo) return fallback('The runner group is not dedicated to this repository.');
    const groupRunners = records(api(endpoint + '/runners', true), 'runners');
    const labels = ['self-hosted', platform, 'x64', dedicated, 'mvl-public-isolated', 'mvl-public-build-capacity'];
    const matching = repoRunners.filter((runner) => hasLabels(runner, labels));
    const eligible = matching.filter((runner) => {
      const member = groupRunners.find(({ id }) => id === runner.id);
      return member && [runner, member].every((entry) => entry.os === platform && entry.status === 'online' &&
        entry.busy === false && hasLabels(entry, labels) && !labelNames(entry).includes('material-vm-labs'));
    });
    result.eligibleGroupRunners = eligible.length;
    if (!eligible.length || eligible.length !== matching.length) {
      return fallback('No unambiguous set of online, idle, eligible runners matched the required platform and capacity.');
    }
    return { ...result, target: labels, group: dedicatedGroup, choice: 'dedicated self-hosted runner', reason: 'Repository and group access, platform, isolation labels, and live idle capacity were verified.' };
  } catch {
    return fallback('Runner-group membership, actor permission or capacity could not be verified.');
  }
}

function ghApi(endpoint, paginate, query) {
  const args = ['api', endpoint, ...(paginate ? ['--paginate', '--slurp'] : []), ...(query ? ['--jq', query] : [])];
  return JSON.parse(execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 }));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  const decide = env.MVL_APPROVED_INVENTORY === 'true' ? selectRunner : observeRunnerInventory;
  const result = decide({
    platform: process.argv[2], repo: env.GITHUB_REPOSITORY, owner: env.GITHUB_REPOSITORY_OWNER,
    ref: env.GITHUB_REF, protectedRef: env.GITHUB_REF_PROTECTED === 'true', workflow: env.GITHUB_WORKFLOW_REF,
    event: env.GITHUB_EVENT_NAME, actor: env.GITHUB_ACTOR, triggeringActor: env.MVL_TRIGGERING_ACTOR,
    groupId: env.MVL_PUBLIC_RUNNER_GROUP_ID,
  }, ghApi);
  appendFileSync(env.GITHUB_OUTPUT, 'group=' + result.group + '\nlabels=' + (result.group ? JSON.stringify(result.target) : '') + '\n');
  appendFileSync(env.GITHUB_STEP_SUMMARY, [
    '## Runner selection', '', '- Selected: ' + result.choice, '- Reason: ' + result.reason,
    '- Repository runners: ' + (result.repositoryRunners ?? 'unavailable'),
    '- Eligible idle group runners: ' + (result.eligibleGroupRunners ?? 'unavailable'), '',
  ].join('\n'));
}
