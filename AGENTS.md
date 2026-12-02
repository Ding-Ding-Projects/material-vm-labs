# Working on Material VM Labs

This guide is for anyone, person or coding agent, who changes this repository.

## What lives where

| Path | What it is |
| --- | --- |
| `src/` | The `mvl` command line, the keyboard TUI and the `MaterialVmLabs` PowerShell module (machines, media, receipts, runners, guest scripts). |
| `guest-setup/` | The C# Setup app that runs inside a Windows lab machine. |
| `companion/` | The three Electron apps: the manager, the documentation reader and the build GUI. Main-process code is in `companion/src/`, screens in `companion/renderer/`. |
| `companion/renderer/shared/tools/` | Tools shown in every app's Tools surface. |
| `docs/` | Every documentation article. The site and the in-app reader are built from these files. |
| `site/` and `scripts/build-site.mjs` | The GitHub Pages site and its builder. |
| `design/canvases/` | The design boards each screen is built from. |
| `tests/` | `run-tests.ps1` (PowerShell suite) and `*.test.mjs` files (`node --test`). |
| `dependencies.json` | Pinned dependency versions and SHA-256 digests, read by `download-dependencies.bat` and `download-dependencies.sh`. |

## Build, test and check

```bat
download-dependencies.bat /s      :: pinned Node.js and npm packages, verified
build.bat /s                      :: tests, zip, guest Setup, portable apps
build-installer.bat /s            :: unsigned Squirrel.Windows installer
.\build.bat --run                 :: fresh Windows: fetch, build, verify, then start the manager
```

On Linux or macOS: `./download-dependencies.sh`, then `node --test tests/*.test.mjs` and
`node scripts/build-site.mjs`. The Windows apps and installer build only on Windows.

## Rules that keep the project honest

- Never fake data, results or capabilities. A feature that is not fully working shows as
  unavailable with its exact reason, in the app and in `docs/features/`.
- Nothing is code-signed. Release notes, the installer and the update banner say so plainly and
  never claim a signature or verified publisher.
- Destructive actions use the two-key confirmation. Long operations stream real output and can be
  cancelled.
- The renderer has no network, no file system and no child processes. Anything that needs them is
  a main-process module in `companion/src/shared/` with strictly validated IPC arguments and
  argument arrays, never a shell string built from input.
- Every visible string is plain English with a Hong Kong Cantonese translation, works with the
  keyboard and a screen reader, fits a 390 px wide window, and works with motion turned off.
- Update the matching article in `docs/`, `docs/features/README.md` and `ROADMAP.md` in the same
  change as the behaviour.
- Dependencies are pinned with a digest in `dependencies.json`; fetched files never go into the
  repository.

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

## Agent conversation vocabulary

Agents working in this repository use the shared private conversation vocabulary defined in
the maintainer's canonical agent instructions for every reply, including chat prose, visible
reasoning, status lines, and task or session titles. Read those instructions and apply them
in full. They are deliberately not restated here, because this file is part of this
repository's public record.

That vocabulary never appears in anything published. Keep it out of commit messages, branch
names, code, code comments, test names, documentation, this file, issues, pull requests,
discussions, release notes, published sites, logs, and every other file in this repository.
Published writing uses ordinary professional English, and exact technical identifiers always
keep their literal spelling. The single documented public-safe exception is named in those
canonical instructions; do not infer any other.

Scan any text bound for a public surface against that vocabulary before publishing it. A
reviewer cannot tell a correct release note from a leaking one by reading it, so the scan is
a step, not a habit.
