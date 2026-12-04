# Offline documentation inside the apps

Every article in this documentation is bundled into the apps at build time and readable offline, with search.

Status: **In progress**. Bundling and reading work; the completeness check and offline Cantonese articles are missing.

## What it does

At build time every Markdown file under `docs/`, plus the README, roadmap and handoff notes, is
rendered to HTML and bundled. The documentation reader and the manager's Docs destination show it
with search; links between articles open inside the app and images are embedded.

## When something goes wrong

A link to a file that is not bundled shows as a dead link with the missing path.

## What is missing

- No check fails the build when an article, or the target of a link between articles, is missing
  from the bundle. A missing article is only noticed when someone follows the dead link.
- The Hong Kong Cantonese twins (`*.yue.md`) are left out of the app bundle on purpose and are
  readable only on the documentation site, so Cantonese articles are not available offline.
- The offline reader has not been checked in a packaged Windows build for every article.

## How it was checked

The bundle is produced by `companion/tools/prepare.mjs` on every companion build.

## Suggested articles

- [Phone-size PDF edition](pdf-edition.md)
- [Version and build time on the first screen](version-on-first-screen.md)
- [All features and their status](README.md)
