# Docked workspaces across Material VM Labs

The workspace frame belongs beneath each existing navigation shell. Keep the rail, page headings, typography and content density from the references below. The frame adds a tab strip, split dividers and layout commands. Register existing destinations with a bundled, version-pinned dockview instance per workspace. The public source dependency is the MIT core and material layer of the public dockview-material distribution, pinned to a reviewed revision.

| Surface | Visual reference | Panel identity and ownership |
| --- | --- | --- |
| Manager | [Desktop inventory](../04-manager-calm/MachinesCalm.dc.html) and [narrow inventory](../04-manager-calm/MachinesCalmPhone.dc.html) | One workspace per managed repository identity. Reopening that repository focuses it. Keep machines keyed by their real IDs, tools by destination IDs. Keep inspection, selections and unfinished forms with their owning panel. |
| Documentation companion | [Desktop reader](DocsReader.dc.html) and [narrow reader](../01-material-vm-labs/DocsReaderPhone.dc.html) | Key each article by its bundled document ID. Two visible articles have independent scroll, heading anchor, search text and reading progress. Share the document inventory through the existing offline reader API; instantiate each reading pane with its own element references. |
| Build companion | [Build surface](Build.dc.html) | Keep one build state subscription and command controller per active build. Moving or restoring a log panel reattaches its projection. Only the existing explicit action buttons start jobs. Retain follow-log preference, scroll and build selection separately for each view. |
| Published documentation | [Home](../07-docs-site/Home.dc.html), [catalog](../07-docs-site/Catalog.dc.html) and [phone guide](../07-docs-site/GuidesPhone.dc.html) | Keep ordinary page links, fragments, browser history and direct entry working. Enhance generated route content with panels using stable published route IDs. Use bundled browser resources and visitor-local preferences. Never require desktop APIs or send desktop workspace state to a website. |

## Open and arrange destinations

Place **New tab** after the open tabs, with its label available at every width. The catalog is generated from the full navigation inventory, including settings sections, tools, documents and dynamic machine entries. Default to plain-text search and give that search its own adjacent regex builder and independent pattern, flags, mode and validation. Show each destination's group, name, icon when available and open or closed state. Enter opens or focuses the selected destination, Escape returns focus to the launcher. Menus alone never open a workspace. Selecting an existing destination focuses its existing panel.

Offer **Split right**, **Split below**, **Move to group**, **Move left/right**, **Close**, **Close others**, **Close group**, **Restore closed tabs** and **Open every tab** through labelled keyboard-accessible commands. Dragging is optional. When a bulk close would discard a draft, list the affected drafts once and offer save, discard or cancel. Cancellation preserves the full layout. Keep restoring layout independent of running jobs and unsaved input.

## Save and recover

Persist versioned layout geometry, group ordering, active panel, open/closed identities and a set of previously offered destinations per surface and repository. Migrate the existing companion tab memory; keep a deliberately closed destination closed. On first use open every available destination, and following an update open only newly introduced destinations. Mount heavy panel content on demand. Serialize only preferences and safe view metadata. Restore drafts through their existing owner and privacy rules. An invalid layout falls back to a usable arrangement and reports the recovery. **Reset layout** resets positions and sizes without discarding drafts. A portable layout imports known destination IDs; show missing or desktop-only destinations as unavailable with a reason.

## Narrow layouts and verification

At 360 CSS pixels show one active group with a labelled group selector that preserves the wide arrangement. Put all arrangement commands in a reachable overflow menu. Use 48 px touch targets and visible focus; restore focus to the active tab after moving or closing. Announce changes politely. Localize destination names, commands, group labels and recovery feedback in English, Cantonese and bilingual modes. Keep IDs stable across languages. Respect reduced motion.

Verify with a draft, an active log and two independently scrolled articles. Split, move, close, cancel bulk closure, reopen, resize to 360 px and back, restart, upgrade the destination inventory, recover a malformed layout and reset. Exercise direct article links and Back/Forward on the published pages. Confirm focus, drafts, article state and process continuity in both themes at 100%, 125%, 150% and 200% scale. This is an implementation handoff. Built and deployed evidence remains pending.
