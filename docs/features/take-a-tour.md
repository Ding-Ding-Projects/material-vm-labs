# Take a tour

A guided walk through the real controls of the manager, the build app and the documentation app,
one control at a time.

Status: **In progress**. Built in the three desktop apps and checked in a headless browser; not yet
checked in a packaged Windows build.

## What it does

A small coach card sits beside the live control it explains, and a highlight ring marks that control.
The card shows "Step N of M", the name of the tour, a short explanation, and **Back**, **Skip this
step**, **Next** (**Finish** on the last step) and a close button. The rest of the window dims but
stays usable; closing the tour never blocks anything.

- **Tours.** The manager has a workspace tour (Create machine, pages and tabs, New tab, the command
  palette, the hypervisor chip, page tours) and its own short tour for each page: Machines, Runners,
  Receipts, Media, Build, Docs and Settings. A page tour switches to its page first. The build app and
  the documentation app each have one tour of their main screen.
- **Controls that are not on screen.** When the app can show the control, for example a page that is
  not showing or the documentation home, the card says so and offers **Show it**. When it cannot,
  such as the hypervisor chip on a phone-width window, the step is skipped and the skip is announced
  and shown, never pointed at nothing.
- **Remembered.** Progress is kept per tour on this device (`mvl.tour.<app>` in local storage).
  Closing a tour keeps its place; starting it again resumes there. A finished tour starts over.
- **Offered, never forced.** When first-run setup finishes, and on later starts until you answer it,
  a note offers **Take a tour** or **Not now**.
- **Keyboard and screen readers.** Focus moves to the card and returns to whatever started the tour.
  Esc closes, Left and Right arrows move, Enter on the card moves on. Each step is announced in a
  polite live region, sentence by sentence so the language switch translates it.
- **Motion.** The spotlight glides between steps. With motion off or reduced motion it moves
  instantly and the ring does not pulse. In forced colours the ring uses the system highlight.
- **Languages.** Every step and control is translated to Hong Kong Cantonese, and bilingual mode and
  personal wording apply as everywhere else.

## Where it is

- **Settings**: in the manager, the Setup card on the Settings page has **Take a tour** and a button
  for each page tour. In the build and documentation apps, the Setup section of the Settings dialog
  has the same.
- **Command palette** (`Ctrl+Shift+F`): **Take a tour**, and in the manager **Take a tour of this
  page** and **Take a tour: Machines** and so on.
- These apps have no separate Help surface, so the tour is not listed under Help.

Design source: `design/canvases/10-soft-glass/TourGlass.dc.html`. Code:
`companion/renderer/shared/tour.js` and `tour.css`.

## What is not done

- Not yet checked in a packaged Windows build or with a real screen reader.
- The documentation site has no tour of its own yet.

## How it was checked

`tests/tour.test.mjs` covers the tour catalogue and step order, skipping a missing control, Back and
the end of a tour, the keyboard map, saved and resumed progress, card placement and the Cantonese
translations. The three apps were run in headless Chromium with stubbed app data: start, Next, Back,
Skip, close and resume, a page tour switching pages, a missing control skipped at 390 px, **Show
it**, the Settings entries, reduced motion and Cantonese. Screenshots, light and dark at 1440 and
390 px wide: `design/canvases/10-soft-glass/frames/tour-*.png`.

## Suggested articles

- [All features and their status](README.md)
- [Offline documentation inside the apps](offline-documentation.md)
