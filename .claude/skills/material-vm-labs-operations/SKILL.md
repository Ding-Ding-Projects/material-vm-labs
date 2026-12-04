---
name: material-vm-labs-operations
description: >-
  Build, test, release, verify and recover Material VM Labs (the mvl command line, the three
  Electron companion apps, the documentation site and the unsigned Squirrel installer). Use when
  working in this repository on a build, a test run, a release, a layout or screenshot check, an
  installer or fresh-host proof, or when something broke and needs a safe way back.
---

# Material VM Labs operations

This is the repository's own record of how its real routes work, so the next person or agent can
run them without rediscovering them. It is a sanitized project copy: no machine names, accounts,
tokens or private paths belong here. Rules that apply to every change are in `AGENTS.md`; the
current state of the work is in `HANDOFF.md` and `ROADMAP.md`. Read those first.

## Build

| Where | Command | What it produces |
| --- | --- | --- |
| Windows | `download-dependencies.bat /s` | Pinned Node.js and npm packages from `dependencies.json`, digest-checked, into per-user folders |
| Windows | `build.bat /s` | PowerShell and JavaScript tests, `dist\material-vm-labs-<version>.zip` with its SHA-256, the guest Setup app and the portable companion apps |
| Windows | `build-installer.bat /s` | The unsigned Squirrel.Windows installer under `dist\installer\` (`Setup.exe`, `RELEASES`, full `.nupkg`) |
| Windows | `.\build.bat --run` | Fresh host: fetch, build, verify, then start the manager |
| Linux or macOS | `./download-dependencies.sh` then `npm ci` | Node packages for the site, PDF and checks |
| Any | `node scripts/build-site.mjs` | The documentation site in `site/dist/` (fails on any broken link or anchor) |
| Any | `node scripts/build-docs-pdf.mjs` | The phone PDF edition (needs Chrome or Chromium) |

The Windows apps and the installer build only on Windows. `/s` (or `--silent`, or `SILENT=1`)
means no prompts. Nothing is ever code-signed; `build-installer.bat` and the workflows check that
every setup executable reports `NotSigned`.

## Test

- `node --test tests/*.test.mjs` runs every Node test. Tests that need Chromium skip themselves when
  no browser is installed; count skips separately from passes.
- `powershell -File tests\run-tests.ps1` (Windows) runs the PowerShell suite; it prints PASS, FAIL or
  SKIP per guard and exits 0 only when nothing failed.
- `node scripts/check-feature-evidence.mjs` (`npm run check:coverage`) checks
  `verification/feature-contract.json` against the evidence records.
- `node scripts/check-vocabulary.mjs` is the pre-push check (enable once per clone with
  `git config core.hooksPath .githooks`).
- Before calling a change done, compare the pass and fail counts with the previous run; a new
  failure is a regression even if the total looks similar.

## Release

Releases happen only from `main` in GitHub Actions (`.github/workflows/release.yml` on
`windows-2025`): it runs `build.bat /s` and `build-installer.bat /s`, checks every setup
executable is unsigned, runs `node scripts/count-lines.mjs` and `node scripts/human-time-estimate.mjs`
from the same count, picks the code name with `node scripts/dim-sum-code-name.mjs`, and publishes one
uniquely tagged release with SHA-256 hashes and the measured workflow time. `pages.yml` publishes the
site. Do not publish by hand. A local build is a check, not a release. Read back the release tag and
its commit before reporting a release as done.

## Verify

- **Layout matrix:** `node scripts/build-site.mjs` then
  `node scripts/layout-probe.mjs --chrome <path to Chrome>`. It loads the three app renderers and three
  site pages at the normal and minimum widths, 100/125/150/200% zoom, English, Cantonese and both,
  light and dark, and writes `verification/layout/layout-probe.json` and `verification/layout/README.md`.
  Commit the refreshed receipts with the change. They are renderer checks with stand-in bridges, not
  a packaged-app proof.
- **System tools screens:** `SHOTS=<dir> node --test tests/system-suites-ui.test.mjs` saves screenshots.
- **Fresh-host build:** `mvl build <machine> --repo <owner/name> --ref <sha> --entry build,build-installer --evidence <dir>`
  on a Windows host with VMware Workstation or VirtualBox; exit code 0 only when every entry point passed.
- **Installer:** `mvl install <machine> --file dist\installer\Setup.exe --evidence <dir>`; the guest
  screenshot is the evidence that the app opened.
- **Screen recording:** `node scripts/record-app.mjs --plan` lists what to record; the recording itself
  needs a real Windows desktop (see `docs/features/screen-recording.md`).
- Name the real host every proof ran on, and keep build, install, layout and recording evidence
  separate: one never stands in for another.

## Recover

- **A build or test fails:** read the first failing phase in the output, fix the cause, rerun the
  same command. Do not skip a test to make a build pass.
- **Dependencies look wrong:** rerun `download-dependencies.bat /s`; it re-checks every digest and
  refetches only what fails.
- **A lab machine is in a bad state:** `mvl reset <name>` returns it to `mvl-baseline`;
  `mvl stop <name> --hard` stops a hung guest. `mvl rm <name> --yes` deletes it and is destructive:
  only on explicit request.
- **Work seems lost:** `git reflog` and `git stash list` before anything else; never force-push a
  shared branch, and never reset over uncommitted work without saving it on a branch first.
- **The pre-push check refuses:** the vocabulary lock is stale; follow the message from
  `node scripts/check-vocabulary.mjs` rather than bypassing the hook.
- **A release went wrong:** leave the published release in place, fix forward on `main`, and record
  what happened in `HANDOFF.md`.
