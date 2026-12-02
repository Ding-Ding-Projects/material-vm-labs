# Closeout prompt

Copy the block below into a new session to finish the open work recorded in `HANDOFF.md`.

```text
Repository: material-vm-labs (branch main). Read HANDOFF.md (the 2026-12-01 section), AGENTS.md,
docs/features/domain-lab.md and docs/features/golden-images.md first.

State: the Windows domain lab is proven on a real host (VMware Workstation 26): a domain controller
from the golden image, the Configuration Manager role (32.5 minutes), a sub machine that joined and got
its client by itself, and the Exchange role (installed, healthy, a message delivered; not yet run clean
from start to finish). Golden images have an Exchange kind (built on the runner, not yet downloaded), a
public download page, releases of the encrypted parts and an encrypted build report that the app hosts in
a container or opens as a desktop app. Everything is unsigned and says so.

Finish, one at a time, checking each by running it for real:
1. Install the newest release on a fresh Windows 11 test machine (not a host that keeps lab machines in
   its install folder). Check that the mvl command is on PATH after install, that an update keeps
   the entry, and that uninstalling removes only it and never touches the data folder.
2. Run the Exchange role again from a clean domain controller and record the real time; then download the
   Exchange golden image through the app, make a domain controller from it and run the role on it.
3. Check a failed build's report, the desktop report of a full-size image, and a personal vocabulary
   stored as repository secrets (ask the owner before uploading it).
4. Design boards for Home, Guides and the Suspended label, then build them on the documentation site; show
   a newer finished job above an old failed one in the Running operations panel.
5. Keep docs/features/*.md (and .yue.md), ROADMAP.md and CHANGELOG.md matching what was run.

Rules: plain English, never claim a check that was not run, keep everything unsigned and say so, run
tests/run-tests.ps1, node --test tests/*.test.mjs (one known Minecraft IPC failure predates this work)
and the leak scan before committing, never run an earlier Setup on a host that keeps lab machines in
its install folder, and update HANDOFF.md at the end.
```
