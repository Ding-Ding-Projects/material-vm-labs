# Scheduled settings

Rules that change theme, language, seed colour, motion, the display name and the focus modes during chosen weekdays and times.

Status: **In progress**. Local rules are built in the three desktop apps. External sources are not built. Not on the documentation site.

## What it does

Each rule names the days, the start and end time and the values to use. Scheduled values are
temporary overrides: they are never saved as your base settings, which come back as soon as no rule
applies. When rules overlap, the precedence is the one defined and tested in
`companion/renderer/shared/tools/personal-core.js`. Times follow this computer's time zone.

## Where it is

**Tools → Scheduled settings** in each desktop app, and the manager's Settings.

## What is not done

- An HTTPS API source and a Home Assistant switch can be chosen, but they need a main-process
  fetcher and the operating-system credential vault, which this build does not have. Such a rule is
  kept, shown as unavailable with that reason, and skipped, so your base setting stays in effect.
- The documentation site has no scheduled settings.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-schedule.js` and the focused tests in
`tests/personal.test.mjs`. No packaged run.

## Suggested articles

- [Focus and low-stimulation modes](focus-modes.md)
- [English, Cantonese and bilingual modes](language-modes.md)
- [All features and their status](README.md)
