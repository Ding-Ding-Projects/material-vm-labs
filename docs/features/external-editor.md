# Open in your editor

Open the state root, the runs folder or a receipt in Visual Studio Code or another editor you choose.

Status: **In progress**. Manager only; the documentation reader and build companion do not have it, and it is not on the documentation site.

## What it does

The main process detects installed editors, Visual Studio Code first (`code` on PATH, per-user,
machine-wide, Insiders, or a portable copy you add), and remembers the one you choose. Folders open in
VS Code as a workspace root. Programs start with an argument array, never a shell string, and only for
paths inside the folders the manager owns or a path you picked in the system dialog. With no VS Code
installed it says so and offers the download page; it never opens some other editor you did not ask
for. Receipt cards get **Open in VS Code** in their context menu.

## Where it is

**Tools → External editor** in the manager.

## What is not done

- Evidence folders and exports other than the state root, runs and receipts have no open action yet.
- Not available in the documentation reader or the build companion.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/src/shared/editor-ipc.js` and
`companion/renderer/shared/tools/guidance-editor.js`, and the focused tests in `tests/guidance.test.mjs`. No packaged run.

## Suggested articles

- [Context menus with shortcuts](context-menus.md)
- [Fresh-host build receipts](fresh-build-receipts.md)
- [All features and their status](README.md)
