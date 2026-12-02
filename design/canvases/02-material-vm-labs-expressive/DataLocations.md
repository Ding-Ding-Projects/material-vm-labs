# Profile and save locations

Add **Data locations** to the searchable Settings surface of each desktop companion. Use the [desktop Settings](Settings.dc.html) and [compact Settings](SettingsPhone.dc.html) references. Show two rows, **Profile folder** for preferences and private application data, and **Save folder** for user-created output. Each row shows its current path, symbolic platform default and resolved default, plus **Choose folder** and **Reset to default**. Reset uses the same review flow as choosing a destination.

## Choose and review

Open a native directory picker owned by the current window. Cancelling returns focus to the row and changes nothing. The native process resolves the selected path and checks write access, available space and directory identity. Reject system and installation folders, aliases into protected paths, and containment or overlap between source, destination and the other selected folder. Show the specific failed check inline. For a destination containing unrelated data, offer another folder or a new empty child. Never overwrite, merge or delete unrelated files.

Compare source and destination side by side, stacking them on narrow screens. Offer **Move existing data**, **Copy existing data** and **Start fresh**. Explain what will open after restart and which copy will remain. Show verification progress, any item still in use and a cancel action while cancellation is safe. A verified move may offer removal of the previous installation-owned data as a separate action. Copy and start fresh retain it.

## Restart and recovery

| Startup state | User experience |
| --- | --- |
| Default or selected folder available | Resolve the companion's own active location before opening its profile or creating renderer storage. Label the selected location **Current**. |
| Isolated workspace | Show its active scope and paths. Keep its selection and recovery record separate from the ordinary workspace and other companions. |
| Change pending | Keep the current session on its existing folders. Offer **Restart application** or **Later**. Allow open writes to settle and preserve drafts. |
| Copy interrupted, destination changed, or another instance writing | Preserve the old active location. Show the failed phase and verified progress; offer retry or cancel without overwriting either side. |
| Verified switch | Atomically activate the chosen folder and reopen it. Verify application data and local history from the new location before offering any removal. |
| Selected location unreachable or new profile cannot open | Show both location and cause. Offer **Locate folder**, **Return to previous location** or **Use default**. Require an explicit choice. |

Keep the bootstrap selection and transaction record outside the migrating folder, scoped to the companion and workspace. Stage owned data without reading credential values into the interface, logs or diagnostics. Preserve existing access restrictions and platform-protected storage. Do not turn a migration into credential extraction or an upload. Preserve existing local repository history, verify it at the destination and leave unrelated shared stores under their existing ownership.

## Access and evidence

Use descriptive switch and button names in English, Cantonese and bilingual modes. Present full paths as selectable, wrapping text. Announce the current phase and final result politely. Keep keyboard focus on the originating row after the picker or recovery dialog closes. At 360 CSS pixels stack choices in reading order with 48 px targets. Static progress text remains available under reduced motion.

For acceptance, use disposable owned folders in each companion. Include cancellation, restart, rollback, insufficient space, an unavailable destination, a path alias, concurrent instances, unrelated destination contents and preserved local history. Compare the selected path with a real save and the next launched profile. Use synthetic fixtures for protected files; never inspect real credentials. This handoff records intended interaction and leaves runtime verification pending.
