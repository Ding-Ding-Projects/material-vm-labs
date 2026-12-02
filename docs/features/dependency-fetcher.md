# Dependency fetcher

`download-dependencies.bat` (and `download-dependencies.sh` on Linux and macOS) fetch the pinned dependencies and check each one's SHA-256.

## What it does

It reads `dependencies.json`, downloads each pinned dependency for your platform from its canonical
source into a per-user folder (`%LOCALAPPDATA%\MaterialVmLabs\deps`, or
`~/.cache/material-vm-labs/deps`), checks the SHA-256 before extracting, and activates it with a
locked, journaled swap that keeps the previous good copy. Then it installs the npm packages from
their lock files. A warm run checks every recorded file hash again and skips the download; a changed
file is fetched again. An interrupted or unreadable journal is recovered from the verified copies.

## How to use it

```bat
download-dependencies.bat /s
```

`/s`, `--silent` or `SILENT=1` runs without a prompt. `build.bat` and
`build-installer.bat` call the fetcher first and inherit the verified tool directories for
that build only. On Linux or macOS, use `./download-dependencies.sh`, or
`eval "$(./download-dependencies.sh --print-path)"` to put the tools on the current shell's PATH.

Use `--offline` or `MVL_DEPENDENCIES_OFFLINE=1` to require a verified local tool copy
and tell npm to use its local cache. An absent or changed tool stops before a download.
This option applies to the fetcher and npm's own requests. It does not make external
package install scripts or the later build and packaging commands network-independent.

## When something goes wrong

The first problem prints `problem:` with the dependency, version, source and reason, and the script exits non-zero.

## Security

No administrator rights, no secrets, no signing certificates, and nothing fetched goes into the repository.

## Pinned tools

The manifest pins Node.js for Windows, Linux and macOS. The Windows build also uses
portable MinGit and the .NET 8 SDK ZIP from their publishers. The .NET SDK SHA-256 was
derived from archive bytes checked against Microsoft's published SHA-512. The fetcher
does not install these tools machine-wide or change the saved PATH.

- [Node.js release checksums](https://nodejs.org/dist/v22.23.5/SHASUMS256.txt)
- [Git for Windows release](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1)
- [Microsoft .NET 8 release metadata](https://builds.dotnet.microsoft.com/dotnet/release-metadata/8.0/releases.json)

## Suggested articles

- [One-command fresh build and run](fresh-build-and-run.md)
- [Build entry points](build-entry-points.md)
- [Run a fresh-environment build](../building/fresh-build.md)
