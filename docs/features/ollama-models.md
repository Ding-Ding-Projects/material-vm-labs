# Ollama models

A local model manager over Ollama's local API: a guided installer, install state, pull, chat, unload and delete.

Status: **In progress**. Built in the three desktop apps; not on the documentation site.

## What it does

Everything goes through the main process to a fixed loopback endpoint; the page never reaches the
network itself. The tool says whether Ollama is installed and answering, lists the models Ollama
really reports (never invented ones), pulls a model with streamed progress, chats with a model,
unloads it from memory and deletes it. Model names are validated before they reach Ollama, and a
conservative check says whether a model is likely to fit this computer's memory.

## Guided installer (Windows)

When Ollama is missing, the status card installs it in six steps, each shown as it happens with its
result, and Cancel stops it at any point:

1. **Check this PC**: Ollama is not installed yet and at least 4 GB is free.
2. **Find the latest release on GitHub**: Ollama's own latest release, not a draft or pre-release,
   and its `OllamaSetup.exe`.
3. **Download OllamaSetup.exe** over HTTPS from GitHub, with a progress bar. A redirect away from
   GitHub's own download hosts stops the download.
4. **Check its SHA-256 and signature**: the SHA-256 must equal the digest GitHub publishes for that
   file, and its Windows signature must be valid and Ollama's. Otherwise the file is deleted and
   nothing runs. A release with no published digest is not installed.
5. **Install for you, no administrator**: the installer runs silently for your user.
6. **Start Ollama and check its API**: it counts as done only when `127.0.0.1:11434` answers.

The downloaded file is always deleted afterwards. On macOS and Linux, **Get Ollama** opens the
official download page instead.

## Model Store

**Model Store** lists every model in Ollama's official library and every published tag. The model
list comes from `ollama.com/library`, and each model's tags from the official registry's tags list,
following every page. The page records the response's SHA-256 as its revision, the time, how many
pages were read and whether every model's tags were read; a model whose tags failed shows its last
verified tags and is named. Offline, the last verified catalogue stays, with its age.

Search covers every model and tag, with the regex builder beside it, and filters cover installed or
not, capability and fit. **Read every tag's size and metadata** reads each tag's manifest (the exact
download size of every layer) and its config (family, parameter count and quantization as
published). Each tag then gets **Runs well**, **Runs with limits**, **Unlikely** or **Unknown**,
with the evidence and assumptions behind it, from those facts, this computer's memory, graphics
memory and free disk. A model's name is never read to guess its size. **Add to batch** puts the tag
in the Pull batch: a cart that only schedules local pulls, never a purchase.

## Graphics hardware

**Hardware and profiles** shows the graphics memory used for fit: `nvidia-smi` for NVIDIA cards, the
Windows display registry (exact 64-bit sizes) or `Win32_VideoController` on Windows, `rocm-smi` for
AMD on Linux, and two thirds of unified memory on Apple silicon (Metal's default limit). Each source
that could not be read is listed. Without detected graphics memory, no verdict says Runs well.

## Local harness profiles

A harness profile starts another program against a local model. This is the app's own launcher;
Ollama itself cannot start programs. Built-in profiles cover `ollama run` in a terminal, aider in a
project folder and OpenCode in a folder; **Register a program** adds any other program.

A profile is a program (found on PATH for built-in ones, chosen with Browse otherwise), a list of
arguments where only `{model}` and `{host}` are filled in, a folder chosen with Browse and
environment variables with fixed-format names. There is never a shell, a command string or script
text; batch files and scripts cannot be a profile's program, shell-style expansions are refused,
and `PATH` and similar variables cannot be set. Secret variables are sealed by the operating system
and shown as dots in every preview.

**Check before launch** lists every blocker (program missing, model not installed, folder missing,
secret not stored) and shows exactly what will run, with the model's fit. **Launch** is possible
only when nothing blocks it, and counts as started only when the program is still running after a
few seconds. The app takes a snapshot before every change and every launch; a launch that fails
rolls the profiles back to that snapshot, and **Snapshots** restores any earlier state.

## Where it is

**Tools → Ollama models** in each desktop app.

## What is not done

- The guided installer is for Windows only.
- Harness profiles have not been run with real aider or OpenCode installs; the tests use a stand-in
  program.
- The catalogue reader depends on the layout of `ollama.com/library`; if it changes, the refresh says
  the page held no models and keeps the last catalogue.
- Not checked against a real Ollama install in a packaged build.

## How it was checked

Source reading of `companion/src/shared/ollama-core.js` and
`companion/renderer/shared/tools/system-suites-ollama.js`, and the focused tests in
`tests/system-suites.test.mjs` and `tests/ollama-installer.test.mjs` (the release, hash, redirect
and signature rules, and the guided card installing, failing a check and cancelling in a browser
with a mocked bridge). No packaged run, and no real install from GitHub has been run yet.

## Suggested articles

- [Manage a Minecraft server from the desktop studio](minecraft-server-studio.md)
- [All features and their status](README.md)
