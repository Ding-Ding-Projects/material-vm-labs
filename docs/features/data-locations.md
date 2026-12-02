# Desktop data locations

Open **Settings** and choose **Data locations** to see where a companion keeps its profile, where it saves downloads and what will change on the next launch.

Open **Local history** under either folder to browse its latest 60 product-owned revisions. Filter by time or revision identifier. Restoring an older revision writes a new revision in that folder’s history. The other history stays independent.

## Change a location

The Manager, Build and Docs companions have separate profile and export locations. In **Settings**, open **Data locations**. Choose a parent folder and the companion creates its own named child there. The current location stays active until the next normal launch. **Reset to default** selects the original location for the next launch. Choose **Copy** to copy the owned preference or export record, **Move** to enable removing its prior copy after successful restart verification, or **Use this location without copying records**. The pending transfer can be cancelled. On restart, a source or destination mismatch restores the previous locations and reports why. Removing a previous record is a separate explicit action and affects only that verified file. The export location is the default downloads directory; a tool that explicitly asks for a different destination uses that destination instead.

The chooser does not copy browser storage, passwords, virtual disks or arbitrary documents. Changing the theme or reduced-motion preference writes a bounded appearance record. **Export current appearance** writes a JSON record in the save location. Each component-owned record directory links to its own local Git history. Only the bounded preference and export records described below are included. Existing documents and other profile contents are never staged or transmitted. Choose **Reopen after normal quit** to apply a pending location when you finish working. If a selected folder is disconnected, reconnect it and choose Retry. An unavailable save folder also offers an explicit return to the default. An unavailable profile requires the original folder to protect any lock state it may hold.

## What follows each location

| Consumer | Location used | Existing data during a change |
| --- | --- | --- |
| Desktop preferences and renderer storage in Manager, Docs, and Build | The active role's user-data and Chromium session directories, selected before opening the window | The old browser profile stays intact. Browser databases are never enumerated or copied. |
| Manager settings and settings provenance, external-editor preference, installed extensions and extension settings, update preference and staged-update metadata | The active Manager profile | A different profile has its own configuration. Installers, extension code, caches and old records stay in their original directories. |
| Downloaded dim-sum cache, local game-server manager preferences, cache and server directory | The active companion profile | Cached data and existing servers stay in their original directories. Location changes do not manipulate a server or copy a server directory. |
| Appearance preference and **Export current appearance** | Fixed, component-owned record directories under the chosen profile and save folders respectively | The profile record also carries the validated controls listed below; the export record contains theme and reduced motion only. |
| Motion exports, drawing files, conversion downloads, developer-tool exports, settings exports, personal-tool exports, regex exports, safety-tool downloads, and system-suite exports | The selected Chromium session download location when these tools use a download link | Existing downloads are user files and stay in place. A person can still choose a different destination in a file dialog. |
| Virtual-disk and ISO output picker | Opens at the selected save folder. The explicit filename and destination chosen in the native dialog take precedence. | No disk image is opened, copied, mounted or moved by location selection. |
| Reminder schedule | Shared among all three companions of a workspace. The ordinary installation keeps its original shared reminder database. | Each isolated workspace starts with its own schedule. Existing reminder records stay in their original scope. |
| School mode | The original installation-wide shared record for every workspace and profile | The location controls never copy, redirect, reset or read its contents. |
| Protected safety vault, lockout state, browser authentication data | The owning profile and platform-controlled storage | A profile with a safety vault or lockout file cannot be switched away from here. Protected files never enter copies, exports or local Git history. |
| Machine state root, receipts, media, VM shares, hypervisor and provider stores | The Manager's distinct **State root** setting and existing provider paths | Machine, credential and media data stay under their existing management. A workspace selection is not a VM sandbox. |
| Base64 **beside source** output, build output, external model storage and tools launched with an explicitly chosen working directory | The source directory, build checkout, runtime/provider directory or user-selected path specified by that workflow | These paths already have explicit meaning. The save-folder preference never redirects them. |

The local history holds one fixed record per role and kind. It does not snapshot an entire user profile or synchronize to another machine.

## Use a separate workspace

Launch any companion with `--workspace-folder "C:\Labs\Example"` to use an existing folder as the parent for a separate set of desktop profiles, export folders and reminder preferences. The Manager keeps using its separately configured VM state root. School mode continues to use the installation's shared record. A profile containing protected safety state cannot change profile location.

## Verification

Source-entrypoint checks opened the real Manager, Docs and Build Settings screens on separate off-screen desktops with disposable application data. Each companion completed an existing motion-editor export via its native Save As dialog. The selected folder and the downloaded JSON format were read back independently. The Docs checks also selected a profile in the native directory picker, accepted the location review, closed the process and verified its copied preference in a separate process. A second run changed the original preference after staging; restart returned to the original directory and retained its newest value.

Manager host integrations were replaced with test fixtures for these checks. No live VM, user account, machine state, or installed release was tested. Additional Docs process tests selected bilingual mode with action sounds disabled, verified both consumers after a profile copy, then verified Cantonese with action sounds enabled following a rollback. The tests use generated, non-sensitive preferences. Copy/Move coverage is limited to the bounded records in the inventory.


### Portable preference inventory

| Normal consumer | Values carried to the new profile | Boundary |
| --- | --- | --- |
| Language selector | English, Cantonese or bilingual mode | A pre-existing School mode record prevents importing the language preference. Its contents are never inspected by the location controls. |
| Notification Settings | Action sounds and install-takeover switches | Notifications, messages, logs and history text are excluded. |
| Reader progress indicator | Built-in topic categories already opened | No article filenames, document contents, navigation URLs, queries or drafts are retained. |
| Manager and standalone Build workspace | Open built-in pages and the active built-in page for the same workspace | Bound to a digest of the workspace identity. Machine names, source paths, panel parameters, custom labels, draft content, split geometry and unrelated workspaces are excluded. Existing dock layouts take precedence. |
| Appearance Settings | Theme, reduced motion and one of the six built-in seed colours | Per-element typography and custom selectors can contain private names. The application has no separate global numeric text-size preference in this version. |
