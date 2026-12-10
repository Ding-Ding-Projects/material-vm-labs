# Scheduled settings

Rules that change theme, language, seed colour, motion, the display name and the focus modes during chosen weekdays and times.

Status: **Shipped** in the three desktop apps, with local rules, HTTPS API sources and Home Assistant sources. Local rules on the documentation site.

## What it does

Each rule names the days, the start and end time and the values to use. Scheduled values are
temporary overrides: they are never saved as your base settings, which come back as soon as no rule
applies. When rules overlap, the precedence is the one defined and tested in
`companion/renderer/shared/tools/personal-core.js`. Times follow this computer's time zone.

## External sources

A rule can also depend on something outside this computer. Choose **Value comes from**:

- **HTTPS API: applies while it says active.** The address of a JSON document such as
  `{"active": true}`. HTTPS only, with an optional bearer token.
- **Home Assistant entity: applies while it is on.** The Home Assistant address, an entity id such
  as `input_boolean.focus_time`, and a long-lived access token. The entity counts as on when its
  state is on, home, open, true, playing or active. Home Assistant on this network (localhost,
  `.local`, `.lan`, `.home.arpa` or a private address) may use http; anywhere else it must be https.

The source is read by the app's main process, never by the page: at most 64 KB, within 8 seconds,
every minute while the rule's window is open. The rule applies inside its window only while the
latest answer, from the last 5 minutes, says on. Otherwise it is skipped and its line in the list
says why (source off, unreachable with the exact reason, or no answer for 5 minutes), and the base
setting or a lower rule stays in effect.

A token is sealed with the operating system's credential store (DPAPI on Windows), kept apart from
the rule under the rule's id, never shown again, and never part of an exported rules file. **Test
now** asks the source once and says what it answered; **Forget the stored token** removes it. When
the credential store is not available, no token is kept and the panel says so.

## Where it is

**Tools → Scheduled settings** in each desktop app, and the manager's Settings.

## What is not done

- Only the on or off answer of a source is used; a source cannot set a value such as a colour.
- On the documentation site, rules on the browser's own clock work; HTTPS and Home Assistant sources
  need the desktop app and say so.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-schedule.js` and the focused tests in
`tests/personal.test.mjs` and `tests/settings-sources.test.mjs` (the address and answer rules, the
main-process reader against a real local HTTP server with a sealed token and the 64 KB cap, and the
panel testing a Home Assistant source and applying the rule in a browser with a mocked bridge). No
packaged run and no real Home Assistant yet.

## Suggested articles

- [Focus and low-stimulation modes](focus-modes.md)
- [English, Cantonese and bilingual modes](language-modes.md)
- [All features and their status](README.md)
