# Layout probe matrix

A script loads every app screen and the documentation site at each supported width, zoom, language and theme, and records what does not fit.

Status: **In progress**.

## What it does

`node scripts/layout-probe.mjs` opens the manager, the documentation reader and the build app
renderers, and three pages of the built site (home, features, getting started), in headless
Chromium through the `playwright-core` dependency. Each one is measured at its normal width
(1280 px) and its minimum width (390 px for the apps, 320 px for the site), at 100, 125, 150 and
200% zoom, in English, Cantonese and both languages, in light and dark: 288 combinations.

For each combination it records:

- whether the page is wider than the window,
- elements pushed outside the window and not inside a scrolling area,
- text cut off by its box without an ellipsis (an ellipsis is listed separately),
- clickable targets that overlap without one being inside the other,
- console and page errors, and a SHA-256 of the screenshot.

Screen-reader-only text and skip links parked off the page are not findings. The receipts go to
`verification/layout/layout-probe.json` with a summary in `verification/layout/README.md`, tied to
the commit they were made from.

```sh
node scripts/build-site.mjs
node scripts/layout-probe.mjs --chrome /usr/bin/google-chrome
```

It needs Chrome or Chromium: pass `--chrome`, set `CHROME_PATH`, or install the browser with
`npx playwright-core install chromium`. It downloads nothing itself. GitHub's hosted Windows and
Ubuntu images include Google Chrome, so a workflow can pass its path; no workflow runs it yet.

## Status and what is left

The committed receipts are real measurements, and they include failing combinations that still
need fixing in the screens' stylesheets. The apps run in Chromium with their main-process bridges
replaced by stand-ins that answer "not available", so the screens show their empty states. This is
not the check of the packaged Windows app that a release needs: that still has to run against the
built `.exe` on Windows, with per-combination screenshots kept as evidence.

## Suggested articles

- [Soft glass look](soft-glass-look.md)
- [Language modes](language-modes.md)
- [All features and their status](README.md)
