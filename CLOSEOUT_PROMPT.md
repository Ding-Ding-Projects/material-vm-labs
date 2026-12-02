# Closeout prompt

Copy the block below to continue the required-feature pass.

```text
Continue the required-feature implementation for Ding-Ding-Projects/material-vm-labs. The
December 1 pass started from main at f82c09787201c1207cf848c3938f57f4e756b8db, version
0.1.0. This SHA identifies the starting point. Read HANDOFF.md and ROADMAP.md at the current
candidate before deciding what has landed. AGENTS.md has the project rules and build entrypoints.
Use the maintainer's required-feature catalog to check applicability by surface. Compare it with
docs/features/README.md, the actual entrypoints, and the current verification records.

Begin with read-only checks. Run git status --short --untracked-files=all and git worktree list
before touching a checkout. Verify main with git ls-remote --exit-code origin refs/heads/main.
If the candidate has advanced, read its diff, handoff and evidence before editing or rerunning
checks. Preserve changes owned by other sessions. Use gh run list and gh release list for
discovery. Confirm exact candidate and release tag with gh run view and gh release view before
citing publication. A current release must be neither a draft nor a prerelease. Confirm the tag
resolves to the intended source, expected assets are downloadable, and their hashes agree.

Continue incomplete applicable features from the handoff. The implementation spans the PowerShell
CLI and TUI, the C# guest setup, the manager, documentation reader and build companion, and the
public documentation with its PDF edition. Keep counts grounded in those actual surfaces and
record each gap with its missing behavior or proof. On Windows use build.bat and build-installer.bat
for the supported build and packaging flow. For focused local checks use tests/run-tests.ps1 and
node --test tests/*.test.mjs. Use npm run build for the documentation and PDF builders after
acquiring the pinned dependencies through the documented route. Check the release, installer,
installed update, built interfaces, public documentation and PDF independently. Only carry a
prior verdict forward when it covers the source and behavior under review.

The November 30 domain-lab handoff records earlier VMware Workstation 26.0.1 proof for the domain
controller, user operations and Windows 11 domain join. The Configuration Manager retry outcome,
its client on a new member, Exchange, wizard steps 3 through 5 and the Add sub machine and Roles
screens were still open at that handoff. Re-read docs/features/domain-lab.md before following up.
Read an existing Configuration Manager log only on an authorized lab guest. Provisioning or
changing a host or guest requires its own authorization. Keep site and installer evidence free
of credentials and personal data. Publish only reviewed public material.

Before closeout, update HANDOFF.md, ROADMAP.md and this prompt with the exact source, checks run,
open gaps and the next safe action. Record the release and deployment separately using evidence
actually read back. Keep incomplete roadmap items open and record the verified main ref.
```
