# Feature coverage

Use this inventory to see whether a capability applies to the part of Material VM Labs you use. It covers the manager, offline documentation reader, build companion, guest setup wizard, terminal workspace, public documentation website and repository. Each applicable surface has a separate record so evidence from one surface cannot clear a gap on another.

## Find the surface and read its evidence

Open the [machine-readable inventory](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/docs/feature-inventory.json) and find the feature by ID. Each entry names its audiences and links to existing source, articles or tests where those links have been checked. Use the commands below for the expanded view with one row per feature and surface. A source link confirms there is material to inspect. The delivery assessment still needs the result of executing the built product.

- **Source linked** means the record has at least one existing path related to the feature. Read the missing evidence fields before relying on it.
- **Unassessed** means the feature applies and this inventory has no linked surface evidence.
- **Not applicable** reports the scope decision and its reason. Browser extension and video game requirements remain visible even though Material VM Labs ships neither product type.

## Run the inventory checks

Run `node scripts/check-feature-inventory.mjs --json` from a source checkout to expand the inventory, with per-surface status, evidence paths and missing proof. Coverage is checked against the reviewed list of 128 identities and their declared audiences. Removing a row, replacing one, reclassifying an audience, linking evidence to an excluded surface or pointing at a missing file causes a coverage failure.

Run `node scripts/check-feature-inventory.mjs --require-complete` when evaluating product delivery. It exits unsuccessfully while applicable rows still lack verified delivery evidence. The ordinary coverage check can pass while product delivery remains incomplete.

## Record a delivery gap

Keep the actual article, translation, persistence path, focused tests and negative regression linked under the owning surface. Capture the exact installed or built version, source revision, workflow exercised, expected and observed behavior, and screenshot evidence. Links to screenshots without the underlying execution record cannot establish delivery. If a platform cannot offer the feature literally, document the reason and the closest testable behavior. Use `node --test tests/feature-inventory.test.mjs` to check that omissions and contradictory declarations are rejected.
