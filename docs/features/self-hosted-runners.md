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
