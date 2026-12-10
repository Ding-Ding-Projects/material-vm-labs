# Settings history with undo

A local, append-only history of settings changes that you can browse, compare, undo, redo, restore and export.

Status: **In progress**. Built in the three desktop apps for settings and preferences, and on the documentation site for that browser.

## What it does

It records theme, seed colour, reduce motion, motion profile, language, playfulness levels, the emoji
switch and whether a personal vocabulary is loaded (never its content). The manager adds the default
network and the state root. Each real change is one labelled revision; an unchanged state records
nothing. Undo, redo and restore are recorded as new revisions, so history only grows. It keeps the
newest 300 revisions and says how many older ones were removed.

The panel filters by date range, by action and by text or regex. It exports (JSON, YAML, TOML, XML,
CSV, HTML, Markdown or plain text), imports settings and labels revisions. Deleting selected
revisions and clearing the history ask for the two-key confirmation. **Undo the last settings
change** and **Redo** are in the command palette.

## Where it is

**Tools → Settings history** in each desktop app.

## What is not done

- Only settings and preferences are recorded. Changes to machines, receipts and other records are not.
- History lives in the app's local storage, not in a file beside the app data.
- On the documentation site the history covers that browser's settings only.

## How it was checked

Source reading of `companion/renderer/shared/tools/manager-p1-history.js` and the focused tests in
`tests/manager-p1.test.mjs`. No packaged run.

## Suggested articles

- [Bulk actions](bulk-actions.md)
- [All features and their status](README.md)
