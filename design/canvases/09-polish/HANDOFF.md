# Handoff: polish canvas

Several elements of the manager still looked like browser or library defaults rather than a
designed Material 3 app. This canvas is the design source for replacing them. Every action, filter
and count from the calm canvas (`../04-manager-calm`) is unchanged; only how they look and move.

## What looked generic, and what replaced it

| Element | Before | After |
| --- | --- | --- |
| Arrange tabs and Active group | Native `<select>` with the operating system's border and arrow | Material 3 menu buttons: 48 px pill, tonal fill, chevron. The native select stays underneath for the keyboard, screen readers and the platform menu. |
| New tab | Small tonal button with no icon | 48 px tonal pill with a plus icon |
| Tab strip | Flat grey band; "× Close" printed on every tab | Rounded strip with a filled pill on the active tab. Close shows on the active tab, and on other tabs on hover or keyboard focus; always on touch screens. |
| Version line without metadata | Red error-coloured text across the top | A quiet tonal notice chip with an information icon |
| Machine badge | The same terminal glyph for every Linux machine, the same grid for a domain controller | One glyph, shape and tone per system (Windows 11, domain controller, Ubuntu, Ubuntu Desktop, Debian, runner duty), with a power dot: green and pulsing when running, spinning while creating or working, grey when off |
| Hypervisor and system names | Raw identifiers such as `hyperv` and `ubuntu-desktop` | Hyper-V, VMware, VirtualBox; Ubuntu Desktop 24.04 and the other system names |
| Summary counts | Three grey pills | One segmented bar (running, idle, hosting runners) with the counts as text beside it |
| Filter chips | 32 px outlined boxes | 40 px chips; the selected chip gains a check mark |

## Second pass: modern Material 3 Expressive throughout, with colourful motion

| Element | Before | After |
| --- | --- | --- |
| Info buttons on guided controls | Alone on their own line above each field, switch or picker | On the label row for fields; at the right edge, with room kept, for switches, pickers and swatches; inside the top corner for whole cards |
| Text fields | Filled box with an underline | Rounded outlined box; a two-pixel primary ring and soft glow on focus |
| Pickers with four or more choices | One track; long labels cut off ("Ubuntu Desktop 2", "Domain controlle") | Wrapping chips with a check on the chosen one |
| Pickers with two or three choices | One grey track with a sliding square | Connected button group: full outer corners, tight inner corners, the chosen one morphs to a full pill |
| Switches | Plain handle | A check rides the handle when on |
| Empty states | A heading in a grey box | A floating icon tile with a halo, matched to the page (receipts, machines, runners, docs, search) |
| First-run setup | A tall card with empty space; plain tiles | The card fits its content; numbered, shaped tiles that lift; the progress bar fills on arrival; a finished step pops with three coloured rings |
| Page headings | Plain | Three Material shapes in primary, tertiary and success colours drift on their own paths behind the right side |
| Sheets | Appeared over a dimmed page | Rise in over a blurred page |
| Running machines | Static address row | A slow multicoloured light sweep along the address; the creating dot is a three-colour spinner |
| Tabs | Pill only | The newly active tab pops into its pill |
| Details | Lowercase "screenshot" button | "Screenshot" |
| Everywhere | Per-component focus outlines only | One focus ring wherever a component has none; theme-coloured selection and scrollbars |

## Pages and boards

| Page | Board | Size | Tweaks | Note beside it |
| --- | --- | --- | --- | --- |
| Workspace bar and tabs | `Main.dc.html` | 1440 x 460 | seed, dark, motion | What changed in the workspace bar; click tabs, hover, open Arrange tabs |
| Machines Material 3 polish | `MachinesPolish.dc.html` | 1440 x 1040 (page) | seed, dark, motion, stage (loaded, loading, empty) | Badges, chips, meter, names |
| Machines Material 3 polish | `OsBadges.dc.html` | 1180 x 560 | seed, dark, motion | Every system in off, running and creating |
| Phone boards | `MachinesPhone.dc.html` | 390 x 844 | seed, dark, motion | The same page at phone width |
| Forms: inline info, modern fields | `CreateSheet.dc.html` | 760 x 900 | seed, dark, motion | Info buttons on the label row, outlined fields, wrapping system chips |
| Empty states | `EmptyStates.dc.html` | 1440 x 560 | seed, dark, motion | Icon tile with a halo for three empty pages |
| First-run setup | `Onboarding.dc.html` | 1440 x 900 | seed, dark, motion | Fitted card, numbered shaped tiles, filling progress |
| Dramatic moments | `Motion.dc.html` | 1440 x 720 | seed, dark, motion | Drifting colour shapes, sheet arrival, live sweep, step burst; Replay |
| Material 3 Expressive components | `Components.dc.html` | 1440 x 620 | seed, dark, motion | Connected button group, switch check, press shapes |

`seed`, `dark` and `motion` use the same names and defaults on every board (`#6750A4`, off, on).

## Motion per board

- `Main.dc.html`: staged entrance of the three rows; the active-tab pill slides between tabs; the
  menu opens with a short scale-in; close buttons fade in on hover.
- `MachinesPolish.dc.html`: header, chips and cards enter in a stagger; running badges pulse a
  ring; cards lift and the badge tilts on hover; the loading stage sweeps a skeleton.
- `OsBadges.dc.html`: cells pop in a stagger; the running dot pulses; the creating dot spins.
- `MachinesPhone.dc.html`: staged entrance; running dots pulse.
- `CreateSheet.dc.html`: the sheet rises over a fading scrim; chips and fields animate state changes.
- `EmptyStates.dc.html`: cards enter in a stagger; icon tiles float and send out a halo.
- `Onboarding.dc.html`: staged entrance; the progress bar fills; tiles lift on hover.
- `Motion.dc.html`: three colour shapes drift on separate paths; the sheet rises over a blur; a multicoloured light sweeps the live address; a finished step pops with three coloured rings.
- `Components.dc.html`: button group corners morph with a spring; the switch handle slides and grows; buttons square off on press; cards round on hover.

The motion Tweak and the system's reduced-motion setting stop all of it. The app follows the same
rules: `companion/renderer/shared/polish.css` stops every animation when motion is off
(`data-motion="off"`) or reduced motion is requested.

## Built in the app

- `companion/renderer/shared/polish.css`, loaded last in all three apps.
- `companion/renderer/manager/app.js`: per-system badge and power dot, hypervisor and system names,
  the segmented summary bar.
- `companion/renderer/manager/app.js`, `manager/runner.js`, `shared/docs-reader.js`, `shared/tabs.js`: each
  empty state names its icon (`data-glyph`).
- `companion/renderer/shared/i18n-zh-hk.js`: Cantonese for the summary bar's accessible label and the
  corrected Screenshot labels.

## Review and frames

`frames/` holds before and after screenshots of the manager renderer at 1440 x 1000 and 390 x 844,
rendered in Chromium with the app's bundled fonts and a stand-in machine list. The fresh review of
those frames found the first boards showed a Linux filter and a creating segment the app does not
have; both boards were corrected to the app's real filters and counts. The second pass found the
info button covering the last segment, swatch or switch in Settings (room is now kept beside those
controls), the floating Create machine button slipping under the Settings cards once the heading
became its own layer (the heading layer now sits above the cards), and the heading shapes reaching
over the first card (made smaller and raised).

Stageshow guidance (pinned cache, commit `299140f`) was applied for restraint, hierarchy, icons
(no vendor logos, no letter-in-a-square marks) and motion with a cause. Its marketing-demo rules
(cursor choreography, satellites, plates) do not apply to real app screens.

## Not yet checked

- The packaged Windows apps. These frames come from the renderer in a browser, not from a built
  installer.
- Dark theme screenshots of the app itself (the boards cover dark through the Tweak).
- Changing the default seed colour. The baseline violet is still the default; it can be changed per
  person in Appearance. Whether the product should ship a different default is the owner's call.
