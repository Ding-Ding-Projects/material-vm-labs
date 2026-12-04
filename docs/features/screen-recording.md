# Screen recording

A short recording of a real run of each built app, committed to the repository and shown in the README.

Status: **Not yet recorded**.

## What it does

`node scripts/record-app.mjs --exe <built app> --app manager` starts a portable app made by
`build.bat /s`, connects to it through a local DevTools port on 127.0.0.1, and records the app's own
page with DevTools screencasting while it follows a fixed path: open the app, move through the
tabs, use the command palette, and finish one task. It never records the monitor, and ffmpeg is
only given the captured frames, never a screen device. The result is a small WebM (10 frames a
second, at most 960 px wide, under 8 MB) in `docs/images/recordings/`, with a receipt naming the
commit, the SHA-256 of the app and of the recording, and the capture method.

`node scripts/record-app.mjs --plan` prints the path recorded for each app. Run the recording from a
hidden desktop session so the window is not shown on the visible desktop.

## Status and what is left

The script is written and its checks run in `node --test`, but it has not been run against a real
build: that needs a Windows desktop with the built apps and ffmpeg. No recording is committed yet,
so there is nothing to show in the README. After any interface change the recording must be made
again.

## Suggested articles

- [Fresh build receipts](fresh-build-receipts.md)
- [Layout probe matrix](layout-probe.md)
- [All features and their status](README.md)
