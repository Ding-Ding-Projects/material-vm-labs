# Handoff: soft glass redesign canvas

A full new design for all three Material VM Labs apps (manager, documentation reader, build app) and
the documentation site, in a "soft glass" look: translucent layered panels over a slowly drifting
colour field, on Material 3 Expressive components. It replaces the look of
`../01-material-vm-labs` to `../09-polish`; those stay as history. Nothing on this canvas is claimed
as built: each board's note says what it stands for and what is unbuilt.

## The look

- **Colour field:** several soft colour shapes drift behind every screen (26 to 41 seconds per cycle).
- **Glass:** panels are semi-transparent surfaces with a background blur, a one-pixel light inner
  edge and soft shadows; menus, sheets and inputs use a more opaque "raised glass" so text keeps
  4.5:1 contrast.
- **New default colour:** Lagoon cyan `#0B7DA3` (white text 4.7:1), replacing the stock violet.
  Alternates on every board: Iris `#5B4FD6`, Rose `#C23A75`, Jade `#0F7F5A`, Ember `#B4570E`.
- **Type:** Roboto Flex, Roboto Mono for addresses and code. **Shapes:** panels 32 px, cards 24 px,
  fields 16 px, chips 12 px, buttons full; shapes morph on press with a spring.
- **Light and dark:** dark is a navy-black field with glowing colour shapes.

## Pages and boards (42 boards, 12 pages)

| Page | Boards |
| --- | --- |
| Soft glass Material 3 foundations | Main, ComponentSheet |
| Shell, tabs and navigation | ShellGlass, PaletteGlass, MenusNotify |
| Machines | MachinesGlass, MachineCards, MachineDetail, CreateSheet, DomainWizard |
| Runners, receipts, media and builds | RunnersGlass, ReceiptsGlass, MediaGlass, BuildPanel, OperationsMedia |
| Onboarding and Take a tour | OnboardingGlass, TourGlass |
| Settings and personalisation | SettingsGlass, PersonalGlass, AppearanceGlass |
| Safety, locks and records | SuperConfirm, LocksGlass, AuthGlass, RecordsGlass, ChangelogDocs |
| Built-in tools | ConverterBase64, StudioJson, DiskOllama, DrawExtensions, UpdatesGlass, MinecraftGlass |
| Required features | FeatureChecklist (every applicable catalogue id and the board that covers it), RepositoryRecords |
| Docs site | DocsHome, DocsArticle, DocsCanvas, DocsPhone |
| Phone boards | PhoneMachines, PhoneDetail, PhoneSettings, PhoneTabs |
| Build and Docs apps | BuildApp, DocsReader |

Every board has a note beside it in `canvas.json`.

## Tweaks

Every board: `seed` (default `#0B7DA3`), `dark` (off), `motion` (on). Also `stage` (loaded, loading,
empty, error, success, as fits) on most screen boards, and `density` (comfortable, compact) on
ComponentSheet, ShellGlass, MachineCards and SettingsGlass.

## Motion

- Every board: the drifting colour field, staggered entrances, hover and press transitions.
- Dramatic, each with a cause: live rings and address sweeps on running machines; flowing
  three-colour progress; success bursts; failure shakes; sheets rising over a blur; onboarding step
  pops; the tour spotlight gliding to its target; the super confirmation arming glow and shockwave;
  the wording-file celebration; streaming build output; floating hero cards on the docs site.
- Normal motion only: FeatureChecklist, PhoneSettings, StudioJson.
- LifecycleMotion: the six machine lifecycle moments (create, start, stop, reset to baseline, snapshot, delete), each played once after the real operation succeeds; built in `companion/renderer/shared/lifecycle.js` and `lifecycle.css`, with frames in `frames/lifecycle-*.png`.
- The `motion` Tweak and the system's reduced-motion setting stop all of it; every still frame reads
  on its own.

## Illustrative content

Release times, version 0.1.1, shortened hashes, the hardware line and model-fit verdicts, the
"Har gow" code name and the QR code are illustrations; the QR code does not scan. Board notes say so.

## Review and frames

`frames/` holds Chromium renders of every board (light, plus dark and alternate stages for some),
made with a stand-in for the canvas runtime and the boards' own fonts. The review found no runtime
errors and no content past a frame. One board change was made in review: the wording-file
celebration headline reads "Personal wording".

- 2026-12-03: OperationsMedia built in the manager: the Running operations panel (icon header,
  connected Top, Bottom and Float group, reset and collapse icon buttons, one card per operation
  with an icon tile, segmented step bar and step rows from real "Step N of M" and GitHub step
  lines, status chip and output tail) and the Media card grid (six cards with real statuses and
  progress only while this app is working). Source: `companion/renderer/manager/operations.js`,
  `media-view.js` and `ops-media.css`; frames `frames/opsmedia-*.png` (light, dark, 390 px phone
  and Cantonese, stubbed data in headless Chrome).

- 2026-12-04: TabsRedo built in the shared workspace of all three apps (and the site's article
  workspace): one row with New tab and an Arrange tabs Material 3 menu (the shared menu component,
  `MVLContext.menuButton` in `contextmenu.js`) at the end of the strip, tabs that hug their label with
  the rail icon (machine tabs: the system badge), an icon-only close in a 48 px target, the springy
  3 px seed indicator, sideways scroll with a right-edge fade, 44 px phone tabs with close in the
  more_vert menu and long press, one label per tab in bilingual mode. Source:
  `companion/renderer/shared/workspace.js`, `workspace.css`, `glass.css`; frames `frames/tabs-*.png`
  (manager, docs and build; light, dark, 390 px phone, English, Cantonese and bilingual, the Arrange
  menu open and a hovered inactive tab; stubbed data in headless Chrome).
- 2026-12-04: UglyFixes built in all three apps: Settings section index with an icon per section, a
  tonal current pill that follows scroll and keyboard movement, empty cards not shown; the page
  search hidden from an icon button at the end of its field and brought back from a round header
  button; the GitHub sign-in chip and the Receipts toolbar with icons and real counts; runner and
  domain controller wizard steps with icons, filled checks and a progress bar; coloured icon tiles
  on the first-run welcome with the card sized to its content; 40 px named colour swatches and the
  credential disclosure as a tonal key button. Source: `manager/app.js`, `runner.js`,
  `dc-wizard.js`, `shared/panels.js`, `glass-screens.css`, `onboarding.css`, `mvl.css` and
  `tools/personal.css`; frames `frames/ugly-*.png` (before and after, light, dark, 390 px phone and
  Cantonese, stubbed data in headless Chrome).
- 2026-12-04: ColorPicker built as the one shared picker in all three apps and on the site
  (`shared/colour-picker.js`, `colour-picker.css`): saturation and brightness field, hue (and
  opacity) rails with keyboard, HEX/RGB/HSL with any notation, translator, paste, eyedropper where
  available, presets, last 8, named favourites, Surprise me, Reset, Cancel restores, and the animated
  rainbow in every picker. Any seed colour gets its full light and dark scheme on the device
  (`seed-scheme.js` with the vendored `@material/material-color-utilities` 0.3.0); the rainbow seed
  turns the whole scheme with the one global rainbow hue. Appearance has Rainbow and Custom swatches;
  the drawing pens' Any opens the picker. Frames `frames/colour-*.png` (light, dark, 390 px phone,
  Cantonese, coral and lime seeds on Machines, the rainbow seed mid-cycle in light and dark, the
  picker on the rainbow, and the pen picker; stubbed data in headless Chrome).

## Not yet done

- The apps and the site are not yet rebuilt to this design; that work follows in feature groups.
- Cantonese text rendered as empty boxes in the headless renders only because that machine lacked a
  Chinese font.
