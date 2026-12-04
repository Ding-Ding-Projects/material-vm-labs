# Repository operational skill

A skill file that tells a person or coding agent how this repository is really built, tested, released, verified and recovered.

Status: **In progress**.

## What it does

`.claude/skills/material-vm-labs-operations/SKILL.md` is the repository's own operational skill. Its
front matter names it and says when to use it; its five sections hold the real commands:

- **Build**: `download-dependencies.bat /s`, `build.bat /s`, `build-installer.bat /s`,
  `.\build.bat --run`, and on Linux or macOS the site and PDF builders.
- **Test**: `node --test tests/*.test.mjs`, `tests\run-tests.ps1`, the feature evidence check and the
  pre-push vocabulary check.
- **Release**: what `release.yml` does and why releases only come from `main`.
- **Verify**: the layout probe, the System tools screenshots, `mvl build` and `mvl install` on a lab
  machine, and the screen recording script.
- **Recover**: failed builds, dependencies, lab machines in a bad state, lost work, a refusing
  pre-push check and a bad release.

It is a sanitized project copy: no machine names, accounts or private paths. A test
(`tests/repository-records.test.mjs`) checks its front matter, its five sections and that every
script, test and document it names exists.

## Status and what is left

The skill has not yet been put through a full skill-evaluation run, and the maintainer's private
skill catalogue does not yet hold its source copy. Refresh it whenever a build, release or recovery
route changes.

## Suggested articles

- [Build entry points](build-entry-points.md)
- [Handoff and contributor guide](handoff-and-contributor-guide.md)
- [All features and their status](README.md)
