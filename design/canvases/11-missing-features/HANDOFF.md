# Handoff: missing features canvas

Every board is drawn inside the full app shell, in the soft glass look of `../10-soft-glass`
(Lagoon cyan `#0B7DA3`, Roboto Flex and Roboto Mono, Material Symbols Rounded, glass over a drifting
colour field). The shell carries the required surfaces on every board: a frameless title bar with
the version and last-update time, every tab open (with New tab and Arrange tabs), a navigation rail,
page search with the regex builder, the `Ctrl+Shift+F` command palette with live toggles, language
English, Cantonese or both, the notification centre, a toy lock, the dim sum surprise, the Status Hub
line, "Update coming soon" with progress, a live chart, the playfulness level, Take a tour with a
coach card, and a context menu with shortcuts on right-click. Tabs, rail, language, palette,
notifications and tour work in Play.

Built and pushed: the .NET SDK installer, the workflow converter with guest tools and matrix entries, two keys on every action that loses work (nothing typed), folding search, typed sources in the type generator, the Ollama guided installer and the HTTPS and Home Assistant settings sources. The API running machine is designed and not built yet.

## Pages and boards (10 boards, 3 pages)

| Page | Board | Stands for | State |
| --- | --- | --- | --- |
| Fixes | Main | Creating a lab machine installs the .NET 8 SDK itself (`Install-MvlDotnetSdk`) | Built in the module; the manager streams the steps as text, not this card |
| Fixes | RunnerRetarget | `mvl runner convert`: workflow copies for the lab machine runner, Windows matrix entries, guest tools installed inside the machine | Built in the CLI; no manager screen yet |
| Missing features to build | ScheduledSources | HTTPS JSON and Home Assistant settings sources beside local rules | Built |
| Missing features to build | OllamaInstaller | Guided Ollama install from the official release with SHA-256 and signature checks | Built on Windows; no real install run yet |
| Missing features to build | TypeInputs | JSON Schema, TypeScript and GraphQL input for the type generator | Built |
| Missing features to build | SuperConfirmAll | Turn Key 1, turn Key 2, then slide, on every action that loses work; nothing is typed | Built |
| Missing features to build | CollapsibleSearch | Search rows that fold into a button on Receipts, Runners, the documentation reader, the changelog and the settings history | Built |
| Missing features to build | ApiRunner | API running machine at parity with Postman: collections, environments, every auth type, scripts and tests, runner, protocols, import and export | Designed, unbuilt |
| Required features | FeatureAtlas | All 122 applicable catalogue features with status from `ROADMAP.md`: 9 built, 81 partly built, 6 unbuilt, 26 not in the roadmap | Read 10 December 2026 |
| Required features | Completeness | Roadmap counts (31 finished, 61 in progress, 23 open checks, 3 planned or waiting), today's pushes, next batch | Read 10 December 2026 |

Every board has a note beside it in `canvas.json`.

## Tweaks

Every board: `seed` (default `#0B7DA3`), `dark` (off), `motion` (on) and `overlay` (none, palette,
menu, notifications, tour). Plus `stage` on Main, RunnerRetarget, ScheduledSources, OllamaInstaller,
SuperConfirmAll and ApiRunner, `input` on TypeInputs, `open` on CollapsibleSearch, `status` on FeatureAtlas and
`filter` on Completeness.

## Motion

Drifting colour field and rising entrances on every board. Dramatic, each with a cause: segmented
progress that flows while a step runs, step pops with a pulse ring, success bursts, failure shakes,
the hold-to-delete fill, overlays rising over a scrim, the Status Hub pulse, the live chart drawing
itself and the status ring popping in. The `motion` Tweak and the system's reduced-motion setting
stop all of it; every still frame reads on its own.
