# Material VM Labs

Throwaway Windows 11, Windows Server 2025, Ubuntu and Debian machines, installed unattended from
official evaluation media, for proving that a repository's `build.bat`, `build-installer.bat` and
installers really work on a fresh host with no dependencies. A lab machine can also host a
self-hosted GitHub Actions runner for a **private** repository.

**Documentation site: https://ding-ding-projects.github.io/material-vm-labs/**

[Watch or download the receipt walkthrough](docs/media/receipt-walkthrough.webm) (WebM, 19 seconds). The built documentation opens its guided tasks and plays all eight stages of the sample receipt. Recorded from the isolated Chromium page renderer at source commit `f82c09787201c1207cf848c3938f57f4e756b8db` using `scripts/record-docs-walkthrough.mjs`. The demonstration runs no virtual machine.

**Install:** download `MaterialVmLabsSetup.exe` from the
[latest release](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/latest). It is not
code-signed, so Windows may show an unknown-publisher warning.

**Contents:** [What it does](#what-it-does) · [Quick start](#quick-start) ·
[Screenshots](#screenshots) · [Documentation](#documentation) · [Builds and releases](#builds-and-releases) ·
[Size of the project](#size-of-the-project) · [Contributing](#contributing) ·
[Shared engineering instructions](#shared-engineering-instructions)

**Build and run from source on a fresh Windows 10 or 11 PC** (no tools installed beforehand):

```powershell
.\build.bat --run
```

The command fetches pinned dependencies, builds the portable apps and checks the package receipt
before starting the unsigned manager at `dist\MaterialVmLabs-<version>.exe`. Use a clean checkout
of a commit or the source bundled with the build app. Missing Git or the .NET SDK may require a
Windows elevation prompt. A canceled prompt or a failed build leaves the manager unopened.
For an explicitly unattended launch, use `.\build.bat /s /run`; `/s` alone never launches it.
Build the installer separately with `build-installer.bat`.

![The Machines screen of the Material VM Labs manager](docs/images/manager-machines.png)

<sub>The built manager on a hidden desktop, with five sample machines in a throwaway state folder and no hypervisor attached, so every card shows Off and no address.</sub>

## What it does

- **VMware Workstation first, VirtualBox fallback**, chosen and reported every run.
- **One command to a ready machine**: unattended install, guest tools, clean baseline snapshot.
- **Fresh-environment receipts**: a fresh clone at an exact commit, entrypoints run with `/s`,
  logs, artifacts and every dependency the build had to download, all bound to that commit.
- **Fast CLI for agents** (`mvl`, terse lines, `--json`) and a keyboard **TUI** for you.
- **Material 3 apps**: the manager, a documentation reader and a build GUI, with light, dark and
  system themes, six seed colours and reduced motion.
- **Windows domain lab**: type a domain name and get a Windows Server 2025 domain controller, then
  add Windows 11 machines already joined to it, manage its users and passwords in the app, and add
  Exchange Server or Configuration Manager with one click ([details](docs/features/domain-lab.md)).

<details>
<summary>Domain controller wizard, Remote Desktop, networking, secrets, personal vocabulary and updates</summary>

| ![Step 1 of the domain controller wizard, explaining what a domain controller is](docs/images/domain-controller-intro.png) | ![Step 2 of the wizard with corp.lab.test passing every check and the short name CORP derived](docs/images/domain-controller-wizard.png) |
| --- | --- |

- **Remote Desktop pre-opened**, the IP on every listing, NAT or bridged with an automatic NAT
  fallback, and your own guest sign-in (default password `1234`).
- **No secrets in the answer-file template**: placeholders only; each machine's guest password is
  DPAPI-protected in its own folder, and the seed image is deleted after use.
- **Personal vocabulary**: load or drop your own JSON file (`{"schemaVersion": 1, "entries": {...}}`)
  to rename words in the apps and on the site. It stays on your device; Clear restores the wording.
- **Updates**: the installed manager checks the release feed in the background, verifies the
  package hashes and shows a banner with **Restart to install update** and **Later**. A build still
  being made shows as **Update coming soon** with its real stages.

Every feature and its honest status: [docs/features/README.md](docs/features/README.md).

</details>

## Quick start

```bat
mvl.bat install-cli                      :: puts `mvl` on PATH (per-user, no PATH edit)
mvl hv                                   :: which hypervisor will be used and why
mvl up proof-1 --project my-repo         :: create (first time) or reset+start
mvl rdp proof-1                          :: Remote Desktop, already signed in
```

<details>
<summary>More commands: media, IP address, networking, fresh builds, removal, TUI, state folder</summary>

```bat
mvl media                                :: fetch or re-check the official evaluation ISO
mvl ip proof-1                           :: its IP address
mvl net proof-1 bridged                  :: own LAN address (falls back to NAT if none arrives)
mvl build proof-1 --repo owner/name --entry build,build-installer --evidence evidence\receipts
mvl rm proof-1 --yes                     :: destroy it all
mvl tui                                  :: interactive manager
```

State lives in `%LOCALAPPDATA%\MaterialVmLabs` (override with `MVL_HOME` or `--home`). Every
command: [docs/reference/cli.md](docs/reference/cli.md).

</details>

## Screenshots

<details>
<summary>View settings, phone width, command palette, dark theme and documentation screenshots</summary>

| Settings: appearance, language, vocabulary, motion | Phone width: bottom navigation bar |
| --- | --- |
| ![Settings with theme, seed colour, language, personal vocabulary and the animation editor](docs/images/manager-settings.png) | ![The Machines screen at 390 px wide](docs/images/manager-phone.png) |

| Command palette (Ctrl+Shift+F) | Documentation site |
| --- | --- |
| ![The command palette with live theme results](docs/images/manager-palette.png) | ![The documentation site home page](docs/images/site-home.png) |

| Dark theme | |
| --- | --- |
| ![The Machines screen in the dark theme](docs/images/manager-machines-dark.png) | |

All app screenshots are captured from the built manager (2026-11-25) with sample machines, not a
live host. Earlier screenshots are in the [screenshot archive](SCREENSHOT_ARCHIVE.md).

</details>

## Documentation

The [documentation site](https://ding-ding-projects.github.io/material-vm-labs/) has guided tasks,
interactive walkthroughs, one article per feature and a phone-size PDF edition. In this
repository, start at [docs/README.md](docs/README.md).

<details>
<summary>Documentation in this repository: getting started, fresh builds, runners, reference, features</summary>

- [Getting started](docs/getting-started/README.md): create, manage and set up lab machines, and Linux machines.
- [Fresh builds](docs/building/README.md): fresh-host receipts and installer tests.
- [Self-hosted runners](docs/runners/README.md): a runner for a private repository.
- [Reference](docs/reference/README.md): the CLI, media verification, hypervisors and the security model.
- [Features](docs/features/README.md): every feature, its own article and its honest status.

</details>

## Builds and releases

<details>
<summary>Builds, releases, silent mode, dependencies and updates</summary>

- `build.bat` builds everything; `build-installer.bat` builds the unsigned Squirrel.Windows
  installer. Both run with no prompt with `/s`, `--silent` or `SILENT=1`, and both call
  `download-dependencies.bat` first.
- `download-dependencies.bat` (Windows) and `download-dependencies.sh` (Linux and macOS) fetch
  every pinned dependency listed in [dependencies.json](dependencies.json), check its SHA-256, and
  keep it in a per-user folder. Fetched files never go into the repository.
- GitHub Actions builds and tests every push on `windows-latest` and publishes a uniquely tagged
  release with the portable apps, the installer, the zip, the PDF documentation and the SHA-256 of
  every file. Releases are **not code-signed**, so Windows SmartScreen may warn.
- The installed manager updates itself from those releases, only after you choose
  **Restart to install update**.

Status: [ROADMAP.md](ROADMAP.md) · Changes: [CHANGELOG.md](CHANGELOG.md) · Handoff notes:
[HANDOFF.md](HANDOFF.md)

</details>

## Size of the project

<details>
<summary>Line counts and an estimate of how long a person would take to write it</summary>

Every release's notes carry two sections produced by the same workflow run at the tagged commit:

- **Lines of code**: source, tests, styles and markup, documentation and generated files counted
  separately, with total and non-blank lines and the agent and people split, from
  `node scripts/count-lines.mjs`.
- **How long a person would take (estimate)**: a labelled range, its inputs (the non-blank source,
  test and product markup lines), the assumed rates and the arithmetic, from
  `node scripts/human-time-estimate.mjs`. The estimate excludes generated files, dependencies,
  build output, design references, and documentation. Workflow elapsed time is measured separately.

[Build 31’s release notes](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00031-build.31)
report **88,533 project lines** (84,332 non-blank) at source commit
`f82c09787201c1207cf848c3938f57f4e756b8db`. The paired **human effort estimate is 1,222 to 2,445 hours** at
40/20 source, 80/40 test, and 120/60 markup lines per hour. Build 31 included design canvases in its
markup figure. The updated method excludes design references, so future totals use a different scope.

Build 31 arithmetic, rounded to the nearest hour: 33,751/40 + 2,792/80 + 41,234/120 ≈ 1,222 hours,
and 33,751/20 + 2,792/40 + 41,234/60 ≈ 2,445 hours. No multiplier was applied.

</details>

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). Security problems go through
[SECURITY.md](SECURITY.md). Everyone follows the [code of conduct](CODE_OF_CONDUCT.md).

## Shared engineering instructions (sanitized mirror)

This public copy summarizes the maintainer's shared engineering instructions for Material VM Labs.
Submit instruction changes to the maintainer's source first, then refresh this section in both
`README.md` and `AGENTS.md`. Keep machine, account, host, network, path and credential details
generic. Use ordinary professional English in public records.

- **Preserve existing work.** Inspect the working tree and fetch the current upstream state before
  making changes. Keep changes focused, preserve unrelated edits and verify the published revision
  by reading it back. Retain active or unmerged work. Before removing a task-owned branch or
  checkout, verify a recoverable archive and prove that its changes reached the target branch.
- **Design and verify real workflows.** Use the checked-in designs, run the built interface and
  record the exact checks that passed, failed or could not run. Identify incomplete or unavailable
  behavior in the interface and feature inventory. Check keyboard and screen-reader operation,
  English and Cantonese, light and dark themes, reduced motion and narrow layouts. Keep actions
  reachable on narrow screens. Give each search its own adjacent regular expression builder.
- **Keep documentation current.** Update the affected feature article and roadmap with the change.
  Keep task-oriented guidance, complete articles and working navigation in the published
  documentation and its packaged editions. Refresh current interface images from the actual build
  and preserve superseded images with their original provenance.
- **Build reproducibly.** Use the supported build and installer entry points. Verify pinned
  downloads against their recorded digests. Acquire missing requirements through trusted sources
  and leave native elevation consent to the user. Exercise fresh lab provisioning in a supported
  disposable guest, and verify installed-product behavior separately on the supported physical
  host without disrupting its data, settings or running work.
- **Publish and verify release evidence.** Read back the published tag, source revision and
  downloadable files. Report unsigned packages accurately and publish verified hashes, measured
  build timings, source line counts and the labelled effort estimate. Verify update integrity,
  retain user data and settings, and report staging separately from a verified installed update.
- **Protect sensitive data and irreversible actions.** Use a short-lived, single-use input channel
  when credentials are needed. Keep their values out of source, command arguments, logs, images
  and public records. Preview affected records before destructive actions and require explicit
  confirmation of the exact target. Preserve existing installations, authentication and data.
