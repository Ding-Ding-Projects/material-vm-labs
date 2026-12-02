# Building and starting the manager from source

From a clean checkout or the source extracted by Material VM Labs Build, run this in PowerShell on Windows:

```powershell
.\build.bat --run
```

The command checks dependencies, builds the versioned portable packages, verifies the manager package, and starts it. The manager is unsigned. Windows may display an unknown-publisher warning. If a required tool must be acquired with elevated permissions, approve the Windows prompt only if you intend to install it. Canceling that prompt stops the build.

The default target is the manager. `/run` and `RUN_AFTER_BUILD=1` also request launch. Use `.\build.bat /s /run` to request an unattended build and launch. Silent mode by itself skips launch.

## Troubleshooting

- **Source changed.** Use a clean checkout or re-extract the original bundled source. The check reports the first staged, unstaged, or untracked checkout change.
- **Package changed.** Rebuild after a missing, empty, or changed executable or resource archive. The launcher checks their SHA-256 hashes against `dist/portable-build-receipt.json`.
- **Another package operation is active.** Wait for it to finish and run the command again. The package lock prevents launch from validating files while another package operation writes them.

Run `powershell.exe -NoProfile -File tests/fresh-build-run.ps1` to check the launch decision with an isolated package fixture and a process-start recorder. This check does not start the manager or install dependencies. Fresh-host dependency installation and launch require a separate end-to-end run.
