# Roadmap

- `[x]` records a completed, verified item within the scope stated on its line. Historical evidence applies only to the cited build, host and scenario.
- `[ ]` records unfinished work or missing proof. Source wiring, an isolated test and a verified release each establish different facts.
- The [feature inventory](docs/features/README.md) describes the product. [Handoff evidence](HANDOFF.md) and the linked feature articles identify the observed behavior and its limits.

## Now: 0.1.0

### Lab machines
- [ ] Command line, TUI, PowerShell module and guest scripts (source present; end-to-end TUI coverage pending)
- [x] Create an unattended Windows 11 lab machine with a clean baseline from the manager (historical VMware and VirtualBox runs)
- [ ] Verify the same clean-baseline outcome through the independent `mvl up` entry point.
- [ ] VMware Workstation selection and VirtualBox alternative (both exercised historically; verify automatic fallback and reporting separately)
- [x] Official media verification for the Windows 11 VMware run (Microsoft signatures and SHA-256 recorded in the handoff)
- [ ] Fresh-host build receipts and installer tests (CLI paths documented; recorded fresh-host receipts and coverage are still needed)
- [ ] Self-hosted runners for private repositories (source and documentation present; authenticated runner registration and teardown evidence pending)
- [ ] Remote Desktop, SSH, shared folders and NAT, bridged or host-only networking (historical NAT proof is recorded; verify the other paths)
- [ ] Guest Setup app: six steps with Back, Skip and resume (source present; full packaged flow evidence pending)
- [ ] Guest Setup app restyled in Material 3 (in progress)

### Windows domain lab
- [x] Windows Server 2025 domain controller from a domain name, with a guided wizard (proven on VMware Workstation 26)
- [x] Domain controller tree and disabled actions until readiness in the historical manager run
- [ ] Windows 11 sub machines joined to the domain (proven), with the Configuration Manager client when a site exists (not yet proven)
- [x] List domain users in the manager and manage user passwords from the command line (historical real domain controller run)
- [ ] One-click Exchange Server SE (built, not yet run)
- [ ] One-click Configuration Manager primary site (blocked: the SQL Server 2022 download bootstrapper does not run unattended in the guest; the step now fails fast and accepts a placed ISO)
- [ ] Personal wording keeps host names, paths and identifiers literal (focused source tests exist; verify displayed wording across the built surfaces)

### Apps and windows
- [ ] Material 3 companions redesigned from checked-in canvases (the manager entry point parses; packaged design parity remains open)
- [ ] First-run setup wizard in every app (manager, reader and build GUI wire the shared wizard; complete packaged-flow evidence is pending)
- [ ] Custom Material 3 title bar and window controls in the Electron apps (in progress)
- [ ] Separate destinations with working navigation everywhere (in progress)
- [ ] Truthful empty states and real actions checked on every screen (in progress)
- [ ] Offline documentation inside the apps (bundled source present; verify complete article and wiki navigation offline)
- [ ] Update checks, update banner and "Update coming soon" (manager IPC registration and per-release versions exist; build 24 reached Update ready; restart application and live build-stage verification remain open)
- [ ] Version and build time on first screens (source stamps are generated; verify each built first screen and distinguish source update time from build time)
- [ ] Rename the displayed app (personal name tool exists; verify persistence, restoration and unchanged installed identity)

### Language and wording
- [ ] Personal-vocabulary JSON upload and drop in every app and on the site (in progress: limits, Guest Setup and TUI remain)
- [ ] English, Cantonese and bilingual modes (shared companion localization and historical 390 px documentation checks exist; verify complete surface coverage)
- [ ] Playfulness level and dialog emoji (planned)
- [ ] School mode (planned)
- [ ] Spoken narration (planned)
- [ ] Action sounds with a Settings switch (in progress)
- [ ] Scheduled settings (planned)
- [ ] Focus and low-stimulation modes (planned)
- [ ] Dim sum surprise (planned)

### Look and feel
- [ ] Material 3 design with a per-screen component record (in progress)
- [ ] Motion with a full reduced-motion path and install animations (in progress)
- [ ] Appearance editor (in progress: theme, seed colour, motion and animation timing)
- [ ] Full colour picker (planned)
- [ ] Logo choice (planned)
- [ ] Panels that fit, resize and move (in progress)
- [ ] Calm Machines page layout (design reference exists; verify the built layout against it)
- [ ] Collapsible search rows on the other pages (planned; the Machines filter chips stay visible by design)
- [ ] Accessibility tools menu (in progress: site text size and motion)
- [ ] Phone and tablet layout for the site, checked on real devices (in progress)
- [ ] Live charts (planned)

### Navigation, search and commands
- [ ] Tabs: every-tab-open, docking, New tab catalog, search and bulk close (in progress)
- [ ] Search with a regex builder, then a complete regex workbench (in progress)
- [ ] Command palette on `Ctrl+Shift+F` in every app (scripts wired in all three companions; verify every destination and shortcut in built surfaces)
- [ ] Context menus with shortcuts (shared script wired in the manager; verify keyboard coverage)
- [ ] Live controls in lists and results (in progress)
- [ ] Guided forms and info buttons (in progress)
- [ ] Explained settings and quick entry (planned)

### Safety and confirmation
- [ ] Two-key confirmation for every destructive action (in progress: type-the-name today)
- [ ] Long operations with real progress, recovery help and re-sign-in (in progress)
- [ ] Element locks, unlock ladder and support tickets (planned)
- [ ] Built-in authenticator (planned)
- [ ] No paywalls or nagging (documented product policy; verify the full current interaction surface)

### Records, history and messages
- [ ] Notifications and notification centre (in progress)
- [ ] Local history with undo (planned)
- [ ] Export everything (in progress: CLI `--json` and JSON receipts)
- [ ] Bulk actions (planned)
- [ ] Changelog viewer (planned)
- [ ] Rendered release notes (planned)
- [ ] Open in your editor (planned)

### Built-in tools
- [ ] Virtual disk manager (in progress: create, attach, resize, compact, convert and quick pack built; a real quick pack run, merge, checkpoints, metadata, mirror, Dev Drive, native boot and reparent remain)
- [ ] File converter
- [ ] Base64 tools
- [ ] quicktype studio
- [ ] Ollama manager
- [ ] Minecraft server manager and world generator
- [ ] Drawing on screenshots
- [ ] Extensions
- [ ] Status page

### Documentation site
- [ ] GitHub Pages documentation site with interactive walkthroughs and a site equivalent for every feature (in progress)
- [ ] Phone-size PDF edition (historical release attachment recorded; verify page geometry, complete article and wiki coverage, and internal links)
- [ ] One article per feature (in progress: every shipped and in-progress feature has one; Cantonese versions remain)
- [ ] Installer download button once a release is verified (planned)
- [ ] Link previews (in progress: site tags and picture built; repository preview upload remains)
- [ ] Bundled fonts with a checksum manifest (in progress)

### Build, install and updates
- [ ] `build.bat` and `build-installer.bat` silent modes (entry points are present; verify a current run)
- [ ] `.\build.bat --run` on a fresh Windows install (flag implemented; fresh-host run remains unverified)
- [ ] `download-dependencies.bat` and `.sh` (in progress: Node.js pinned and verified; Git and .NET detected only)
- [x] Install and launch the unsigned Squirrel.Windows installer from build 24 in a Windows guest (historical scope)
- [ ] Everything bundled and proven offline (in progress)
- [ ] App icons from one source file (in progress)

### Releases
- [ ] GitHub Actions: build, installer, Pages and tagged releases (in progress)
- [ ] Release timing, line counts, labelled time estimate and code names (workflow source present; verify each field in the published candidate notes)
- [ ] Screenshots of every screen and a screen recording (in progress: three sample screenshots)

### Repository records
- [x] Roadmap checklist
- [x] Design canvases in `design/canvases/`
- [x] No HTTP API recorded (no Postman collection)
- [ ] README layout and community files (CONTRIBUTING, SECURITY and CODE_OF_CONDUCT exist; LICENSE awaits the owner's decision)
- [x] `AGENTS.md`, `HANDOFF.md` and `CLOSEOUT_PROMPT.md`

## Current candidate acceptance

- [ ] Confirm the exact source revision and release tag for the current candidate. Historical builds 18 and 24 are recorded in the [handoff](HANDOFF.md).
- [ ] Exercise packaged install, restart-to-apply update, installed-version readback and PATH behavior on the supported host.
- [ ] Exercise the full built companion workflows, keep current screenshots tied to their builds, and verify live documentation, navigation and release downloads.
- [ ] Verify the complete feature inventory on each applicable surface. The existing focused suites exercise individual behaviors; running those suites does not establish packaged, deployed or installed behavior.
