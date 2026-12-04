# Open in your editor

Open the state root, the runs folder or a receipt in Visual Studio Code or another editor you choose.

Status: **In progress**. In all three desktop apps; not on the documentation site. The manager opens the state root, runs and receipts; the build app opens its saved build logs; the documentation reader opens the Markdown source of the article you are reading.

## What it does

The main process detects installed editors, Visual Studio Code first (`code` on PATH, per-user,
machine-wide, Insiders, or a portable copy you add), and remembers the one you choose. Folders open in
VS Code as a workspace root. Programs start with an argument array, never a shell string, and only for
paths inside the folders the manager owns or a path you picked in the system dialog. With no VS Code
installed it says so and offers the download page; it never opens some other editor you did not ask
for. Receipt cards get **Open in VS Code** in their context menu.

## Where it is

**Tools → External editor** in the manager.

## In the build and documentation apps

The build app saves every run's output as a log file (the 20 newest are kept, each up to 32 MB) in
its own data folder, under `build-logs`. **Open the log in VS Code** beside Start, the log's
right-click menu, the command palette and **Tools → External editor → Build logs** open the newest or
any recent log. The page never sends a path: it asks the main process for its list of logs.

The documentation reader adds **Open the source in VS Code** beside Copy as Markdown and Export, and
the article's right-click menu offers the same in VS Code or your own editor. The page sends only the
article id; the main process accepts it only when it is bundled in this build, and resolves it inside
the source checkout the app finds, or the embedded source of the same commit it unpacks (the first
request may unpack it). Without a checkout it says so instead of opening anything.

## What is not done

- Evidence folders and exports other than the state root, runs and receipts have no open action yet.
- The build and documentation apps' hand-off was checked in the page with stubbed main-process
  channels and by unit tests of the log and article-source guards, not in a running Electron app.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/src/shared/editor-ipc.js` and
`companion/renderer/shared/tools/guidance-editor.js`, and the focused tests in `tests/guidance.test.mjs`. No packaged run.

## Suggested articles

- [Context menus with shortcuts](context-menus.md)
- [Fresh-host build receipts](fresh-build-receipts.md)
- [All features and their status](README.md)
