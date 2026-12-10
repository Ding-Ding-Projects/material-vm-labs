# Guest Setup app

Inside a Windows lab machine, the Setup app walks the owner through tools, sign-in, the shared folder and a final check.

Status: **Shipped**.

## What it does

Six steps with Back, Skip and resume after a restart. Installs run in a scheduled task, never in
the app itself, and no password or token is ever read by it.

- **Honest tool states.** Each tool shows an icon and a state: installed, installing, waiting,
  waiting for the network, failed or blocked. A failed tool shows its whole recorded reason (what
  each install route did, the exit code and the last lines of its output) as wrapped text you can
  select and copy. A tool whose prerequisite did not install shows *blocked: needs* that tool.
- **Waits for the network** before installing, instead of failing every tool on a first boot
  without DNS or HTTPS yet.
- **Fallback routes.** Git, Node.js and the GitHub CLI try Chocolatey, then winget, then the
  maker's own installer, which runs only with a Valid Authenticode signature (Node.js and the
  GitHub CLI are also checked against their published SHA-256 sums).
- **Retry what did not install** reruns the tools task, which skips everything already installed.
- **Your own wording.** When the manager has a personal wording file applied, a Windows machine
  created for you afterwards carries it in its seed, and Setup applies it to every visible string
  with the same rules as the apps (whole words, case kept, exact technical text untouched).
- **Soft glass look** in Lagoon cyan, with the Windows 11 acrylic backdrop where available, keyboard
  focus rings, screen-reader names, and no movement when Windows animations are off.

[Create a lab machine for you](../getting-started/set-up-for-you.md) has the details.

## How to use it

The app ships in the portable zip (`guest-setup\out\MaterialVmLabsSetup.exe`) so an owner machine can be set up without the .NET SDK. When the built app is missing, creating a machine for you builds it, and if the .NET 8 SDK is not installed it is installed automatically into `%LOCALAPPDATA%\MaterialVmLabs\deps\dotnet` with Microsoft's `dotnet-install.ps1`, whose Microsoft signature is checked before it runs; winget and then Chocolatey are tried if that fails, and the exact reason is shown if every route fails.

## How it was checked

`build.bat` builds it as one self-contained executable. Text checks in
`tests/guest-setup-tools.test.mjs` cover the installer's reasons, network wait, fallback routes and
the wording hand-over; `tests/guest-setup-wording` runs the wording rules in C# on any OS with the
.NET SDK, and `tests/run-tests.ps1` checks the installer's helper functions on Windows. The soft glass
restyle, the acrylic backdrop and the fallback installers have no recorded check yet on a real
Windows guest running a built release; that is listed under "Not yet verified" in the roadmap.

## Suggested articles

- [Create a lab machine for you](../getting-started/set-up-for-you.md)
- [Create a lab machine with one command](lab-machines.md)
- [Build entry points](build-entry-points.md)
