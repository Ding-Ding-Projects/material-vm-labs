# Rendered provider text

Text written by someone else, such as extension reports, is shown as formatted Markdown in a safe view.

Status: **In progress**. The renderer is loaded in the three desktop apps but is used only for extension reports in the manager. Release notes are not rendered in the apps yet.

## What it does

One shared renderer parses a safe Markdown subset (headings, paragraphs, emphasis, inline and fenced
code, lists with task boxes, quotes, rules, simple tables, links and emoji shortcodes) and builds the
page with plain DOM elements and text only. Raw HTML stays visible as text, nothing runs, images are
not fetched (they show as a link), and links open only through the main process after a click.
Source text over 200,000 characters or nested deeper than six levels is limited. Empty text shows an
honest empty state.

## What is not done

- The update banner's **Release notes** button opens the release page outside the app instead of
  rendering the notes.
- Issue, pull request and commit text are not shown anywhere in the apps yet.
- The documentation site does not use this renderer.

## How it was checked

Source reading of `companion/renderer/shared/tools/guidance-render.js` and the parser tests in
`tests/guidance.test.mjs`. No packaged run.

## Suggested articles

- [Automatic updates](automatic-updates.md)
- [Writing extensions](../extensions/README.md)
- [All features and their status](README.md)
