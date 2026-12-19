# Features and status

[Set a housekeeping reminder](housekeeping-reminders.md)

[Arrange your workspace](docked-workspaces.md)

[Check a build or release](public-status.md)

Every feature Material VM Labs has or plans, grouped by area, with an honest status.

| Status | Meaning |
| --- | --- |
| **Shipped** | The code is in this repository and does what the paragraph says. |
| **In progress** | Some of it is in the code; the rest is still being built or checked. |
| **Planned** | Not in the code yet. |

Shipped is not the same as proven on every machine. Anything still waiting for a check on real
hardware is listed under "Not yet verified" in the [roadmap](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/ROADMAP.md).

Related guides:

- [Getting started](../getting-started/README.md): make your first lab machine.
- [Fresh builds](../building/README.md): prove a repository builds on a fresh host.
- [Self-hosted runners](../runners/README.md): give a private repository its own runner.
- [Reference](../reference/README.md): commands, media checks, hypervisors and security.


## Required features inventory

This inventory counts the project's required feature list against the code on December 3, 2026. It
is a reading of the source, not release proof: no feature below has been verified end to end in a
packaged release on every surface it applies to.

- **Built**: code exists that covers the main requirement on every surface the feature applies to
  (the three desktop apps, the documentation site or the repository).
- **Partial**: some of it is in the code, or it reaches only some of its surfaces.
- **Unbuilt**: no code for it yet.

114 features apply to this project: **16 built**, **98 partial** and **0 unbuilt**.

| Group | Applies | Built | Partial | Unbuilt |
| --- | ---: | ---: | ---: | ---: |
| Language, voice and personalisation | 12 | 1 | 11 | 0 |
| Material design, appearance and layout | 12 | 0 | 12 | 0 |
| Navigation, search and commands | 13 | 0 | 13 | 0 |
| Safety, locks and authentication | 8 | 1 | 7 | 0 |
| Records, history and messages | 9 | 1 | 8 | 0 |
| Built-in tools and hand-off | 12 | 1 | 11 | 0 |
| Completeness and evidence | 8 | 2 | 6 | 0 |
| Documentation site and shared links | 9 | 2 | 7 | 0 |
| Status reporting | 1 | 0 | 1 | 0 |
| Build and install | 9 | 2 | 7 | 0 |
| Release pipeline | 7 | 0 | 7 | 0 |
| Repository records | 14 | 6 | 8 | 0 |
| **Total** | **114** | **16** | **98** | **0** |

**Built:** language modes; no paywalls; dockview workspaces; drawing and annotation; front-screen
version and updated-at line; design files in `design/`; the site linked from the repository; the
phone-size PDF edition; `build.bat` and `build-installer.bat`; the unsigned Squirrel.Windows
installer; the sanitized instruction mirror and the vocabulary-discipline section in `AGENTS.md`;
the roadmap checklist; the recorded absence of an HTTP API; `HANDOFF.md`; and `CLOSEOUT_PROMPT.md`.

**Moved from unbuilt to partial on December 3:** the layout probe matrix (runs in headless
Chromium with committed receipts; not yet against the packaged Windows app), the repository
operational skill (written and checked; not yet evaluated or held in the private skill catalogue),
the Minecraft whitelist self-approval flow (module, page and tests; the code cannot reach visitors
until a server plugin exists, so the apps show it as unavailable), the screen recording (script
written; not yet run on a Windows desktop, no recording committed), and discussion records and the
linked project board (templates, procedure and a read-only check; the GitHub side waits on the
owner).

**Partial** covers everything else that applies. Many partial features are built in all three
desktop apps but still missing from the documentation site (for example scheduled settings, settings
history, guided forms and the external editor). Playfulness levels, School mode, narration, focus
modes, dim sum surprise, the colour picker, context menus, the notification centre, element locks,
the authenticator, the changelog viewer, a settings export and the Base64 and file converter tools
reached the site's Tools page on December 3. Guided forms and info buttons, extensions, the external editor and update checks
now reach all three desktop apps; live charts remain manager only. Each section below says which
apps a feature reaches and what is not done.

Twelve list items do not apply here: a job-document wording rule, browser-extension download
hand-off, three status-service integrations, the encrypted builder for private repositories, a rule
for wording shown only after sign-in (the site has no signed-in area), three deliverables of the
shared instruction source itself, and two game-specific items.

## Lab machines

### Create a lab machine with one command

`mvl up` creates a Windows 11, Ubuntu 24.04 or Debian 13 machine, installs it
unattended from official evaluation media, installs the guest tools and takes a clean baseline
snapshot. Running it again resets the machine to that baseline and starts it. Windows Server 2025
domain controllers have their own article below.

Status: **Shipped**. [Full article](lab-machines.md).

### Build a Windows domain lab

A guided wizard (or `mvl dc`) makes a Windows Server 2025 domain controller from a domain name.
The Machines page shows it as a tree with its joined Windows 11 machines (`mvl member`), the
domain's users and passwords are managed in the app (`mvl users`), and Exchange Server or
Configuration Manager install with one click (`mvl role`).

Status: **In progress**. [Full article](domain-lab.md).

### Encrypted golden images

Lab images built on GitHub's free public runners in a repository of your GitHub account, encrypted
to a key that never leaves your PC, published only as ciphertext and opened by the app
(`mvl golden`). A Check download hashes switch is on by default. Guest serial logs and the last
available guest screenshot are delivered only in the encrypted build report.
Personal report wording stays on this PC and is applied only in the private desktop viewer.
The opt-in verification mode checks all three image kinds without publishing.
VirtualBox can clone a verified server VMDK into a separate writable VDI for a new domain controller.

Status: **In progress**. [Full article](golden-images.md).

### Hypervisor choice: VMware Workstation first, VirtualBox fallback

Every run picks VMware Workstation when it is usable and falls back to VirtualBox, and `mvl hv`
says which one will be used and why.

Status: **Shipped**. [Full article](hypervisor-choice.md).

### Official media download and verification

`mvl media` downloads the official evaluation image and checks its hash before any machine uses it.

Status: **Shipped**. [Full article](media-verification.md).

### Fresh-host build receipts

`mvl build` clones a repository at an exact commit inside a clean machine, runs its `build.bat` and
`build-installer.bat` with `/s`, and writes a receipt with the logs, the outputs and every
dependency the build had to download, all bound to that commit.

Status: **Shipped**. [Full article](fresh-build-receipts.md).

### Installer tests

`mvl install` returns the machine to its clean baseline, runs your installer in the signed-in guest
session and records an installer receipt with a guest screenshot.

Status: **Shipped**. [Full article](installer-tests.md).

### Self-hosted runners for private repositories

The public project's packaging and documentation checks choose a runner from live eligibility
and capacity data when the owner has approved a dedicated group. Untrusted workflows have a
version-pinned GitHub-hosted route.

A lab machine can host a self-hosted GitHub Actions runner for a private repository. The
registration token is passed on standard input and never stored, and a runner is refused when the
repository's visibility cannot be read. `mvl runner convert` writes a `.lab-runner.yml` copy of each
workflow with its Windows jobs moved to that runner and missing setup actions added, then pushes it
and can start it; the original workflows are never changed.

Status: **Shipped**. [Full article](self-hosted-runners.md).

### Remote Desktop, SSH, shared folders and network modes

Remote Desktop opens already signed in, SSH works for Linux machines, a host folder can be shared,
and each machine runs on NAT, bridged or host-only networking with an automatic NAT fallback when a
bridged address never arrives.

Status: **Shipped**. [Full article](remote-access-and-networking.md).

### Command line and keyboard TUI

`mvl` prints short lines (or `--json`) for scripts and agents, and `mvl tui` is a keyboard manager
for people.

Status: **Shipped**. Setup’s automatic PATH registration has isolated registry coverage. A built Setup install, update and uninstall run remains pending. [Full article](cli-and-tui.md).

### Guest Setup app

Inside a Windows lab machine, the Setup app walks the owner through tools, sign-in, the shared
folder and a final check in six steps, with Back, Skip and resume after a restart. Installs run in
a scheduled task, never in the app, and no password or token is ever read. The installer waits for
the network, falls back from Chocolatey to winget to the makers' signed installers, and records each
tool's real reason; Setup shows it in full, marks dependent tools as blocked, retries only what did
not install, uses the owner's applied personal wording from the seed, and has the soft glass look.

Status: **Shipped**. The soft glass restyle and the fallback installers are not yet checked on a real
Windows guest. [Full article](guest-setup-app.md).

## Apps and windows

### Manager, documentation reader and build GUI

Three desktop apps: the manager for machines, runners, receipts and media; a reader for the bundled
documentation; and a build GUI that runs the repository's build entry points with live progress.

Status: **In progress**. All three apps start; the remaining work is in the sections below.

### First-run setup wizard in every app

The manager, documentation reader and build companion each start their own setup flow when needed.
Guest Setup has a separate wizard inside the virtual machine. A fresh packaged run of each
companion still needs to confirm its setup actions, saved progress and return to the workspace.

Status: **In progress**.

### Take a tour

A guided walk through the real controls of each app: a coach card beside the live control with a
highlight ring, "Step N of M", Back, Skip this step, Next and close. The manager has a workspace tour
and one per page; the build and documentation apps have one each. Offered after first-run setup and
always available from Settings and `Ctrl+Shift+F`. Not yet checked in a packaged build.

Status: **In progress**. [Full article](take-a-tour.md).

### Custom window chrome

Frameless windows with a Material 3 title bar and working minimize, maximize and close buttons.
Guest Setup draws its own controls today; the Electron apps still use the system window-control
overlay.

Status: **In progress**.

### Separate destinations instead of one long page

Each app splits its work into destinations (Machines, Runners, Receipts, Media, Build, Docs,
Settings) and every navigation control does what its label says.

Status: **In progress**.

### Truthful empty states and real actions

Every button runs the real command, nothing pretends to succeed, and an empty list says how to
create the first item. Illustrations that are not live are labelled as demonstrations.

Status: **In progress**.

### Offline documentation inside the apps

Every English Markdown article in `docs/` is bundled at build time and readable offline in the
documentation reader and in the manager's Docs destination, with search. Missing: a check that fails
the build when an article or a link target is missing from the bundle, and offline Cantonese articles
(the `.yue.md` twins are only on the site).

Status: **In progress**. [Full article](offline-documentation.md).

### Update checks and the update banner

The installed manager checks the release feed at startup and every 4 hours, verifies the feed and
the package hashes, and shows a non-blocking banner with the version, a release-notes link, a clear
note that the files are unsigned, and Restart to install update or Later. A build that is still
being made shows as "Update coming soon" with its real stages, every job and step with its runner,
duration and bar, the run's problems linked to their log lines, and a console for the selected job's
published log ([article](update-coming-soon.md)).
The manager, the build app and the documentation app each register the update handler at startup;
only the installed manager can apply an update, and the portable build and documentation apps say
plainly that they cannot update themselves and link the release page. Releases have distinct package versions.
Applying a staged update and reopening the installed manager still need an end-to-end check.

Status: **In progress**. [Full article](automatic-updates.md).

### Version and build time on the first screen

Each app and the site show the running version and when that build was made, with seconds and a
time zone, read from the build itself. The app line loads in all three desktop apps through the shared
tools host and shows the commit time when the build recorded it, otherwise the build time. Not yet
checked in a packaged Windows build.

Status: **Shipped**. [Full article](version-on-first-screen.md).

### Rename the app

Change the name an app shows you (window title, rail, About, notifications), with a one-click
reset. Data folders, installer ids and the update feed never change. Built in all three desktop apps
(Tools → App name); not checked in a packaged build.

Status: **In progress**. [Full article](rename-the-app.md).

## Language and wording

### Personal vocabulary file

Load or drop your own JSON wording file (`{"schemaVersion": 1, "entries": {...}}`) to rename words
in the apps and on the site. It is validated in full, kept only on your device, never sent anywhere,
and Clear restores the original wording. A successful drop shows a short celebration. Duplicate
phrases are refused. When the manager creates a Windows machine for you, the applied wording goes
into that machine's seed and the Guest Setup app uses it too. A phrase written in several cases
(for example "Refused" and "REFUSED") no longer turns a lowercase word into capitals. Size and depth
limits in the apps and the TUI are still to come.

Status: **In progress**.

### English, Cantonese and bilingual modes

A persisted language choice with English, Hong Kong Cantonese and a bilingual mode that stays
readable at narrow widths. Built in all three desktop apps and on the documentation site (Settings and
the command palette). Only text in the phrase table is translated; other text stays in English.

Status: **Shipped**. [Full article](language-modes.md).

### Playfulness level and dialog emoji

Two sliders, one per language, from 1 (fully serious) to 5 (most playful), changing tone but never
facts, plus a switch that adds one decorative emoji to dialogs. Built in all three desktop apps and on
the documentation site's Tools page.

Status: **In progress**. [Full article](playfulness-and-emoji.md).

### School mode

One shared switch that keeps every desktop app in plain English and removes the playful extras until
it is turned off again with a local PIN or password. It is a comfort setting, not a security boundary.
Built in all three desktop apps. Passkey unlock is not available (the apps have no WebAuthn relying
party). The documentation site has it on its Tools page for that browser only, because it cannot
reach the record the apps share.

Status: **In progress**. [Full article](school-mode.md).

### Spoken narration

An optional narrator for app messages with a voice picker per language, rate and pitch. Built in all
three desktop apps. It does not yet detect a running screen reader, so it does not go quiet on its
own. The documentation site has it on its Tools page, with the browser's own Web Speech voices.

Status: **In progress**. [Full article](spoken-narration.md).

### Accessibility tools

A ♿ button on every screen, inside dialogs and on every site page: text size, contrast, reduced
motion, a stronger focus ring, larger targets, read-aloud that never reads secrets, keyboard help
and reset; hiding it needs a confirmation and Settings brings it back. Not yet checked in a packaged
build.

Status: **In progress**. [Full article](accessibility-tools.md).

### Action sounds

Short sounds for meaningful actions and outcomes, with a Settings switch that turns them off and
respect for mute and volume. The sound engine exists; wiring it into every app and Settings is in
progress.

Status: **In progress**.

### Scheduled settings

Rules that switch language, theme, seed colour, motion, the display name and the focus modes by day
and time, built in all three desktop apps. A rule can also follow an HTTPS JSON document or a Home
Assistant entity, read by the main process with its token sealed by the operating system. On the
documentation site, rules on the browser's own clock work; the HTTPS and Home Assistant sources say
they need the desktop app.

Status: **Shipped**. [Full article](scheduled-settings.md).

### Focus and low-stimulation modes

Separate switches for Focus, Low stimulation, Time awareness, One thing at a time and Momentum, each
off by default and described in plain, non-medical words. Built in all three desktop apps (Tools →
ADHD modes) and on the documentation site's Tools page.

Status: **In progress**. [Full article](focus-modes.md).

### Dim sum surprise

Now and then at startup a desktop app shows one dim sum dish with its English and Cantonese names
and a photo from the public dim sum catalogue. It never takes focus and is not shown during first-run
setup or while a dialog is open. Built in all three desktop apps. It does not check for an error, an
update or a running task before showing. The documentation site has it too: the browser reads the same
public catalogue from GitHub, with loading and unavailable states for the photo.

Status: **In progress**. [Full article](dim-sum-surprise.md).

## Look and feel

### Material 3 design

All apps and the site use Material 3 colour tokens, typography and shapes, with light, dark and
system themes and any seed colour: seven presets (Lagoon is the default), the animated rainbow, or
any colour from the shared picker, with the full light and dark scheme made on the device. A per-screen record of which Material 3 component each control
uses is still to come.

Status: **In progress**.

### Shine on the important button

The one important button of a view, sheet or wizard step glows and carries a slow sheen, so the
next step is easy to find. It is its own kind in the animation editor and stops with reduced
motion, Low stimulation and motion off, keeping a still ring. Built in the three desktop apps.

Status: **In progress**. [Full article](button-shine.md).

### Soft glass look

Glass panels over a drifting colour field in every app, with raised glass behind text, menus and
fields, spring-shaped buttons and flowing progress. The shared layer and the manager's screens are
built; the build and documentation app screens follow. Icons everywhere are bundled Material Symbols
Rounded, the Tools window is a grid of tool tiles, and the command palette and right-click menu have
icon quick actions and live switches. Running operations shows each operation as a card with its
real steps and output tail, and Media is a grid of cards with real statuses. Settings has an icon
section index that follows the scroll position, named 40 px colour swatches and no empty cards;
page search hides from an icon button at the end of its field; the GitHub sign-in chip and the
Receipts toolbar state real facts with icons; wizard steps have icons, checks and a progress bar;
and the first-run welcome shows coloured icon tiles in a card that fits its content. See
[The soft glass look](soft-glass-look.md). Since December 19 the glass is turned up in all three desktop apps: a brighter colour field, clearer panes with a deeper blur, a crisp light edge and deeper shadows; text-dense surfaces keep their opacity, and a "reduce transparency" system setting makes every pane solid.

Status: **In progress**.

### Motion with a full reduced-motion path

Material motion everywhere, with a Reduce motion switch and respect for the system setting. Every app
has an animation editor with per-kind timing, easing and profiles. Full-screen success and failure
animations for installs are built and being wired in.

Status: **In progress**.

### Appearance editor

Theme, seed colour, motion and animation timing are adjustable today. A per-element "Edit
appearance" editor with typography, density, fonts, presets and undo is planned.

Status: **In progress**.

### Full colour picker

One shared continuous colour picker for every colour choice: the seed colour of the whole app (any
colour, with the full Material 3 light and dark scheme generated on the device and text kept at
4.5:1), drawing pens, scheduled seed rules, the accent, element backgrounds and the logo. HEX, RGB,
HSL, OKLCH and every other notation, a translator, contrast checks, paste, the eyedropper where the
system has one, presets, the last 8 colours, named favourites, Surprise me, and the animated rainbow
as one of the choices in every picker (including the seed, where the whole scheme turns). Built in
all three desktop apps and on the documentation site.

Status: **In progress**. [Full article](colour-picker.md).

### Logo choice

Five built-in logos plus your own image, decoded and checked locally, with fit, zoom and focal
point. Built in all three desktop apps. It changes the logo inside the app pages only, not the
window, taskbar or installer icon, and the documentation site has no logo choice.

Status: **In progress**. [Full article](logo-choice.md).

### Panels that fit and can be resized

Menus, popovers and panels stay inside the window, scroll when needed, and can be resized and moved
with mouse or keyboard, remembering their size.

Status: **In progress**.

### Collapsible search, filter and statistics rows

Search, filter and statistics rows fold away, remember their state, and say when a hidden filter is
still active. The search on Receipts, Runners, the documentation reader, the changelog and the
settings history folds into a round Show search button; while it is folded a chip says
`Search on: "..."` if it still narrows the list, and `/` brings it back. The Machines filter chips
stay visible by design.

Status: **Shipped**.

### Accessibility tools menu

A menu in every app and on the site with text size, contrast, reduced motion, visible focus, larger
targets, keyboard help and read-aloud. The site already has text size and motion settings.

Status: **In progress**.

### Phone and tablet layout for the site

The site works from about 320 px wide with no sideways page scroll, touch-sized targets and tab
strips that collapse.

Status: **In progress**.

### Live charts

A shared live line chart with keyboard scrubbing, an arrow-and-words trend and no invented points.
It is used by one tool, **Live activity**, in the manager only (machine counts every 30 seconds and
build run times from receipts). The documentation reader, build companion and site have no live chart.

Status: **In progress**. [Full article](live-charts.md).

## Navigation, search and commands

### The Confusion page

A manager page, labelled Confusion, that shows every running job with its steps and their times, the
queue, the last failed jobs in plain words and quick help. Built in the manager.

Status: **In progress**. [Full article](now-page.md).

### Queue instead of wait

A busy machine's Start, Stop and Reset become Queue buttons that name the job they wait for, are
confirmed when queued and start by themselves; a failed blocker pauses them with Try again, Run now
and Cancel. Built for manager machines.

Status: **In progress**. [Full article](queue-instead-of-wait.md).

### Tabs

The site opens every page as a tab on first visit, keeps closed tabs closed, and has "Open every
tab". The manager has a vertical tab rail with a closable tab per machine. The three desktop apps and
the site's article workspace share one tab strip (design/canvases/10-soft-glass/TabsRedo): a single
row of tabs that hug their label with the destination's icon, an icon-only close button, New tab and
an **Arrange tabs** menu at the end of the strip, sideways scrolling with a fade instead of wrapping,
and a phone layout with 44 px tabs. Checked in headless Chrome with stubbed data; not yet checked in a
packaged Windows build or with a screen reader. Docking to any edge, tab search and bulk close are
still to come. [Full article](docked-workspaces.md).

Status: **In progress**.

### Search with a regex builder

Documentation search and the command palette each have a field-local regex editor. Open the workbench to edit a pattern, inspect its explanation and test it against sample text, then apply it to the originating field. Matching uses JavaScript in a time-limited worker. In Compare, run the original pattern or its converted form on the same sample using bundled PCRE2 10.49 with independent flags. Each engine reports its first match or its rejection. Other engine descriptions are reference notes. PCRE2 uses the locally bundled `pcre2-wasm` 10.49.3 distribution. Its MIT wrapper and BSD upstream notices ship beside the runtime. In Build, choose the explanation detail, select **Edit** beside a node, and apply a replacement to that span. Invalid edits preserve the pattern. In Test, match each line independently or use the hexadecimal editor to inspect and edit UTF-8, UTF-16LE and UTF-16BE bytes. In Code, edit the source template for a language and action. The preview updates as you type. **Save template** keeps it on this device and **Restore default template** restores the generated example.

From a source checkout, run `node scripts/regex-cli.cjs` with one UTF-8 JSON object on standard input. For example, `{"op":"match","pattern":"^[a-z]+","flags":"i","subject":"Hello"}` returns the first match and its original UTF-16 position. The other operations are `replace` (include `replacement`), `split` and `explain` (omit `subject`). Run `node scripts/regex-cli.cjs --help` for all caps. A successful empty result exits 0. Invalid input exits 2, a resource limit exits 3 and an unavailable worker exits 4. Input is capped at 16 KiB, matches at 128, and worker execution at one second.

Status: **In progress**.

### Command palette (Ctrl+Shift+F)

`Ctrl+Shift+F` opens a palette that finds pages, settings and commands and jumps to them. It ships on
the site; the app version is being built.

Status: **In progress**.

### Context menus with shortcuts

Right-click, the Menu key, Shift+F10 or a long press opens a menu for the element under it, and each
item shows its keyboard shortcut. Built in all three desktop apps, with a filter field and the
field-local regex builder at the top of every menu. Standalone shortcuts are not checked on every
surface. The documentation site has the same menu on every page.

Status: **In progress**. [Full article](context-menus.md).

### Live controls in lists and results

Lists, results and detail panels show the real control (a switch, a picker) rather than plain text,
so a value can be changed where it is shown. Machine cards already carry their real actions.

Status: **In progress**.

### Guided forms and info buttons

Forms start from valid defaults, validate as you type, and each control has an info button with a
short explanation and optional guided steps. The create-machine form already has presets, validation
and network help. The shared guided-form and info-button tools (`guidance-registry.js`,
`guidance-forms.js`) load in all three desktop apps: the build app's Start, Cancel, dist folder,
live log and log-editor controls, the documentation reader's search and article actions, and every
control in the build and documentation Settings dialog have info buttons with steps, a worked example
and a practice area. The documentation site does not have them.

Status: **In progress**.

### Explained settings and quick entry

Every setting explains what it does and whether its value came from a file or the built-in default,
and any message that asks you to set something offers the input right there. Built in all three
desktop apps: the manager's Settings page, and the build and documentation apps' Settings dialog,
where each setting says whether it is saved on this device or using its built-in default. A Language
pointer in the build and documentation apps saves through the Settings dialog's own buttons. Pointers
for other settings in those two apps, and the documentation site, are not built.

Status: **In progress**.

## Safety and confirmation

### GitHub Actions disabled reveal

When GitHub answers that Actions is disabled for a user, organization or repository, every desktop
app plays a drumroll into a cymbal crash and reveals the account, scope, GitHub's message and how to
fix it on a card that stays until dismissed. Tokens never reach it; motion off skips the drumroll.

Status: **In progress**. [Full article](actions-disabled-reveal.md).

### Safe confirmation for destructive actions

Every action that loses work asks for two keys. In the apps, destroy, reset, stop, a fresh build
that resets first, changing the guest password (it replaces the baseline) and every delete or clear
in the tools open the two-key confirmation: turn both keys, then slide to the end; Emergency exit,
Escape or a click outside cancels, and it works fully from the keyboard. In the keyboard TUI, reset,
up, stop, fresh build and destroy ask for two keypresses, 1 then 2, then Enter; any other key
cancels. Nothing is typed. On the
command line, `mvl rm` and `mvl reset` need `--yes`.

Status: **Shipped**.

### Long operations with real progress

Long operations stream their real output into an activity card with elapsed time and Cancel, and a
running action cannot be started twice. Recovery help beside a failure and on-the-spot sign-in are
planned.

Status: **In progress**.

### Element locks, unlock ladder and support tickets

Just-for-fun locks on any element with a PIN, password or authenticator code, an unlock ladder graded
in the main process, and a local Support Tickets desk that points at the data folder. Clearly not a
security feature. Built in all three desktop apps and on the documentation site's Tools page, where
the locks live in browser storage, the reset is clearing the site's data and the unlock ladder is
unavailable because there is no main process to grade it.

Status: **In progress**. [Full article](element-locks.md).

### Built-in authenticator

A local TOTP and HOTP authenticator sealed under your passphrase and kept in the operating-system
credential store when it is usable, plus QR pairing with an in-app QR encoder. Built in all three
desktop apps (Tools) and on the documentation site's Tools page, which keeps entries in browser
storage and says so. QR image import needs the platform's barcode detector.

Status: **In progress**. [Full article](authenticator.md).

### No paywalls or nagging

Material VM Labs is free. There are no purchases, donation prompts, review requests or upgrade nags.

Status: **Shipped**. [Full article](no-paywalls.md).

## Records, history and messages

### Private problem log repository

An opt-in, grouped log of the manager's failures, cleaned of paths, addresses, tokens and passwords,
sent at most once an hour to a private GitHub repository you created or checked, after checking the
account, repository identity, private visibility and write access every time. Built in the manager.

Status: **In progress**. [Full article](private-problem-log.md).

### Notifications and notification centre

Messages appear as small toasts that do not block work. A notification centre that keeps dismissed
messages searchable, with errors staying until dismissed, is built and being wired into the apps. The
documentation site has the centre too, with a header bell and Ctrl+Shift+N.

Status: **In progress**.

### Local history with undo

An append-only local history of settings and preferences that can be browsed, filtered, undone,
redone, restored and exported. Built in all three desktop apps (Tools → Settings history). It records
settings only, not machine or receipt changes, keeps the newest 300 revisions in the app's local
storage, and works on the documentation site too, for that browser.

Status: **In progress**. [Full article](settings-history.md).

### Export everything

The CLI prints every listing as JSON with `--json` and receipts are JSON files. In-app export of
every list, log and record in every suitable format, plus ZIP and 7z archives, is planned. The
documentation site exports all of its settings as JSON (Tools → Export site settings), leaving lock
and authenticator secrets and the School mode unlock hash out.

Status: **In progress**.

### Bulk actions

Select many items with click, Shift and keyboard and act on all of them after a preview of exactly
what will happen. Machines and receipts in the manager; notifications and bulk tab closing in all three
desktop apps. Media, runners and the documentation site have no bulk selection yet.

Status: **In progress**. [Full article](bulk-actions.md).

### Changelog viewer

Every version in the bundled `CHANGELOG.md` with its date, changes and commit, searchable by text
and date, in all three desktop apps (Tools → Changelog). The changelog has one unreleased section so
far. The site has the same viewer on its Tools page, linked from the Changelog page.

Status: **In progress**. [Full article](changelog-viewer.md).

### Rendered release notes

Provider text shown as formatted Markdown in a safe, isolated view, with an honest empty state. The
shared renderer is built and loads in all three desktop apps, but only the manager's extension reports
use it. Release notes still open on the release page outside the app.

Status: **In progress**. [Full article](rendered-provider-text.md).

### Open in your editor

Open the state root, the runs folder and receipts in the editor you choose, or in Visual Studio Code
in one click; with no VS Code it offers the download page. In all three desktop apps (Tools →
External editor): the build app opens its saved build logs and the documentation reader opens the
Markdown source of an article. The site does not have it.

Status: **In progress**. [Full article](external-editor.md).

## Built-in tools

Each tool below opens from **Tools** (or the command palette) in all three desktop apps unless the
paragraph says otherwise. Only the file converter and Base64 tools are also on the documentation site.

### Virtual disk manager

Create, attach, resize, compact and convert VHD, VHDX and VHD Set files on Windows, with a quick
pack that turns dropped files into a verified VHDX. Every action shows the route that did the work
(Hyper-V module, VirtDisk API or Storage module) and the equivalent PowerShell or DiskPart script.

Quick pack: drop files or folders on the Quick pack tab, or choose them, name a new `.vhdx` and press
Pack. The disk is sized to fit with some room to spare, formatted NTFS or exFAT, and filled. Every
copied file is hashed again on the disk and compared with its source, and `SHA256SUMS.txt` on the
disk lists every file. A mismatch stops the pack and keeps the disk file for inspection. Windows asks
for administrator rights to format and fill the disk; a cancelled prompt changes nothing.

Not built yet, and listed under More in the tool: merging differencing chains, VHD Set checkpoints,
VHDX metadata and identifiers, mirroring and change tracking, Dev Drive, native boot and reconnecting
a moved parent.

Status: **In progress**. Quick pack is checked by unit tests and a browser test with a mocked bridge;
a full pack on a real disk has not been run yet.

### File converter

A local converter with a searchable catalogue. Images (built-in decoders), text and structured data,
Base64, hex and binary text, ZIP and gzip work. PDF, office documents, audio, video, HEIC, TIFF, RAR, 7z
and the other listed formats show as unavailable with the missing bundled adapter. Also on the
documentation site's Tools page, saving results as downloads.

Status: **In progress**. [Full article](data-tools.md).

### Base64 tools

Encode and decode text, files and `data:` URLs in standard, URL-safe and MIME forms, with a SHA-256
round-trip check, same-folder saving and a local history with undo. Also on the documentation site's
Tools page, where same-folder saving is unavailable because a web page cannot write into folders.

Status: **In progress**. Not checked in a packaged build. [Full article](data-tools.md).

### quicktype studio

A type generator that turns JSON samples, a JSON Schema, TypeScript declarations or a GraphQL schema
into TypeScript, C#, Python, Go, Rust, Java, Kotlin, Swift or JSON Schema (written in this
repository, not the quicktype library), plus a JSON editor with tree, code, split and table views.

Status: **Shipped**. [Full article](type-generator.md).

### API running machine

Postman-compatible collections, environments, every common authorization type, `pm` scripts in a
permission-limited process, a collection runner with data files, `mvl api run` with Newman's options
and reports, imports from Postman, OpenAPI, HAR, Insomnia and cURL, twelve code snippet languages,
the app's own collection as a read-only example, a code snippet generator for whole folders, runs in a disposable container or on an SSH host that
are built and disposed of on demand with a log file, a local mock server, WebSocket and server-sent
events. It is in Tools in all three desktop apps and on the documentation site (with a browser's limits named); HTTP/2, gRPC from .proto files and MQTT 3.1.1 work; gRPC reflection and MQTT QoS 2 are not built yet.

Status: **In progress**. [Full article](api-running-machine.md).

### Action sounds

Eight short synthesized cues for finished, failed, confirmed, refused, copied, saved and undone
actions, through one path that obeys the Action sounds switch, a volume slider and focus mode, in
all three desktop apps. Not yet heard in a packaged build.

Status: **In progress**. [Full article](action-sounds.md).

### Quick pack on a GitHub-hosted runner

Quick pack on a public hosted Windows runner instead of this PC: encrypted both ways, 1.5 GiB parts,
a temporary public repository deleted afterwards, device-flow sign-in, limits checked first, cancel,
retry and clean-up. The engine is Material File Encryptor's, at a pinned commit. Not yet run through
a real runner from here.

Status: **In progress**. [Full article](remote-quick-pack.md).

### Path drop helper

A drop helper beside every folder and file path box: one folder or file of the right kind fills
the box after the main process confirms the path; anything else is refused with the reason and the
box keeps its value. Not yet tried with a real drag from File Explorer on Windows.

Status: **In progress**. [Full article](path-drop-helper.md).

### Web app builder

A drag-and-drop studio with more than 60 elements, a nine-group inspector, breakpoint overrides,
states, pages, theme tokens, data collections, actions, undo and redo, and a generated project with
its own Dockerfile, Compose file and form-storing server. In Tools in all three desktop apps and on
the documentation site. One-click deployment to Docker on this computer with versions, health check
and rollback works in the desktop apps; versions with compare and restore, Git repositories and the project manager work; other targets
and HTML import are not built yet.

Status: **In progress**. [Full article](web-app-builder.md).

### Installer Studio

Build Inno Setup, NSIS, WiX MSI, Squirrel.Windows, self-extractor and zip installers from one
project, convert existing installers, and prove each output with an install test. It is the
reference Installer Studio embedded at a pinned version and opened from Tools in its own sandboxed
window in all three desktop apps. Building needs Windows; it has not been run from inside Material
VM Labs on Windows yet.

Status: **In progress**. [Full article](installer-studio.md).

### Public builder

Build a private repository on a public repository's free GitHub runners from Tools: sign in, pick
the repository, convert its workflows, add the secrets, then build and download the output. Build
steps, logs and output stay private; the output comes back as a hidden draft release. A real build
through a packaged app on Windows has not been run yet.

Status: **In progress**. [Full article](public-builder.md).

### Ollama manager

A local model manager over Ollama's local API: install state, pull with progress, chat, unload and
delete, through a fixed loopback endpoint, and a guided installer on Windows that runs Ollama's
official setup only after its SHA-256 matches GitHub's published digest and its signature is
Ollama's, a Model Store with every official model and tag, exact sizes and an evidence-backed fit
verdict per tag, and graphics memory detection, and local harness profiles (allowlisted programs, preflight, snapshots
and rollback).

Status: **In progress**. [Full article](ollama-models.md).

### Minecraft server manager and world generator

Create and manage Java (Vanilla, Paper) and Bedrock servers locally, in Docker or over SSH, generate
worlds, and export or host a bootable appliance image (Tools → Minecraft servers, in all three desktop
apps). Not verified across every target and edition; the Raspberry Pi image is not a verified bootable
distribution; whitelist self-approval for visitors has its flow, page and tests but cannot show a
code to a visitor until a server plugin exists, so the Players tab marks it unavailable.

Status: **In progress**. [Studio article](minecraft-server-studio.md) · [Appliance article](minecraft-appliance.md) · [Whitelist self-approval](minecraft-whitelist-approval.md).

### Drawing on screenshots

Draw on a blank board or an image you open, with seven pens, an area eraser, undo and redo that
survive a restart, saved versions and SVG or PNG export. There is no built-in screen capture; open a
screenshot you took. No automated test or packaged run yet.

Status: **Shipped**. [Full article](drawing.md).

### Extensions

A versioned extension format (`extension.json`) whose programs run out of process with one JSON line
in and out, declared permissions with consent on new or changed permissions, time and size limits, no
secrets handed over, a searchable manager, two built-in extensions and an author guide with samples.
In all three desktop apps (Tools → Extensions), each with its own folder and consent. Every hook
today reads receipts or machines, so actions run only in the manager; the build and documentation
apps manage extensions but have no hooks of their own yet.

Status: **In progress**. [Author guide](../extensions/README.md).

### Status page

A **Status** tool in all three desktop apps and a Status page on the documentation site show the
public build and release records with their source revisions and observation times. Refresh reloads
the packaged or published snapshot; it never starts a build.

Status: **In progress**. [Full article](public-status.md).

## Documentation site

### Documentation site

The [documentation site](https://ding-ding-projects.github.io/material-vm-labs/) has a home page,
guided tasks with interactive walkthroughs, every article, a Design canvas page, a settings page and
no network assets. It uses the soft glass look from `design/canvases/10-soft-glass`: Lagoon cyan,
glass panels over a drifting colour field, floating hero cards, and a phone layout. The home page
has the download area, eight feature articles and the version line; articles frame their
screenshots and suggest what to read next. The Design canvas page lists every canvas with its pages
and boards, shows a board's picture only where the repository has a checked-in rendering of it,
and links each board to its file on GitHub. All motion stops with the site's Motion setting or the
system's reduced-motion setting. A Tools page brings the shared personal, safety and data tools to the site; the remaining in-app features still need their site equivalent, and the soft
glass site has not yet been checked on real phones.

Status: **In progress**.

### Phone-size PDF edition

A PDF of the whole documentation with phone-size pages and a linked table of contents, built with
the site and attached to releases.

Status: **Shipped**. [Full article](pdf-edition.md).

### One article per feature

Each shipped or in-progress feature has its own article covering behaviour, settings, errors,
security and verification, ending with suggested next articles. They are linked as "Full article"
beside each status on this page. Planned features get an article when they are built.

Status: **In progress**.

### Installer download button

The Home page has a direct **Download <version> for Windows** button only when
`site/release-manifest.json` names a published release whose Windows installer was downloaded and
matched GitHub's own SHA-256 digest (`node scripts/write-release-manifest.mjs <tag>` checks and
writes it). The button uses that asset's own release URL, and the page shows the file name, size,
version, date and SHA-256. Without a verified installer there is no download button: the page says
so and links to the releases page. Not code-signed, and the page says so.

Status: **In progress**.

### Link previews

A large picture of the real app and complete link-preview tags on every site page. Uploading
`social-preview.png` as the repository's own preview is a manual GitHub setting still to do.

Status: **In progress**. [Full article](link-previews.md).

### Bundled fonts

Roboto Flex and Roboto Mono ship with the apps and the site with their licences. A fetch script with
a checksum manifest is planned.

Status: **In progress**.

## Build, install and updates

### Build entry points

`build.bat` and `build-installer.bat` take a Windows checkout to the apps and the installer, run
silently with `/s`, `--silent` or `SILENT=1`, and pass the real exit code through.

Status: **Shipped**. [Full article](build-entry-points.md).

### One-command fresh build and run

`.\build.bat --run` builds and passes control to the launch script after the build succeeds.
The script checks that the output matches the committed source before opening it. Acquiring all
dependencies and launching the resulting manager on a fresh Windows install still need verification.

Status: **In progress**. [Full article](fresh-build-and-run.md).

### Dependency fetcher

`download-dependencies.bat` and `download-dependencies.sh` fetch the pinned dependencies with
checked SHA-256 digests into a per-user folder, and both build scripts call it. Git and the .NET SDK
are detected only until their digests are recorded.

Status: **In progress**. [Full article](dependency-fetcher.md).

### Squirrel installer, unsigned

The apps install with Squirrel.Windows (`Setup.exe`, `RELEASES` and the full package). Nothing is
code-signed, and the release notes say so.

Status: **Shipped**. [Full article](squirrel-installer.md).

### Everything bundled

The apps carry what they need and work offline. The hypervisors are external products and are named
as such.

Status: **In progress**.

### App icons

A real icon for every app and the installer, generated from one source file.

Status: **In progress**.

## Releases

### Release workflow

GitHub Actions builds on every push and publishes tagged releases with the apps, the installer, the
zip, checksums and the PDF documentation.

Status: **In progress**.

### Release timing, line counts and code names

Release notes record exact start, finish and duration, the project's line counts, a labelled
estimate of how long a person would take from the same count, and a dim sum code name beside the
version.

Status: **In progress**. [Full article](human-time-estimate.md).

### Screenshots and a screen recording

The README and site show real screenshots of every screen from a built app at a known commit, and
a short recording of a real end-to-end run.

Status: **In progress**. Three screenshots exist, rendered with sample data. The recording script
(`scripts/record-app.mjs`) is written but has not been run on a Windows desktop, so no recording is
committed. [Recording article](screen-recording.md).

### Layout probe matrix

Every app screen and three site pages, measured at normal and minimum width, four zoom levels, three
languages and two themes, for page overflow, off-screen elements, clipped text and overlapping
targets, with receipts in `verification/layout/`.

Status: **In progress**. Runs in headless Chromium with stand-in bridges; findings remain to fix and
the packaged Windows app is not yet probed. [Full article](layout-probe.md).

## Repository records

### Repository operational skill

`.claude/skills/material-vm-labs-operations/SKILL.md` records the real build, test, release, verify
and recover routes.

Status: **In progress**. [Full article](operational-skill.md).

### Discussions and the linked project board

One rolling progress Discussion per task, one Announcement per release, the newest pinned, and a
GitHub Project linked to the repository, with templates and a read-only check script.

Status: **Waiting on the owner**: nothing is created on GitHub yet. [Full article](github-records.md).

### Roadmap checklist

[ROADMAP.md](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/ROADMAP.md) is a checklist that mirrors the statuses on this page.

Status: **Shipped**. [Full article](repository-records.md).

### Design files in the repository

The Material 3 design canvases live in `design/canvases/`.

Status: **Shipped**. [Full article](repository-records.md).

### No HTTP API

Material VM Labs has no HTTP API, so there is no Postman collection.

Status: **Shipped**. [Full article](repository-records.md).

### README layout and community files

A short README with collapsible reference sections, plus CONTRIBUTING, SECURITY and
CODE_OF_CONDUCT files. A LICENSE file waits for the owner's choice of licence.

Status: **In progress**. [Full article](readme-and-community-files.md).

### Contributor guide and handoff notes

An `AGENTS.md` guide and a factual `HANDOFF.md` with what changed, how it was checked and what is
left, plus `CLOSEOUT_PROMPT.md` for the next person to pick up the open work.

Status: **Shipped**. [Full article](handoff-and-contributor-guide.md).

- [Create an Ubuntu Desktop guest](../getting-started/linux.md#create-an-ubuntu-desktop-guest)
