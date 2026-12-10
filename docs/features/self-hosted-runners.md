# Self-hosted runners for private repositories

A lab machine can host a GitHub Actions runner for one of your private repositories.

Status: **Shipped**.

## What it does

Inside the guest, the latest `actions/runner` release is downloaded, its SHA-256 checked against
the release notes and registered as a service. Labels are `self-hosted`, `Windows`, `X64`,
`material-vm-labs`, `mvl-<project>` and any you add. A machine hosting a runner is never reset by
`mvl build` or `mvl up`, so the runner is never orphaned.

## How to use it

```bat
gh api -X POST repos/owner/name/actions/runners/registration-token --jq .token | mvl runner add proof-1 --repo owner/name
mvl runner rm proof-1 --repo owner/name
```

Use it with `runs-on: [self-hosted, windows, material-vm-labs]`.

## Convert your workflows to run on it

Adding a runner does not change any workflow. `mvl runner convert` does that for you without
touching the originals: beside each workflow that has a Windows job it writes a copy named
`<name>.lab-runner.yml`.

```bat
mvl runner convert proof-1 --repo owner/name            :: copy, commit and push the copies to the default branch
mvl runner convert proof-1 --repo owner/name --run      :: ...and start each copy on the lab machine runner
mvl runner convert proof-1 --repo owner/name --push branch   :: commit on mvl/lab-runner-workflows and open a pull request
mvl runner convert proof-1 --repo owner/name --install-deps --run   :: also install the guest tools inside proof-1 first
```

In each copy:

- Windows jobs move to `[self-hosted, windows, material-vm-labs, ...]` with the machine's own labels.
  In a matrix such as `os: [windows-latest, ubuntu-latest]` with `runs-on: ${{ matrix.os }}`, only
  the Windows entries move, and added setup steps run only on Windows. Linux and macOS jobs, other
  expressions, runner groups and jobs already on a self-hosted runner keep their runner, and the
  output says why.
- GitHub's hosted Windows images come with Node.js, Python, .NET and Java and a fresh lab machine
  does not, so a converted job that calls one of them without setting it up gets the official setup
  action (`actions/setup-node`, `setup-python`, `setup-dotnet`, `setup-java`, `setup-go`) as its
  first step.
- Tools that have no setup action, such as Visual Studio Build Tools, CMake, PowerShell 7, Git
  Bash, WiX, NSIS, Inno Setup, 7-Zip, the GitHub CLI, Rust, Ruby or PHP, are listed. With
  `--install-deps` they are installed inside the lab machine, each with winget and then Chocolatey,
  and counted only when found afterwards; the result for every tool, with the route or each route's
  exit code, is read back from the guest. Docker (it needs nested virtualization), vcpkg (a Git
  checkout) and Chocolatey itself are named with the reason instead.
- The copy runs only when started by hand (`workflow_dispatch`, keeping any inputs the original
  declares), so it never runs twice beside the original. `--triggers keep` keeps the original
  triggers instead.

A copy is refreshed by running the command again; an unchanged copy is not committed again. Pushes
are never forced: a rejected push stops with its reason, and the pushed commit is read back from
GitHub. `--run` needs the copies on the default branch, because GitHub starts a hand-run workflow
only from there. Node.js runs the conversion; when it is missing, the pinned, verified copy is
fetched first. Only private repositories are accepted, the same as `mvl runner add`.


In the manager, **Runners → Run a repository's workflows on a lab machine** does the same with
pickers: the repository, the Windows lab machine, the triggers of the copies, and what to do with
them. **Preview the copies** writes them only in a private checkout and lists, per workflow, every
job that moved and every job that kept its runner, with the tools the lab machine needs; nothing
leaves this computer. **Convert and push** and **Convert and open a pull request** ask for the
two-key confirmation first, stream the command's output, and show the commit read back from GitHub.

## Security

Only private repositories are accepted: `mvl` reads the visibility with `gh` and refuses anything
else, including a repository whose visibility cannot be read. The registration token arrives on
standard input, reaches the guest only through the hypervisor's in-memory guest variable, is cleared
after use, and is never written to a file or a log.

## How it was checked

It has no recorded check yet on a real Windows host running a built release; that is listed under "Not yet verified" in the roadmap.

## Runner selection for this public project

The project's build, release and documentation build can select an idle, eligible runner before
scheduling their jobs. Pull requests and other events outside the trusted default-branch scope
use GitHub-hosted runners. The pinned defaults are Windows 2025 x64 and Ubuntu 24.04 x64. The
documentation deployment runs only on GitHub-hosted Ubuntu and keeps the deployment permissions
separate from the build. The golden-image builder always requires disposable GitHub-hosted Ubuntu
24.04, and checks the runner environment before reclaiming space.

Self-hosted selection is opt-in for the project owner. The group must be named mvl-public-build,
be dedicated to this repository and be restricted to the approved workflow files on protected main.
The scheduled job explicitly requires that group and the matching platform labels. The group ID is configured with
MVL_PUBLIC_RUNNER_GROUP_ID. The selector reads repository and organization inventory using the
GitHub CLI, verifies group access and the actor's role, and checks that every runner that matches the
target is online, idle, operating on the requested x64 platform, and in the approved group. Lab
runners registered by Material VM Labs stay private-only.

The reserved labels are mvl-public-windows or mvl-public-linux, plus mvl-public-isolated and
mvl-public-build-capacity. The owner applies the isolation and capacity labels only after
verifying the host is dedicated, can reach the required build services, has sufficient build
resources, and has no access to private infrastructure. The selector checks the live scheduler
state and labels. A runner may become busy or go offline after the check. GitHub does not reserve
capacity during inventory, so a selected job may wait for the approved group. Its target cannot
spill into another group.

On canonical main pushes and manual runs outside the protected selection route, the default
read-only workflow token requests only the repository's aggregate runner count. This works as an
attempt on unprotected main too. The workflow summary gives the pinned hosted choice and either
the verified count or the inventory-access limitation. Pull requests skip the inventory request.
For the opt-in route, configure the runner-inventory environment for protected main before setting
the group ID. If needed, set MVL_PROTECTED_RUNNER_INVENTORY_READ_TOKEN as a secret of that environment
with narrowly scoped, read-only repository administration and organization runner inventory
permissions. Keep it out of repository-level secrets. Only the opt-in selector uses it on
GitHub-hosted Ubuntu. The project never requests a broad token or changes runner
registrations, labels, or group settings.

## Suggested articles

- [Register a self-hosted runner](../runners/register.md)
- [Security model](../reference/security.md)
- [Create a lab machine with one command](lab-machines.md)
