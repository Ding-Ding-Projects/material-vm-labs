# Changelog viewer

Every version in the bundled `CHANGELOG.md`, with its date, code name, categories and changes, searchable by text and date.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

It reads `CHANGELOG.md` from the documentation bundled with the build, so it always matches the
build it ships in. Each version shows its date and release code name when there is one; a commit SHA
written in an entry becomes a short link. Text or regex search and a date range work together, and
an empty result says what filtered it. The filtered view can be copied or exported as HTML,
Markdown, plain text or JSON. A version with no date, code name or commit says so.

## Where it is

**Tools → Changelog** in each desktop app, and the manager's command palette.

## What is not done

- `CHANGELOG.md` currently has one section, **0.1.0 (unreleased)**, so the viewer shows one version
  with no date and no code name.
- The documentation site has the same viewer on its Tools page, reading the `CHANGELOG.md` the site was built from, and the Changelog page links to it. Commit links open on GitHub.

## How it was checked

Source reading of `companion/renderer/shared/tools/manager-p1-changelog.js` and the focused tests in
`tests/manager-p1.test.mjs`. No packaged run.

## Suggested articles

- [Offline documentation inside the apps](offline-documentation.md)
- [All features and their status](README.md)
