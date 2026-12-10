# Handoff: missing features canvas

Boards for the fixes and the unbuilt or partly built features named in `ROADMAP.md`, in the soft
glass look of `../10-soft-glass` (Lagoon cyan `#0B7DA3`, Roboto Flex, glass over a drifting colour
field). Nothing here is claimed as built except the .NET SDK installer and the workflow converter.

## Pages and boards (8 boards, 3 pages)

| Page | Board | Stands for | State |
| --- | --- | --- | --- |
| Fixes | Main | Creating a lab machine installs the .NET 8 SDK itself (`Install-MvlDotnetSdk`) | Built in the module; the manager shows the same steps as streamed text, not this card |
| Fixes | RunnerRetarget | `mvl runner convert`: a copy of each workflow with Windows jobs moved to the lab machine runner | Built in the CLI; no manager screen yet |
| Missing features to build | ScheduledSources | HTTPS JSON and Home Assistant settings sources | Unbuilt |
| Missing features to build | OllamaInstaller | Guided Ollama install from the official release with a SHA-256 check | Unbuilt |
| Missing features to build | TypeInputs | JSON Schema, TypeScript and GraphQL input for the type generator | Unbuilt |
| Missing features to build | SuperConfirmAll | Type the name, then hold, on every destructive action | Unbuilt (type-the-name only today) |
| Missing features to build | CollapsibleSearch | Search rows that fold into a button on Receipts, Media and Runners | Unbuilt |
| Completeness | Completeness | Real roadmap counts on 9 December 2026: 26 finished, 64 in progress, 22 open checks, 4 planned or waiting | Read from `ROADMAP.md` |

Every board has a note beside it in `canvas.json`.

## Tweaks

Every board: `seed` (default `#0B7DA3`), `dark` (off), `motion` (on). Plus `stage` on Main,
RunnerRetarget, ScheduledSources, OllamaInstaller and SuperConfirmAll, `input` on TypeInputs, `open`
on CollapsibleSearch and `filter` on Completeness.

## Motion

Drifting colour field and staggered entrances on every board. Dramatic, each with a cause: the
flowing progress bar while installing, step pops as each step starts, the success pop, the failure
shake, the hold-to-delete fill. The `motion` Tweak and the system's reduced-motion setting stop all of it.
