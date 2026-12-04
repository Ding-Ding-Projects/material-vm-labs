# Dim sum surprise

Now and then at startup a desktop app shows one dim sum dish with its English and Cantonese names and a photo from the public dim sum catalogue.

Status: **In progress**. Built in the three desktop apps and on the documentation site.

## What it does

Each launch draws once, with a 10% chance. The card is small, does not block work, never takes focus,
leaves on its own and is announced politely to screen readers. It is not shown during first-run setup
or while a dialog, confirmation or full-screen overlay is open. The main process reads the public
catalogue, keeps a small cache in the app-data folder with the source address and revision, and
hands the photo to the page as a data URL, so the page itself never uses the network. Any failure
just means no card.

The **Dim sum** section of Settings has a **Dim sum surprise** switch that cannot be turned off: it
slides back on and says so, and nothing is ever stored as off. School mode removes every dim sum
feature while it is on.

## What is not done

- The startup check looks for open dialogs and overlays only. It does not check for an error, an
  update in progress or a running task.
- On the documentation site there is a 10% chance once per browser session, and the Tools page can show one at any time. A static site has no main process, so the browser reads the same public catalogue and release list from GitHub itself (cached for a day in local storage) and loads the photo from the published release file. The card says while the photo is loading, and says plainly when the catalogue or the photo cannot be reached. This is the only network use on the site.
- Needs the network the first time; without it, and without a cached catalogue, no card appears.

## How it was checked

Source reading of `companion/renderer/shared/dimsum.js` and `companion/src/shared/dimsum-ipc.js`. No packaged run.

## Suggested articles

- [School mode](school-mode.md)
- [All features and their status](README.md)
