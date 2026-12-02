import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { observeRunnerInventory, selectRunner } from '../scripts/select-runner.mjs';

const repo = 'Ding-Ding-Projects/material-vm-labs';
const scope = {
  platform: 'windows', repo, owner: 'Ding-Ding-Projects', ref: 'refs/heads/main',
  workflow: repo + '/.github/workflows/build.yml@refs/heads/main',
  protectedRef: true, event: 'push', actor: 'fixture-owner', triggeringActor: 'fixture-owner', groupId: '42',
};
const labels = ['self-hosted', 'windows', 'x64', 'mvl-public-windows', 'mvl-public-isolated', 'mvl-public-build-capacity'];
const runner = { id: 27, os: 'windows', status: 'online', busy: false, labels: labels.map((name) => ({ name })) };
const group = { id: 42, name: 'mvl-public-build', inherited: false, visibility: 'selected', allows_public_repositories: true, restricted_to_workflows: true, selected_workflows: [scope.workflow] };
const repoRunners = 'repos/' + repo + '/actions/runners';
const orgGroups = 'orgs/Ding-Ding-Projects/actions/runner-groups';
const groupRunners = orgGroups + '/42/runners';
const groupRepos = orgGroups + '/42/repositories';
const role = 'repos/' + repo + '/collaborators/fixture-owner/permission';

function fixture(overrides = {}) {
  const responses = {
    [repoRunners]: [{ total_count: 1, runners: [runner] }],
    [orgGroups]: [{ total_count: 1, runner_groups: [group] }],
    [groupRunners]: [{ total_count: 1, runners: [runner] }],
    [groupRepos]: [{ total_count: 1, repositories: [{ full_name: repo }] }],
    [role]: { permission: 'admin' },
    ...overrides,
  };
  return (endpoint) => {
    if (!Object.hasOwn(responses, endpoint) || responses[endpoint] instanceof Error) throw new Error('Unavailable');
    return responses[endpoint];
  };
}

test('a trusted protected workflow can select only a dedicated, eligible online and idle runner', () => {
  const selection = selectRunner(scope, fixture());
  assert.deepEqual(selection.target, labels);
  assert.equal(selection.group, 'mvl-public-build');
  assert.equal(selection.repositoryRunners, 1);
  assert.equal(selection.eligibleGroupRunners, 1);

  const workflow = repo + '/.github/workflows/pages.yml@refs/heads/main';
  const linuxLabels = labels.map((label) => label.replace('windows', 'linux'));
  const linuxRunner = { ...runner, os: 'linux', labels: linuxLabels.map((name) => ({ name })) };
  const inventory = [{ total_count: 1, runners: [linuxRunner] }];
  const linux = selectRunner({ ...scope, platform: 'linux', workflow }, fixture({
    [repoRunners]: inventory, [groupRunners]: inventory,
    [orgGroups]: [{ total_count: 1, runner_groups: [{ ...group, selected_workflows: [workflow] }] }],
  }));
  assert.equal(linux.group, 'mvl-public-build');
  assert.deepEqual(linux.target, linuxLabels);
});

test('PR, fork, arbitrary workflow, unprotected ref, and different rerun actor cannot enter dedicated inventory', () => {
  const forbiddenContexts = [
    { event: 'pull_request' }, { event: 'pull_request_target' }, { repo: 'fixture/fork' }, { protectedRef: false },
    { ref: 'refs/heads/other' }, { workflow: repo + '/.github/workflows/extra.yml@refs/heads/main' },
    { triggeringActor: 'other-user' },
  ];
  for (const change of forbiddenContexts) {
    const selection = selectRunner({ ...scope, ...change }, () => assert.fail('runner inventory must not be queried'));
    assert.equal(selection.target, 'windows-2025');
    assert.match(selection.reason, /outside the trusted/);
  }
});

test('zero registrations and unavailable inventory select pinned hosted platforms with fixed reasons', () => {
  const none = selectRunner(scope, fixture({ [repoRunners]: [{ total_count: 0, runners: [] }] }));
  assert.equal(none.target, 'windows-2025');
  assert.match(none.reason, /no eligible/);
  const denied = selectRunner({ ...scope, platform: 'linux' }, fixture({
    [repoRunners]: [{ total_count: 0, runners: [] }],
    [orgGroups]: new Error('private example server message'),
  }));
  assert.equal(denied.target, 'ubuntu-24.04');
  assert.equal(denied.repositoryRunners, 0);
  assert.match(denied.reason, /eligibility was unavailable/);
  assert.doesNotMatch(JSON.stringify(denied), /private example/);
  assert.equal(selectRunner(scope, fixture({ [repoRunners]: new Error() })).target, 'windows-2025');
  assert.equal(selectRunner(scope, fixture({ [repoRunners]: [{ total_count: 2, runners: [runner] }] })).target, 'windows-2025');
});

test('canonical unprotected main reads only the aggregate and always chooses a pinned hosted runner', () => {
  const unprotected = { ...scope, protectedRef: false };
  for (const event of ['push', 'workflow_dispatch']) {
    const selected = observeRunnerInventory({ ...unprotected, event }, (...args) => {
      assert.deepEqual(args, [repoRunners + '?per_page=1', false, '.total_count']);
      return 3;
    });
    assert.equal(selected.repositoryRunners, 3);
    assert.equal(selected.target, 'windows-2025');
    assert.equal(selected.group, '');
  }
  const inaccessible = observeRunnerInventory(unprotected, () => { throw new Error('raw permission response'); });
  assert.equal(inaccessible.repositoryRunners, null);
  assert.match(inaccessible.reason, /unavailable to the default workflow token/);
  assert.doesNotMatch(JSON.stringify(inaccessible), /raw permission response/);
  for (const context of [{ ...unprotected, event: 'pull_request' }, { ...unprotected, repo: 'other/fork' }]) {
    let queried = false;
    observeRunnerInventory(context, () => { queried = true; });
    assert.equal(queried, false);
  }
});

test('approval, group restrictions, repository, platform, label collisions and runner health must all match', () => {
  for (const state of [{ status: 'offline' }, { busy: true }, { os: 'linux' },
    { labels: runner.labels.filter(({ name }) => name !== 'x64') },
    { labels: [...runner.labels, { name: 'material-vm-labs' }] }]) {
    const inventory = [{ total_count: 1, runners: [{ ...runner, ...state }] }];
    assert.equal(selectRunner(scope, fixture({ [repoRunners]: inventory, [groupRunners]: inventory })).target, 'windows-2025');
  }
  const collision = [{ total_count: 2, runners: [runner, { ...runner, id: 28 }] }];
  const extraRepo = [{ total_count: 2, repositories: [{ full_name: repo }, { full_name: 'fixture/other' }] }];
  const unrestricted = [{ total_count: 1, runner_groups: [{ ...group, restricted_to_workflows: false }] }];
  for (const overrides of [{ [repoRunners]: collision }, { [groupRepos]: extraRepo }, { [orgGroups]: unrestricted },
    { [role]: { permission: 'write' } }, { [groupRunners]: new Error() }]) {
    assert.equal(selectRunner(scope, fixture(overrides)).target, 'windows-2025');
  }
  assert.equal(selectRunner({ ...scope, groupId: 'arbitrary-user-label' }, fixture()).target, 'windows-2025');
});

test('the scheduler group name must resolve to the one approved non-inherited group', () => {
  const unsafe = [
    [{ ...group, name: 'custom-group' }],
    [{ ...group, name: 'MVL-PUBLIC-BUILD' }],
    [{ ...group, inherited: true }],
    [group, { ...group, id: 43 }],
    [group, { ...group, id: 43, name: 'MVL-PUBLIC-BUILD', inherited: true }],
    [group, { ...group, name: 'another-group' }],
  ];
  for (const groups of unsafe) {
    const selection = selectRunner(scope, fixture({ [orgGroups]: [{ total_count: groups.length, runner_groups: groups }] }));
    assert.equal(selection.group, '');
    assert.equal(selection.target, 'windows-2025');
  }
});

test('packaging jobs consume the trusted selector and golden cleanup is explicitly hosted-only', () => {
  const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  for (const file of ['build.yml', 'release.yml', 'pages.yml']) {
    const workflow = read('.github/workflows/' + file);
    assert.match(workflow, /uses: \.\/\.github\/workflows\/select-runner\.yml/);
    assert.match(workflow, /github\.ref == 'refs\/heads\/main' && \(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\)/);
    assert.match(workflow, /runs-on:\s+group: mvl-public-build\s+labels: .*needs\.select-runner\.outputs\.labels/);
    assert.match(workflow, /runs-on: (windows-2025|ubuntu-24\.04)/);
    assert.doesNotMatch(workflow, /secrets\.MVL_.*INVENTORY/);
  }
  const selector = read('.github/workflows/select-runner.yml');
  assert.match(selector, /approved:[\s\S]*github\.ref == 'refs\/heads\/main' && github\.ref_protected[^\r\n]*workflow_dispatch[^\r\n]*github\.actor == github\.triggering_actor\s+environment: runner-inventory/);
  assert.match(selector, /secrets\.MVL_PROTECTED_RUNNER_INVENTORY_READ_TOKEN \|\| github\.token/);
  const observation = selector.split('  inventory:')[1].split('  approved:')[0];
  assert.match(observation, /!github\.ref_protected/);
  assert.doesNotMatch(observation, /secrets\.|environment:/);
  assert.doesNotMatch(selector.split('outputs:')[0], /secrets:/);
  const golden = read('src/MaterialVmLabs/Golden/template/golden-image.yml');
  assert.match(golden, /runs-on: ubuntu-24\.04/);
  assert.match(golden, /Require a disposable GitHub-hosted runner\s+if: runner\.environment != 'github-hosted'/);
  for (const cleanup of ['Free disk space', 'Remove verification files']) {
    assert.match(golden.split('- name: ' + cleanup)[1].split('- name: ')[0], /if: [^\r\n]*runner\.environment == 'github-hosted'/);
  }
});
