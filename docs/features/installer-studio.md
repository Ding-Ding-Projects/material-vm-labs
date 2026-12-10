# Installer Studio

Build Windows installers from one project, inside Material VM Labs. This is the same Installer
Studio as the stand-alone app, embedded at a pinned version: it opens in its own window and reads
and writes the same `.isproj.json` project files, the same recent list and the same toolchains
folder.

Status: **In progress**. What is done and what is not is listed at the end.

## Open it

Open **Tools** (`Ctrl+Shift+T`), find **Installer Studio** under Developer tools, and press
**Open Installer Studio**. The entry also lists each toolchain with its pinned version and whether
it is ready. Pressing Open again brings the open window to the front.

## What it builds

- **One project, every format.** Inno Setup, NSIS, WiX MSI, Squirrel.Windows (`Setup.exe`,
  `RELEASES` and the full `.nupkg`), a 7-Zip self-extractor and a portable zip. A format whose
  tool cannot run here stays visible with the reason.
- **Pinned toolchains.** Each tool is downloaded on first use from its maker, checked against a
  pinned version and SHA-256, and installed for you only, without administrator rights where the
  maker allows it.
- **Payload.** A folding file tree with the main program marked, drag and drop from File Explorer,
  a drive browser, and a virtual disk (VHDX) that opens in File Explorer so you add files the usual
  way. Attaching the disk uses Windows' own administrator prompt, which you approve; a staging
  folder does the same job without a prompt.
- **Setup.** General details, shortcuts, files, registry, PATH, prerequisites and launch
  conditions, and a setup flow canvas that previews the pages. The preview is a drawing, not the
  built installer.
- **Converters.** Open an existing installer (MSI, Inno Setup, NSIS, Squirrel, 7-Zip
  self-extractor or zip) and turn it into a project that builds every other format. What could not
  be read back is listed by name, the extracted files are checked against the source, and the
  source installer is never run or changed.
- **Install test.** Installs each output for you, checks the files, PATH, registry and the Apps
  list, uninstalls it, checks everything is gone and that PATH is exactly as before. A test that
  cannot run here is reported with its reason, never as passed.
- **Unsigned by default.** Every format builds and passes the install test unsigned. Signing is
  optional, each output says unsigned or signed from a real check, and a certificate password is
  never saved.

## Safety

The studio runs in its own sandboxed window with no Node.js in the page. Its handlers answer only
that window, so no other page of Material VM Labs can start a build. Links open in your browser.

## Needs Windows

Installer Studio builds Windows installers with Windows tools, so building needs Windows. On
another system the Tools entry says so; projects still open and save. The documentation site has
this article, not the studio itself, because a web page cannot run the toolchains.

## Done and not done

- Done: the studio embedded at a pinned version in all three desktop apps, opened from Tools in
  its own sandboxed window, with the toolchain list, and a check that the embedded files match the
  pin record.
- Not done: a build, conversion and install test run from inside a packaged Material VM Labs on a
  Windows host. The stand-alone studio's own evidence covers its builds; the embedded copy has not
  been run on Windows yet.
- Not done: MSIX and Advanced Installer's own format as targets, and the virtual disk round trip
  from inside Material VM Labs.
