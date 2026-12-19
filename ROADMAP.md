# Roadmap

This checklist mirrors the statuses in [docs/features/README.md](docs/features/README.md).
`[x]` means Shipped (the code is in the repository and does what it says). `[ ]` means In progress or
Planned, as marked. Anything not yet checked on real hardware is also listed under "Not yet verified".

## December 2 verification

- [x] Build actual Configuration Manager and Exchange base disks and check their integrity and authenticated encryption round trips. The [Configuration Manager run](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883701) verified 20,023,279,616 bytes. The [Exchange run](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883771) verified 33,937,227,776 bytes. Both used verification mode.
- [ ] On a fresh Server 2025 controller, join a Windows 11 member and demonstrate its secure channel, Configuration Manager enrollment and Exchange mail flow in the same domain. The two saved VirtualBox golden-disk trials stopped at the initial guest readiness check. New server registrations now use the Server 2025 guest profile.
- [x] Verify packaged Docs preserves desktop docking groups and an edited tab across compact layout changes. The [build 56 portable](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00056-build.56) passed the 56-step check.
- [x] Verify three native guest Setup language modes and reopening the chosen mode in the compiled WPF window. Measure the built wiki reader in both themes, three language modes and two viewport sizes. The repaired article headings measured 14.35:1 in dark mode and 16.73:1 in light mode.
- [ ] Verify the complete design system against every built surface, including Studio, image export, unavailable and failed states, keyboard focus, reduced motion and supported display scales. The [project design system](design/design-system/README.md) and checked-in boards are the implementation references.
- [x] Preserve the staged December 1 candidate and its later working files as separate commits, verify the backup and retire the seven integrated linked worktrees.
- [ ] Reconcile the two remaining historical references with the active product before their retirement. The December 1 candidate (`797761e`) overlaps in 46 paths and the November 20 work (`f04cd19`) overlaps in 40. The archived versions and the published branch tips are recoverable.

### Minecraft studio and appliance delivery

- [x] Exercise the Studio controls for Java/Paper and Bedrock catalogue discovery, managed player records and plugin validation. Verify version-derived world settings against the official 1.21.1 server JAR and round-trip the staged world through folder and ZIP exports in focused tests.
- [ ] Verify first-party and supported third-party editions and versions across local process, container, SSH process and SSH container targets. Exercise backup, restore, cancellation and the original world's reload in the normal Studio.
- [x] Build and boot the amd64 appliance on the hosted workflow, download the image, import it into the Studio catalogue and export it through the production service. The 6,979,321,856-byte raw disk read back as SHA-256 `8d23f62b3727f86cf2ed508bd632e74eee161d908be8c6816d0b00c6c087fe54`. [Appliance build](https://github.com/Ding-Ding-Projects/material-vm-labs/actions/runs/46900398264)
- [ ] Verify the Raspberry Pi arm64 image after download, emulated board boot and physical Raspberry Pi boot. The [arm64 job](https://github.com/Ding-Ding-Projects/material-vm-labs/actions/runs/46900398264/job/143528092359) uploaded a diagnostic candidate, then failed because the emulated board never reached the guest runtime marker. It is not a verified bootable distribution.
- [ ] Verify the Minecraft protocol version and independently verify the intended LAN connection. Studio started the single authorized VirtualBox appliance and attached both disks. A final local protocol check timed out at 15:07 UTC on December 2. The trial guest was saved for resumption with its existing identity and consent.

## Now: 0.1.0

### Lab machines
- [x] Command line, TUI, PowerShell module and guest scripts
- [ ] Setup and uninstall never touch lab machine data (written and tested; built Setup not yet run)
- [ ] Verify `mvl` from new terminals after installing and updating with built Setup, then verify removal on uninstall. Isolated checks cover PATH ownership, competing commands, exact restoration, and retry.
- [x] One-command lab machine creation (`mvl up`) with unattended install and a clean baseline
- [x] VMware Workstation first, VirtualBox fallback, reported every run
- [x] Official media download and hash verification
- [x] Fresh-host build receipts and installer tests
- [x] Self-hosted runners for private repositories
- [ ] Convert workflows to a lab machine runner (`mvl runner convert`: copies, Windows matrix entries and `--install-deps` guest tool installs built and tested on fixtures, and a manager screen on the Runners page with preview, two-key push and streamed output; a real run on a Windows host remains)
- [x] Creating a lab machine installs the .NET SDK dependency itself (per user, signed official installer, winget and Chocolatey fallbacks)
- [ ] Read back the public build, release and documentation runner choices in new hosted runs. The protected, dedicated runner selection and fallback rules have fixture coverage. Organization runner-group access was unavailable during the local inventory check.
- [x] Remote Desktop, SSH, shared folders and NAT, bridged or host-only networking
- [x] Guest Setup app: six steps with Back, Skip and resume
- [ ] Guest Setup app restyled in soft glass, Lagoon cyan, with the Windows 11 acrylic backdrop where available (built; not yet checked on a real Windows guest)
- [ ] Guest tools that wait for the network, fall back from Chocolatey to winget to the makers' signed installers, record each tool's real reason and blocked prerequisites, and retry only what did not install (built with text checks; not yet run on a real Windows guest)

### Windows domain lab
- [x] Windows Server 2025 domain controller from a domain name, with a guided wizard (proven on VMware Workstation 26)
- [x] Domain controller tree on the Machines page, with disabled actions until the controller is ready
- [ ] Verify a freshly joined Windows 11 member with Configuration Manager and Exchange in the same lab. The December 1 VMware run joined a new member and installed its Configuration Manager client. Current VirtualBox client enrollment and combined mail delivery need a fresh run.
- [x] Domain users and passwords in the app (proven against a real domain controller)
- [ ] One-click Exchange Server SE (installed and delivering mail on 2026-12-01 after several tries; one clean run from start to finish is still to do)
- [ ] One-click Configuration Manager primary site (finished through the app on 2026-12-01 after repeated retries and fixes; a clean first run with every fix in place is not yet proven)
- [ ] Encrypted golden images built on GitHub's public runners (proven end to end with a test image from the app on 2026-12-01; the Configuration Manager image was built, downloaded and used for a domain controller the same day; the Configuration Manager role on it installed in 32.5 minutes; an Exchange image, a public download page, releases and an encrypted report that the app hosts in a container or opens as a desktop app were added, the latter proven with the test image)
  - [ ] Verify a normal build with its per-run setup credential and neutral encrypted report, then exercise current-user wording and loopback hosting from an installed release with synthetic report data.
  - [ ] Boot and provision a VirtualBox domain controller from a verified golden VMDK. Native conversion into an owned VDI has been exercised with a synthetic disk.
  - [ ] Verify in a live Windows Server build that the public workflow log and metadata contain only fixed status text and build metrics, and that the encrypted report retains guest diagnostics from a successful and a failed run.
  - [x] Check the 300 MiB deterministic sample byte for byte on the hosted verification workflow. The [December 2 run](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46841559212) passed the disk check and skipped publication.
  - [x] Verify both Windows Server image kinds on the hosted workflow, including the VMDK integrity check and authenticated round trip. [Configuration Manager](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883701) · [Exchange](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883771)
  - [ ] Verify a newly promoted controller, a joined member, Configuration Manager enrollment and Exchange mail flow together on the current local provisioning path.
- [ ] Downloads that wait out dropped Wi-Fi with no time limit (built and tested locally; not yet tested by pulling the Wi-Fi during a real install)
- [ ] Software Center catalog of every installable public Ding Ding Projects app, from the App Store's published install rules (39 apps offered on 2026-12-01; a domain user sees all 39 and one was installed by the site)
- [x] Personal wording keeps host names, paths and identifiers literal

### Apps and windows
- [ ] Verify every redesigned screen in the packaged manager, documentation reader and build companion against its design reference.
- [ ] Verify first-run setup, save and resume in each packaged companion. The manager, documentation reader and build companion all invoke their onboarding entrypoint. Guest Setup has a separate in-guest wizard.
- [ ] Take a tour in the manager (workspace and every page), the build app and the documentation app, plus the soft glass first-run setup (built and checked in headless Chromium with stubbed data; not yet checked in a packaged Windows build)
- [ ] Custom Material 3 title bar and window controls in the Electron apps (in progress)
- [ ] Separate destinations with working navigation everywhere (in progress)
- [ ] Truthful empty states and real actions checked on every screen (in progress)
- [ ] Offline documentation inside the apps (in progress: English articles are bundled and searchable offline; no check fails the build when an article or link target is missing from the bundle, and Cantonese articles are on the site only)
- [ ] Watch "Update coming soon" build detail (jobs, steps, problems, console) in the installed app against a real in-flight release from waiting to published, and follow a real failed run to its failing line (in progress: built in the Updates tool with tests on recorded responses and renderer screenshots; GitHub publishes a running job's log only when the job finishes, so the console shows finished logs and says so)
- [ ] Verify update discovery, staging and application across consecutive installed releases. The manager, build and documentation apps register the update handler at startup (only the installed manager can apply an update) and the publisher gives each release a distinct package version.
- [x] Version and build time on the first screen (site and all three desktop apps; the app line loads through the shared tools host and shows the commit time when recorded; not yet checked in a packaged build)
- [ ] Rename the app (in progress: built in the three desktop apps; not checked in a packaged build)

### Language and wording
- [ ] Personal-vocabulary JSON upload and drop in every app and on the site (in progress: size limits and the TUI remain; the Guest Setup app now uses the wording the manager applied, carried in the seed of a Windows machine created for you; a phrase written in several cases no longer capitalises a lowercase word)
- [x] English, Cantonese and bilingual modes (three desktop apps and the site; only text in the phrase tables is translated; a 2026-12-03 source scan found 2,415 visible strings without Cantonese and added 2,257 phrases and 41 rules, leaving 176 names, keys and run-time fragments; no test yet checks app string coverage)
- [ ] Playfulness level and dialog emoji (in progress: built in the three desktop apps and on the site's Tools page; not checked in a packaged build)
- [ ] School mode (in progress: PIN or password unlock in the three desktop apps, and on the site for this browser only; passkey unlock unavailable)
- [ ] Spoken narration (in progress: built in the three desktop apps and on the site with Web Speech voices; no screen-reader detection)
- [ ] Action sounds with a Settings switch (in progress: one shared cue path with eight synthesized cues, the switch, a volume slider and Try the sounds in all three desktop apps; confirm, copy, refused drops, save, undo and deploy results wired; not heard in a packaged build)
- [x] Scheduled settings (local rules, HTTPS API and Home Assistant sources in the three desktop apps; local rules on the site, where the HTTPS and Home Assistant sources say they need the desktop app)
- [ ] The Confusion page: what the app is doing right now (in progress: running jobs with step times, the queue, recent failures and quick help in the manager; build and documentation apps and a packaged-build check remain)
- [ ] Queue instead of wait (in progress: Start, Stop and Reset of a busy manager machine queue with confirmation at queue time, Runs after, Try again, Run now and Cancel, kept across a reload; other waits not swept yet)
- [ ] GitHub Actions disabled reveal (in progress: drumroll, cymbal crash and a glass account card in the three desktop apps from error notifications, failed-job takeovers and error toasts, with token redaction and a still path; not on the site, not seen against a real disabled account)
- [ ] Private problem log repository (in progress: opt-in grouped and cleaned log in the manager, GitHub CLI device sign-in, create or check a private repository, checks before every send, one send an hour with read-back and the same batch id on retry, kept across restarts; build and documentation apps do not record yet; not run against a real repository in a packaged build)
- [ ] Shine on the important button (in progress: Create machine, the Create sheet and the build Start buttons in the three desktop apps, its own Button shine kind in the animation editor, stopped by reduced motion, Low stimulation and motion off; not on the site, not checked in a packaged build)
- [ ] Focus and low-stimulation modes (in progress: all five switches built in the three desktop apps and on the site; not checked in a packaged build)
- [ ] Dim sum surprise (in progress: built in the three desktop apps and on the site from the public catalogue; stays away during problems, tasks and updates; not checked in a packaged build)

### Look and feel
- [ ] Material 3 design with a per-screen component record (in progress)
- [ ] Motion with a full reduced-motion path and install animations (in progress)
- [ ] Appearance editor (in progress: theme, seed colour, motion and animation timing)
- [ ] Full colour picker (in progress: one shared picker for every colour choice in the three apps and the site, any seed colour with the full scheme generated on the device, the animated rainbow in every picker including the seed; not checked in a packaged build)
- [ ] Logo choice (in progress: presets and custom image in the three desktop apps; in-page logo only, not the window or installer icon; on the site too)
- [ ] Panels that fit, resize and move (in progress)
- [ ] Soft glass redesign of every app screen and the site: design boards done (design/canvases/10-soft-glass, 42 boards, new default colour Lagoon cyan); documentation site rebuilt to it; the apps' shared layer (colour field, glass surfaces, shell, palette, menus, notifications, common components and the Lagoon default) is built in the source in `companion/renderer/shared/glass.css`; the manager's screens (machine cards in every state, machine page, create sheet, domain controller wizard, runners, receipts, media, settings and phone layouts) are built in the source in `companion/renderer/shared/glass-screens.css` and checked in headless Chrome with stubbed data; the Running operations panel (icon header, per-operation cards with segmented step bars from real step lines and the output tail) and the Media card grid follow the OperationsMedia board, in `companion/renderer/manager/operations.js`, `media-view.js` and `ops-media.css`, checked in headless Chrome with stubbed data; the UglyFixes board's six spots (Settings icon section index with scroll-spy, named colour swatches, the credential disclosure as a tonal button and no empty cards; the page search hidden from an icon button in its field; the GitHub sign-in chip and Receipts toolbar with icons and real counts; wizard steps with icons, checks and a progress bar; coloured first-run welcome tiles in a card that fits its content in all three apps) are built and checked in headless Chrome with stubbed data; the build and documentation app screens are not yet rebuilt to it
- [ ] Material Symbols icons everywhere: a bundled, pinned 186-icon subset of Material Symbols Rounded in the three apps and the documentation site, shape badges for each system (no vendor logos), the Tools window rebuilt as a grid of tool tiles with group rail and search, quick actions and live quick toggles in the command palette with each page listed once, and icon quick buttons and pin and lock switch rows in the right-click menu (built in the source and checked in headless Chrome with stubbed data at 1440 and 390 px, light and dark; not yet checked in a packaged Windows build or with a screen reader)
- [x] Calm Machines page: compact top bar, always-visible filter chips, cards with one action row and one filled action (design/canvases/04-manager-calm)
- [ ] Workspace tab strip redone (design/canvases/10-soft-glass/TabsRedo): one row with New tab and an Arrange tabs Material 3 menu at its end, tabs that hug their label with icons, icon-only close, sideways scroll with a fade, 44 px phone tabs, one label per tab in bilingual mode (built in the source and checked in headless Chrome with stubbed data in the three apps; not yet checked in a packaged Windows build or with a screen reader)
- [ ] Polish pass on generic-looking elements: workspace menu buttons, tab pill with quiet Close, one badge per system with a live power dot, filter chip check, segmented summary meter, version notice chip (design/canvases/09-polish; built in the source, not yet checked in a packaged Windows build)
- [ ] Material 3 Expressive pass on every shared element: inline info buttons, outlined fields, connected button groups, wrapping pickers, switch checks, icon empty states, fitted first-run setup, colourful drifting heading shapes, sheet arrival, live address sweep (design/canvases/09-polish; built in the source, not yet checked in a packaged Windows build)
- [x] Collapsible search rows on the other pages (Receipts, Runners, the documentation reader, the changelog and the settings history; the Machines filter chips stay visible by design)
- [ ] Accessibility tools menu (in progress: the ♿ entry on every screen, inside dialogs and on every site page with text size, contrast, motion, stronger focus, larger targets, read-aloud that skips secrets, keyboard help, reset, a confirmed hide and the Settings restore; not checked in a packaged build, at every display scale or with a real screen reader)
- [ ] Phone and tablet layout for the site, checked on real devices (in progress)
- [ ] Live charts (in progress: shared chart built; one Live activity tool in the manager only)

### Navigation, search and commands
- [ ] Tabs: every-tab-open, docking, New tab catalog, search and bulk close (in progress)
- [ ] Search with a regex builder, then a complete regex workbench (in progress)
- [ ] Command palette on `Ctrl+Shift+F` in every app (in progress: shipped on the site)
- [ ] Context menus with shortcuts (in progress: built in the three desktop apps with a filter field and regex builder; on every site page too; standalone shortcuts not checked everywhere)
- [ ] Live controls in lists and results (in progress)
- [ ] Guided forms and info buttons (in progress: in all three desktop apps, including the build controls, docs search and article actions, and the build and docs Settings dialog; not on the site)
- [ ] Explained settings and quick entry (in progress: provenance in all three desktop apps; one Language pointer in the build and docs apps; more pointers and the site unbuilt)

### Safety and confirmation
- [x] Two-key confirmation for every destructive action (apps: both keys and the slide; TUI: press 1, 2, then Enter; command line: `--yes` on rm and reset; nothing is typed)
- [ ] Long operations with real progress, recovery help and re-sign-in (in progress)
- [ ] Element locks, unlock ladder and support tickets (in progress: built in the three desktop apps with the ladder graded in the main process; toy locks on the site use browser storage and have no unlock ladder, which needs a main process)
- [ ] Built-in authenticator and QR pairing (in progress: built in the three desktop apps; on the site in browser storage; QR image import depends on the platform barcode detector)
- [x] No paywalls or nagging

### Records, history and messages
- [ ] Notifications and notification centre (in progress)
- [ ] Local history with undo (in progress: settings history in the three desktop apps and on the site; machine and receipt changes are not recorded)
- [ ] Export everything (in progress: CLI `--json` and JSON receipts)
- [ ] Bulk actions (in progress: manager machines and receipts, notifications and tab closing in all three apps; media, runners and the site remain)
- [ ] Changelog viewer (in progress: built in the three desktop apps; the changelog has one unreleased section)
- [ ] Rendered release notes (in progress: safe renderer built, used only for manager extension reports; release notes still open outside the app)
- [ ] Open in your editor (in progress: all three desktop apps; state root, runs and receipts in the manager, build logs in the build app, article sources in the docs app)

### Built-in tools
- [ ] Virtual disk manager (in progress: create, attach, resize, compact, convert and quick pack built; a real quick pack run, merge, checkpoints, metadata, mirror, Dev Drive, native boot and reparent remain)
- [ ] File converter (in progress: images, text, data, Base64, ZIP and gzip work; PDF, office, audio, video and other formats need adapters that are not bundled)
- [ ] Base64 tools (in progress: built in the three desktop apps; not checked in a packaged build)
- [x] Type generator and JSON editor (JSON samples, JSON Schema, TypeScript and GraphQL to nine targets)
- [ ] API running machine (in progress: engine, runner, `mvl api run`, imports, snippets, mock server and main-process side built and tested; disposable container and SSH host runs with a log file built and tested with a stand-in; the screen in all three desktop apps and the app's own collection as the example are built; on the documentation site too, with the browser's limits named; HTTP/2, gRPC from .proto files and MQTT 3.1.1 built and tested against local servers; gRPC reflection, MQTT QoS 2, a packaged-build check and a real Docker or SSH run remain)
- [ ] Quick pack on a GitHub-hosted runner (in progress: Material File Encryptor's engine vendored at a pinned commit and wired into the Quick pack panel of all three desktop apps, with its tests; a real round trip through a public runner remains)
- [ ] Path drop helper beside every folder and file path box (in progress: built in all three desktop apps with a guard test and a browser test; a real drag from File Explorer on Windows remains)
- [ ] Installer Studio (in progress: the reference Installer Studio embedded at a pinned version in all three desktop apps, opened from Tools in its own sandboxed window, with a toolchain list and a pin check; a build, conversion and install test from inside a packaged app on Windows, MSIX and the virtual disk round trip remain)
- [ ] Public builder (in progress: Tools converts a private repository's workflows into a neutral public builder, adds the secrets through gh's standard input, starts builds and downloads the output from a hidden draft release; a real build through a packaged app on Windows remains)
- [ ] Web app builder studio (in progress: the studio with 60+ elements, inspector, breakpoints, states, pages, theme, collections, actions, undo, right-click menu, preview and the generated project with Dockerfile and Compose in all three desktop apps and on the site; one-click deployment to Docker on this computer with versions, health check and rollback (tested with a Docker stand-in); versions with compare and restore, a Git repository per project and the project manager with live previews; hosting machine, appliance and Amazon targets, HTML import, reusable blocks and find and replace remain)
- [ ] Ollama manager (in progress: status, pull, chat, unload, delete, the guided Windows installer, the Model Store with every model and tag and per-tag fit, GPU detection and harness profiles with preflight, snapshots and rollback; not run against a real Ollama or real harness programs in a packaged build)
- [ ] Minecraft server manager and world generator (in progress: see the Minecraft studio items above)
- [ ] Whitelist self-approval for visitors (in progress: approval module, loopback page and tests built; showing the code in the disconnect message needs a server plugin that is not built, so the apps mark it unavailable; operator controls, log wiring and a real server, reconnect and restart check remain)
- [x] Drawing on screenshots (blank board or an opened image in the three desktop apps; no screen capture; no automated test yet)
- [ ] Extensions (in progress: manager in all three desktop apps with two built-in extensions and an author guide; hooks for the build and docs apps unbuilt)
- [ ] Status page (in progress: a Status tool in the three desktop apps and a Status page on the site)

### Documentation site
- [ ] GitHub Pages documentation site with interactive walkthroughs and a site equivalent for every feature (in progress)
- [ ] Soft glass documentation site: Lagoon cyan, glass panels over a drifting colour field, home with download area, feature articles and version line, framed screenshots and Read next in articles, phone layout, motion that stops with the Motion setting (in progress: built and checked in headless Chrome at 1440 and 390 px, light and dark; not yet checked on real phones or with a screen reader)
- [ ] Site Tools page with the desktop apps' shared tools in the browser: playfulness and emoji, School mode (this browser only), ADHD modes, narrator with Web Speech voices, dim sum surprise from the public catalogue, colour picker and appearance editor, toy locks and authenticator (browser storage; no unlock ladder), notification centre, changelog viewer, settings export, Base64 toolkit and file converter; context menus on every page (in progress: built and checked in headless Chrome at 1440 and 390 px, light and dark; scheduled settings, settings history, app name and logo, and the API running machine are on it too; guided forms and the external editor are not on the site yet)
- [ ] Site layout from 160 CSS px (a 320 px phone at 200% zoom): no element off-screen on the probed pages (done); remaining probe rows are tabs and articles scrolled inside their own scroll areas
- [x] Design canvas page listing every canvas, page and board from its canvas file, with checked-in renderings only and links to the board files
- [x] Phone-size PDF edition of the documentation
- [x] One article per feature (every shipped and in-progress feature has one, and every documentation article has a Cantonese `.yue.md` twin, enforced by `tests/docs-cantonese-twins.test.mjs`)
- [ ] Installer download button once a release is verified (in progress: the button appears only from a verified release manifest with the exact asset URL and GitHub's digest, and is absent otherwise; no release has been verified and written yet)
- [ ] Link previews (in progress: site tags and picture built; repository preview upload remains)
- [ ] Bundled fonts with a checksum manifest (in progress)

### Build, install and updates
- [x] `build.bat` and `build-installer.bat` with silent modes
- [ ] A local `build-installer.bat` run publishes a normal GitHub release (in progress: the gate, read-back and batch wiring are built and tested with stand-ins for gh and git; a real local release run on Windows remains)
- [ ] Exercise `.\build.bat --run` on a fresh Windows install. The batch entrypoint accepts the flag and calls the verified-launch script after a successful build.
- [ ] `download-dependencies.bat` and `.sh` (in progress: Node.js pinned and verified; Git and .NET detected only)
- [x] Unsigned Squirrel.Windows installer
- [ ] Everything bundled and proven offline (in progress)
- [ ] App icons from one source file (in progress)

### Releases
- [ ] GitHub Actions: build, installer, Pages and tagged releases (in progress)
- [ ] Release timing, line counts, time estimate and code names in the notes (in progress: estimate added to the workflow, not yet in a published release)
- [ ] Screenshots of every screen and a screen recording (in progress: three sample screenshots; `scripts/record-app.mjs` written but not yet run on a Windows desktop, no recording committed)
- [ ] Layout probe matrix for every built surface (in progress: `scripts/layout-probe.mjs` runs the three app renderers and three site pages at 288 width, zoom, language and theme combinations in headless Chromium, receipts in `verification/layout/`; all 144 app combinations pass and 237 of 288 pass overall; 51 site combinations remain to fix and the packaged Windows app is not yet probed)

### Repository records
- [x] Roadmap checklist
- [x] Design canvases in `design/canvases/`
- [x] Postman collection for every HTTP API the apps serve or call (`collections/material-vm-labs.postman_collection.json`, written by `scripts/build-postman-collection.mjs`)
- [ ] README layout and LICENSE, CONTRIBUTING, SECURITY and CODE_OF_CONDUCT (in progress: LICENSE waits for the owner's choice)
- [x] `AGENTS.md`, `HANDOFF.md` and `CLOSEOUT_PROMPT.md`
- [ ] Repository operational skill (in progress: `.claude/skills/material-vm-labs-operations/SKILL.md` written and checked by a test; not yet evaluated or held in the private skill catalogue)
- [ ] Discussions: one rolling progress thread per task and one pinned Announcement per release (waiting on the owner: templates, procedure and `scripts/check-github-records.mjs` are in the repository; Discussions are switched on, confirmed through the REST API; the categories, the pinned Announcement and the Project link need the GraphQL check, which has not run)
- [ ] GitHub Project linked to the repository (waiting on the owner: no Project is created or linked; the same check script reports it)

### Shared product rules
- [ ] Dim sum photos come only from the public dim-sum catalogue (in progress: the apps read the public catalogue index and releases; not yet seen in a packaged build)
- [ ] Housekeeping reminder "Did you clean the mess yet?" every three hours by default (in progress: built in the three apps with intervals, quiet hours and do-not-disturb, covered by `tests/housekeeping.test.mjs`; not yet seen in a packaged build)
- [ ] Choose the profile folder and save folder (in progress: Settings shows and changes data locations, covered by `tests/data-locations.test.mjs`; the profile folder is not yet kept as a Git repository)
- [x] Free by default, honest when paid, never nagging (nothing is paid; see `docs/features/no-paywalls.md`)
- [ ] Every rich text box uses TinyMCE (planned: no rich text box uses TinyMCE yet)
- [ ] Publishing a build to a forge from the app (planned: releases publish to GitHub from the build scripts only)
- [ ] Per-surface completeness inventory and parity (in progress: `verification/feature-contract.json` and `verification/feature-evidence.json` list every surface and its proofs, checked by `scripts/check-feature-evidence.mjs`; most proofs are still pending)
- [x] Design surfaces kept in the repository under `design/`
- [ ] One detailed article per feature on the documentation site (in progress: `docs/features/` holds an article per shipped feature in English and Cantonese; some atlas features have no article yet)
- [x] Documentation site linked from the repository's homepage field
- [ ] Personal wording shown only after sign-in (in progress: the public site and repository use plain wording only, checked by a leak scan before every push; there is no signed-in area on this public site)
- [x] Phone-size PDF edition of the documentation site (`scripts/build-docs-pdf.mjs`, run by the Pages and release workflows)
- [x] Root `build.bat` and `build-installer.bat` (see `docs/features/build-entry-points.md`)
- [x] No code signing anywhere; no format this project ships requires a signature, and none is claimed
- [x] Release notes name a dish from the public dim-sum catalogue with its photo link (`scripts/dim-sum-code-name.mjs` in `release.yml`)
- [ ] Workflows fetch their dependencies and write only safe outputs (in progress: `scripts/download-dependencies.ps1` and the dependency manifest are used by the build; a run on a Windows runner has not been seen this round)
- [x] Plain-language instruction copy in `AGENTS.md`, with the private vocabulary left out
- [x] `AGENTS.md` block on keeping the private vocabulary out of the repository
- [x] Vocabulary hash lock (`scripts/check-vocabulary.mjs` hashes the private dictionary outside the repository)
- [ ] Wiki and documentation source kept current (in progress: `scripts/build-wiki-bundle.mjs` builds the wiki from `docs/`, covered by `tests/wiki-bundle.test.mjs`; no workflow publishes the wiki yet)

## Not yet verified
- A complete release-level run covering every applicable feature on each surface. The feature articles and handoff identify individual source checks, packaged runs and lab-machine results with their actual scope.

- [ ] Verify Ubuntu Desktop 24.04 graphical sign-in after provisioning and baseline restore on VMware and VirtualBox.
