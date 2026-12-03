# Handoff

## December 2 image and workspace handoff

At 15:07 UTC the last direct Java status check on the approved disposable instance timed out. VirtualBox then confirmed a saved guest state. Resume that same instance and retain its single-instance license decision. Both Windows domain-controller test guests are likewise saved. The checklist keeps all three operating-system and service verdicts distinct.

The [arm64 job](https://github.com/Ding-Ding-Projects/material-vm-labs/actions/runs/46900398264/job/143528092359) separately built and uploaded a 7,501,126,144-byte diagnostic candidate. Its emulated Pi did not produce the guest runtime marker, and the job failed. No physical Pi boot was recorded. The public [screenshot gallery](https://ding-ding-projects.github.io/material-vm-labs-gallery/) identifies the earlier build shown in its three reviewed images.

The [amd64 appliance job](https://github.com/Ding-Ding-Projects/material-vm-labs/actions/runs/46900398264/job/143528091364) built the raw disk, booted its smoke-test copy and uploaded the compressed artifact. The production importer and export service independently verified the 6,979,321,856-byte disk as `8d23f62b3727f86cf2ed508bd632e74eee161d908be8c6816d0b00c6c087fe54`. Local cold startup attached both owned disks and started one VirtualBox instance after the path and interrupted-setup fix in `539fe02`. The Java 1.21.1 status protocol had not replied at the latest recorded check. The local trial used loopback. Physical Raspberry Pi boot, an independent LAN connection and the combined Windows domain acceptance remain open.

The active source includes the December 2 Studio, world export, design system, reader contrast, PDF, search, installer and guest recovery contributions. Its [roadmap](ROADMAP.md) distinguishes focused checks, released package behavior and live infrastructure. The older December 1 staged index is preserved at `22a2bae` and the remaining work at `797761e`. A trial merge found conflicts in 46 paths, including privileged workflow selection, installer command ownership, application entrypoints and the documentation build. The separate November 20 reference `f04cd19` also contains earlier unfinished work. Preserve the original versions while resolving product behavior and verifying source or deliberately storing it as inactive recovery material.

## 2026-12-02 lab and release verification

This entry covers the source through `e5260c0`. The earlier entries remain as dated observations.
See the [verification handoff on issue #3](https://github.com/Ding-Ding-Projects/material-vm-labs/issues/3#issuecomment-7342887204)
for the optical-media trial and deployed browser checks.

### Golden-image builder

| Verification | Observed result |
| --- | --- |
| [Configuration Manager](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883701) | Builder revision `e2dd5a8` completed Windows Server preparation and verified the generated disk. |
| [Exchange](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883771) | Builder revision `e2dd5a8` completed Windows Server preparation and verified the generated disk. |
| [Refreshed builder sample](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46891085350) | Builder revision `cb5eb132cb3252282fc1d5f8b49587f9222828d6` passed the sample-image and generated-disk steps. |

All three runs finished successfully and skipped packaging, release publication, and deployment.
Installed role health still requires a live lab.

### Lab acceptance

Two local golden-image trial guests were retained in saved state. Both reached the 45-minute
deadline without authenticated job readiness. Inspection found no staged server scripts
(`ServerStage`), guest additions, or guest tools startup task in either guest. Promotion to a domain
controller remains unverified in these trials. The Windows 11 join was not attempted, and
Configuration Manager and Exchange were not verified together in a fresh lab.

### Release and source

- [Build 51](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00051-build.51)
  was the latest normal release at this check. The release and tag both point to
  `0d9748e3ef928192eba74617b051b24a3fca8095`.
  [Build 50](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00050-build.50)
  remains published at `3b1754a847bb784c52a17d10a8a8d34ccca5382b`.
- Source integrated after build 51 added the bilingual wiki to the website and offline reader
  (`71d836b`), preserved narrow-screen docking groups (`9f86531`), managed data-folder history and
  portable workspace preferences (`d87be94`), recovered enrolled server jobs through an authenticated
  exchange (`532d1eb`), and preserved individual filename arguments in encrypted image publication
  (`e5260c0`). Install and update behavior for this later source was outside this verification pass.

### Next verification

1. Inspect offline staging on the saved trial guests. Confirm the server scripts, the guest tools
   startup task, and the authenticated readiness exchange before attempting promotion again.
   Preserve guest diagnostics before replacing either trial.
2. Promote a fresh domain controller and verify DNS, SYSVOL, and NETLOGON. Join a fresh Windows 11
   member and verify its secure channel and Configuration Manager client. Check Configuration
   Manager site and management point health, then Exchange health and mail delivery. Retain those
   receipts from the same lab run.
3. Exercise the integrated release through its normal installer and updater. Verify command
   availability on PATH, data preservation, and the installed version. Record the exact source
   and results on the [tracking issue](https://github.com/Ding-Ding-Projects/material-vm-labs/issues/3).

## 2026-12-01: domain lab roles run on a real host, golden images extended

Merged into `main` from `ai/fix/20261130-handsfree-roles` in a preservation pass. Read
[docs/features/domain-lab.md](docs/features/domain-lab.md) and
[docs/features/golden-images.md](docs/features/golden-images.md) first; their "What has been proven"
tables are the honest state. Everything below was run on a Windows 11 host with VMware Workstation
26.0.1 through the app unless a line says otherwise.

Proven:

- Configuration Manager: a domain controller made from the golden image (11.6 minutes against 20.5 from
  the disc) took the role at the first try in 32.5 minutes. That timing is from before the management
  point wait was added; the wait itself was run on the same machine afterwards, and the baseline saved.
- A new sub machine (`ws-02`) joined that domain and got its Configuration Manager client by itself
  (58.9 minutes, 45 of them in the client step).
- Exchange: installed through the app after several tries. Every role configured, Exchange's own health
  check passes, webmail answers and a test message was delivered. The final step was rerun on a machine
  reset to its clean baseline. A clean run from start to finish has not been done.
- Golden images: a Configuration Manager image built twice on the GitHub runner (1 h 42 min, then 1 h 18
  min), downloaded, decrypted and verified. The public download page is live, a normal release holds the
  encrypted parts, and the encrypted build report was decrypted on this PC and hosted in its own container
  with a checked local network link (test and Configuration Manager builds), or opened as a desktop app
  (test build).

Fixes made on the way, each with a check that was watched failing: a role install continues by itself
after this PC restarts, and a suspended machine is woken before its settings change; a guest step that
disappeared when Windows restarted by itself is noticed and rerun; Exchange Setup's failed-try mark is
cleared and Setup continues, and "installed" is judged from Setup's own records; the mailbox step waits for
the directory service; a role counts as installed only after its new baseline is saved; guest commands on a
starting domain controller retry; Exchange mail uses a name under `.internal` because Exchange refuses
`.test` and a message must really arrive; the management point is waited for; four layout faults in the
manager.

Added: an Exchange golden image kind. Build run 46772313168 in the builder repository succeeded; its
parts were not downloaded and no machine was made from it. A personal vocabulary can be stored as up to
eight repository secrets for the encrypted report; none has been stored.

Not proven yet:

- A clean start-to-finish Exchange run, and a machine made from the Exchange image.
- The report of a failed build, the desktop report for a full-size image, and a vocabulary secret in a real
  build. Creating a brand-new builder repository.
- The built Setup's PATH entry and its protection of the data folder (tests only). Do not run an earlier
  Setup on a host that keeps lab machines in its install folder; use a fresh test machine.
- Home, Guides and the Suspended label have no design boards yet; the Running operations panel shows an old
  failed job above a newer finished one.

Next steps: install the new release on a fresh Windows 11 machine and check the PATH entry and the data
folder; run the Exchange role again from a clean domain controller; download the Exchange image and make a
machine from it; then the items above.

## 2026-11-30: Windows domain lab (unfinished, merged so nothing is lost)

Merged into `main` from `ai/feature/20261130-domain-controller` while work was still in progress.
Read the feature article [docs/features/domain-lab.md](docs/features/domain-lab.md) first; its
"What has been proven" table is the honest state.

Proven on a Windows 11 host with VMware Workstation 26.0.1:

- `mvl dc` created `corp.lab.test`: Server 2025 installed, promoted and self-verified (DNS SRV record,
  SYSVOL, NETLOGON) in 20.5 minutes, after four real runs that found and fixed: Broadcom-signed VMware
  Tools, the guest exchange dying on its first empty channel poll (Windows PowerShell 5.1 turns native
  stderr into a terminating error under `Stop`), and a fail-fast for missing guest tools.
- `mvl users`, `user-add`, `user-reset --must-change`, `user-disable`, `user-enable` against that
  domain controller (guest operations must sign in as `DOMAIN\user` on a domain controller).
- `mvl member` joined a Windows 11 machine, restarted it and checked the secure channel (13 minutes).
- In the real manager: the domain tree, disabled actions until ready, the Users sheet, and the
  domain controller wizard (steps 1 and 2 captured in the README from a clean profile).

Not proven yet:

- `mvl role dc-test configmgr`: the first run stopped at the network check (DNS recursion through
  VMware NAT fails); fixed by a temporary DNS forwarder removed by a final cleanup step. The retry was
  in step 2 of 6 (prerequisites) when this handoff was written. Its result is not recorded here.
- The Configuration Manager client on new sub machines (needs a finished site).
- `mvl role ... exchange`: not run. It needs about 60 GB free on the host and 16 GB of memory.
- Wizard steps 3 to 5 and the Roles sheet in the real app; the Add sub machine sheet in the real app.

Next steps: read `C:\MaterialVmLabs\roles\configmgr.log` on the domain controller, rerun
`mvl role <dc> configmgr` (every step is safe to rerun), then `mvl member <dc> ws-02` and check the
client chip, then Exchange if the disk allows.

Factual notes for whoever picks this repository up next. Written against commit `0deb6fe` on
`main` (2026-11-20), with a clean working tree. Anything below that is not marked as checked has not
been checked.

## State at this handoff

- Every tool lane has landed on `main`: data tools, developer tools, regex, safety tools, records and
  updates, system suites (Ollama, Minecraft servers, virtual disks), personal settings, the manager
  extras (exports, bulk actions, settings history, changelog) and guidance (guided controls,
  extensions, the external editor, drawing).
- The Tools window loads 27 tools in the manager and 24 in the documentation reader and the build
  companion.
- The documentation site builds 47 pages and 314 searchable sections and deploys from `main`.

## Evidence

- 2026-11-24, commit `f4da2c9`, on a Windows 11 host with VMware Workstation 26.0.1: the installed
  manager (built from `16d6579`) created a Windows 11 lab machine from first-run setup step 6. Setup
  found VMware, applied a state folder outside `AppData`, verified the official evaluation ISO
  (`setup.exe` and `sources\setup.exe` signed by Microsoft, sha256 `bc3f2408...0e38`), and the Create
  sheet (Windows 11, for Claude, 8 GB, 4 vCPU, NAT) reported a clean baseline about 10 minutes later.
  Start on the Machines page powered it on; `vmrun list` showed it running, the machine page showed
  "Running · ready" with a NAT address, and its screenshot button captured the guest desktop
  (Windows 11 Enterprise Evaluation).
- Same day, VirtualBox 7.2.22: the first VirtualBox machine created from the Create sheet finished
  installing but never signalled ready, because Guest Additions 7.x put `VBoxControl.exe` in
  `System32` and the guest scripts only looked under Program Files. `73e2ac8` fixes the four guest
  scripts and adds an offline check. With the manager driving that commit (`--repo`), a VirtualBox
  machine reached a clean baseline in 10.6 minutes, Start powered it on, the machine page showed
  "Running · ready" at a NAT address and captured the guest desktop.
- The installer check earlier the same day ran from a packaged app's sandbox, so that install landed
  in the sandbox's redirected `AppData`. To check a normal desktop, release
  `v0.1.0-build00024-build.24`'s `MaterialVmLabsSetup.exe` (SHA-256 matching the published digest)
  was run inside the VMware lab machine: it installed to the guest user's
  `AppData\Local\MaterialVmLabs` (`Update.exe`, `app-0.1.0-build00024`, desktop shortcut) and the
  manager opened on its own at first-run setup.
- The installed manager's updater found build 24, checked it against the published SHA-256 and showed
  "Update ready" with the unsigned-update notice. Restarting to apply it was not exercised.
- All 12 `tests/*.test.mjs` files passed in a clean worktree of `959e333`.
- Headless Chromium loaded every tool in all three companions: none failed to start, no page errors.
- `node scripts/build-site.mjs`: 47 pages, link check passing.
- GitHub Actions on `e05c3a4`: the Windows build got past the dependency fetch, then its offline suite
  failed on 3 PowerShell scripts without a UTF-8 BOM. `0deb6fe` adds the mark to those 3 scripts and
  to the module. Its build run was cancelled when a later commit landed; its release run finished
  as `v0.1.0-build00016-build.16`.
- Documentation site workflow: green on `9cad6c7`, and GitHub records a `github-pages` deployment of
  `9cad6c7`. The About homepage already points at `https://ding-ding-projects.github.io/material-vm-labs/`.
  The live pages were not opened from this environment, because its network does not reach `github.io`.
- Release `v0.1.0-build00018-build.18` on `9cad6c7`: build, release and site workflows all green. Not a
  draft or prerelease. Carries the Squirrel `MaterialVmLabsSetup.exe`, `RELEASES` and the full
  `.nupkg`, the three portable companions, the zip and the documentation PDF. `RELEASES` was
  downloaded and its SHA-256 matches the published digest.
- Leak scan over the tree: no findings.

## Fixed in this round

- `download-dependencies.bat` re-parsed the whole PATH through `call set`. That broke on the Windows
  runner, so `powershell.exe` could not be found and every build and release from `a05666e` to
  `959e333` failed. The fetcher now writes one line that the batch file adds with a single `set`. The
  batch files and child shells start Windows PowerShell by its full system path.
- The clear-button wrapper from the guidance lane collapsed the Minecraft seed field to 19 px tall.
  The wrapped field no longer grows by flex basis, and the seed row's wrapper takes the growth.
- Done from the previous handoff's list:
  - updates registered in the manager;
  - a unique package version for each release (`<base>-buildNNNNN`);
  - Squirrel events handled;
  - `build.bat --run`;
  - the vocabulary lock checked from `scripts/build.ps1`.

- `companion/tools/prepare.mjs` now records the commit time (`commitUtc`) in `docs.json` and the
  source manifest, so the apps' version line says when the source was updated. Run locally: the stamped
  time matched `git log -1 --format=%cI`.

- Every feature article has a Hong Kong Cantonese twin (`docs/features/*.yue.md`). The site shows it
  in Cantonese mode and under the English in bilingual mode. Checked in headless Chromium at 390 px in
  all three modes. Not yet reviewed by a native speaker. The tab strip, breadcrumbs and page title still
  go through the phrase table, and the PDF stays English.

## Remaining work

1. Record SHA-256 digests for a portable Git and the .NET 8 SDK in `dependencies.json` so they can be
   fetched instead of only detected.
2. On a real Windows host, run four things:
   - the fetcher;
   - `.\build.bat --run`;
   - the installer;
   - an update.
   
   Then exercise the paths that only exist there: real Ollama, Minecraft, virtual disks and lab
   machine creation.
3. The agent recovery branch on the remote (the one whose tip is `f04cd19`) holds two recovery snapshots
   (`09667d5`, `f04cd19`) of work that later landed on `main` in finished form. They are not ancestors
   of `main`, so the branch was kept. Delete it only after someone confirms that nothing on it is
   still needed.

## Blocked by something outside the repository

- **Repository social preview**: GitHub's social preview cannot be set through the API. Upload
  `social-preview.png` from the repository root under Settings, General, Social preview.
- **Licence**: there is no `LICENSE` file; choosing a licence is the owner's decision.
- **Pinned Git and .NET digests**: the canonical download sites were not reachable from the
  environment used for this round.

Ubuntu Desktop 24.04 is selectable in the manager and CLI. First boot uses the existing verified Noble cloud image and installs the desktop metapackage. Graphical sign-in and baseline restore still require live verification.
