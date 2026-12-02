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

`/s`, `--silent` or `SILENT=1` suppresses prompts. Add `--run` or `/run` to the
build command to open the verified manager after a successful build. The flag can
appear before or after the silent flag. The Build GUI's **Build and run** action
uses the same entry point and verifies the manager before opening it.

Interactive builds request native elevation before the first build phase.
Declining returns exit code 1223 before fetching dependencies. Silent builds use
the current privileges and report any dependency they cannot install.

## When something goes wrong

Each phase prints a `[..]` line when it starts and `[ok]` when it finishes; the first problem prints `problem:` with the reason and the script exits non-zero.

## How it was checked

The `build` workflow runs both on `windows-latest` for every push.

## Suggested articles

- [Dependency fetcher](dependency-fetcher.md)
- [One-command fresh build and run](fresh-build-and-run.md)
- [Squirrel installer, unsigned](squirrel-installer.md)
