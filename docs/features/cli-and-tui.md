# Command line and keyboard TUI

`mvl` prints short lines or JSON for scripts and agents, and `mvl tui` is a keyboard manager for people.

Status: **Shipped**.

## What it does

Every command runs on the stock Windows PowerShell 5.1. `--json` prints one compact JSON object,
with errors as `{"ok":false,"error":"..."}`. Exit codes are `0` done, `1` problem (including a
failed build) and `2` bad usage. `mvl tui` drives the same commands from single keys.

## How to use it

Installing Material VM Labs with Setup puts `mvl` on your PATH by itself, with no administrator prompt.
Open a new terminal and type `mvl`. Updates keep the command on the newest version, and uninstalling
removes it again. Only your own user PATH is edited: one entry is added once, and every other entry
keeps its order and its variables. The portable build does not change PATH. If another command
already owns the name `mvl`, Setup leaves it working. See `install.log` in the app data folder
for the reason and any other PATH setup errors. The app retries on its next start or update.

Running from a source checkout instead:

```bat
mvl.bat install-cli
```

```bat
mvl ls --json
mvl tui
```

`install-cli` writes one `mvl.cmd` shim into `%LOCALAPPDATA%\Microsoft\WindowsApps`; it does not edit
PATH. When both are present, whichever folder comes first on your PATH is the one that runs.

## How it was checked

The PATH change runs in the tests against a scratch registry key (a long PATH, no PATH, variables kept,
no duplicate, exact removal), and the launcher passes arguments and the exit code through a test batch file. It has not
yet been checked with a built Setup on a Windows PC.

The PowerShell test suite runs on every build. It has no recorded check yet on a real Windows host running a built release; that is listed under "Not yet verified" in the roadmap.

## Suggested articles

- [CLI](../reference/cli.md)
- [Manage lab machines](../getting-started/manage.md)
- [Create a lab machine with one command](lab-machines.md)
