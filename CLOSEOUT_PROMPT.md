# Closeout prompt

Copy the block below into a new session to finish the open work recorded in `HANDOFF.md`.

```text
Repository: material-vm-labs (branch main). Read HANDOFF.md (the 2026-11-30 Windows domain lab
section), AGENTS.md and docs/features/domain-lab.md first.

State: a guided Windows Server 2025 domain controller (mvl dc), a machine tree in the manager,
Windows 11 sub machines joined to the domain (mvl member) and domain users (mvl users, user-add,
user-reset, user-disable, user-enable) are proven on a real host with VMware Workstation 26.
One-click roles (mvl role <dc> configmgr|exchange) are built; the Configuration Manager retry was
in its prerequisites step when work stopped and its result is unknown.

Finish, one at a time, checking each by running it for real:
1. On the domain controller read C:\MaterialVmLabs\roles\configmgr.log. Rerun
   mvl role <dc> configmgr until it reports the role installed (every step is safe to rerun).
   Fix any failure at its cause, add a regression check, and record the result in the feature
   article's "What has been proven" table.
2. mvl member <dc> ws-02 and confirm the Configuration Manager client is installed and the
   manager shows the client chip.
3. If the host has about 60 GB free and 16 GB of memory to spare: mvl role <dc> exchange, then
   confirm mailboxes exist for the domain's users.
4. Drive wizard steps 3 to 5, the Add sub machine sheet and the Roles sheet in the real manager
   and fix anything broken; capture README screenshots only from a clean profile, with no private
   addresses in the picture.
5. Update docs/features/domain-lab.md (and .yue.md), ROADMAP.md and CHANGELOG.md to match.

Rules: plain English, never claim a check that was not run, keep everything unsigned and say so,
run tests/run-tests.ps1, node --test tests/*.test.mjs and the leak scan before committing, and
update HANDOFF.md at the end.
```
