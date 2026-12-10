# Build entry points

`build.bat` and `build-installer.bat` take a Windows checkout to the apps and the installer.

Status: **Shipped**.

## What it does

`build.bat` fetches the pinned dependencies, parses every script, runs the tests, packages the
portable zip with its SHA-256, builds the guest Setup app and the three portable apps.
`build-installer.bat` builds the unsigned Squirrel.Windows installer. Both pass the real exit code
through.

## How to use it

```bat
build.bat /s
build-installer.bat /s
```

`/s`, `--silent` or `SILENT=1` runs with no prompt.

## A local installer build publishes a release

Run on your own computer, `build-installer.bat` ends by publishing a normal GitHub release through
the GitHub CLI, the same way the release workflow does (in GitHub Actions the workflow publishes
instead). Before building it stops if `gh` is missing or not signed in. Before uploading,
`scripts/publish-local-release.mjs` stops if the tracked tree has uncommitted changes, HEAD is not
the pushed default branch, the tag already exists, or the Squirrel files (`Setup.exe`, `RELEASES`,
the `.nupkg`) are missing; each refusal names the fix and uploads nothing. The release gets a
unique tag (`v<version>-local.<UTC time>`), every file the hosted release carries, notes with the
SHA-256 of each file, the line count, the build times and the unsigned statement, and is bound to
HEAD with `--target`. It is read back before the link is shown: it must be a normal release, not a
draft or prerelease, with every file and the tag on HEAD, or the script exits non-zero.

## When something goes wrong

Each phase prints a `[..]` line when it starts and `[ok]` when it finishes; the first problem prints `problem:` with the reason and the script exits non-zero.

## How it was checked

The `build` workflow runs both on `windows-latest` for every push. The local release gate is tested
with stand-ins for `gh` and `git` (every refusal, a good run and a failed read-back); a real local
release has not been published from this change yet.

## Suggested articles

- [Dependency fetcher](dependency-fetcher.md)
- [One-command fresh build and run](fresh-build-and-run.md)
- [Squirrel installer, unsigned](squirrel-installer.md)
