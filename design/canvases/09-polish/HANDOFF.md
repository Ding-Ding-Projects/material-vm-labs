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

## Pages and boards

| Page | Board | Size | Tweaks | Note beside it |
| --- | --- | --- | --- | --- |
| Workspace bar and tabs | `Main.dc.html` | 1440 x 460 | seed, dark, motion | What changed in the workspace bar; click tabs, hover, open Arrange tabs |
| Machines Material 3 polish | `MachinesPolish.dc.html` | 1440 x 1040 (page) | seed, dark, motion, stage (loaded, loading, empty) | Badges, chips, meter, names |
| Machines Material 3 polish | `OsBadges.dc.html` | 1180 x 560 | seed, dark, motion | Every system in off, running and creating |
| Phone boards | `MachinesPhone.dc.html` | 390 x 844 | seed, dark, motion | The same page at phone width |

`seed`, `dark` and `motion` use the same names and defaults on every board (`#6750A4`, off, on).

## Motion per board

- `Main.dc.html`: staged entrance of the three rows; the active-tab pill slides between tabs; the
  menu opens with a short scale-in; close buttons fade in on hover.
- `MachinesPolish.dc.html`: header, chips and cards enter in a stagger; running badges pulse a
  ring; cards lift and the badge tilts on hover; the loading stage sweeps a skeleton.
- `OsBadges.dc.html`: cells pop in a stagger; the running dot pulses; the creating dot spins.
- `MachinesPhone.dc.html`: staged entrance; running dots pulse.

The motion Tweak and the system's reduced-motion setting stop all of it. The app follows the same
rules: `companion/renderer/shared/polish.css` stops every animation when motion is off
(`data-motion="off"`) or reduced motion is requested.

## Built in the app

- `companion/renderer/shared/polish.css`, loaded last in the manager and after the tab styles in
  the build and documentation apps.
- `companion/renderer/manager/app.js`: per-system badge and power dot, hypervisor and system names,
  the segmented summary bar.
- `companion/renderer/shared/i18n-zh-hk.js`: Cantonese for the summary bar's accessible label.

## Review and frames

`frames/` holds before and after screenshots of the manager renderer at 1440 x 1000 and 390 x 844,
rendered in Chromium with the app's bundled fonts and a stand-in machine list. The fresh review of
those frames found the first boards showed a Linux filter and a creating segment the app does not
have; both boards were corrected to the app's real filters and counts.

Stageshow guidance (pinned cache, commit `299140f`) was applied for restraint, hierarchy, icons
(no vendor logos, no letter-in-a-square marks) and motion with a cause. Its marketing-demo rules
(cursor choreography, satellites, plates) do not apply to real app screens.

## Not yet checked

- The packaged Windows apps. These frames come from the renderer in a browser, not from a built
  installer.
- Dark theme screenshots of the app itself (the boards cover dark through the Tweak).
- Changing the default seed colour. The baseline violet is still the default; it can be changed per
  person in Appearance. Whether the product should ship a different default is the owner's call.
