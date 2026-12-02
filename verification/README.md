# Verify product surface coverage

The inventory records the user tasks expected on 19 launchable product, command-line, and documentation surfaces. It requires a separate entry for each surface and task so that a shared implementation can be reused without assuming it works on every surface that consumes it.

Run `npm run check:coverage` to validate the inventory, source records, and evidence slots. It reports open delivery gaps even when record validation succeeds. Run `npm run check:coverage -- --delivery <source-revision>` for a delivery decision. This mode exits nonzero while any required pair remains unverified.

`feature-contract.json` declares the entrypoints and task requirements. `feature-evidence.json` records observed source material and lists pending proof with reasons. Source hashes use SHA-256 over UTF-8 text with LF line endings so Windows and Linux checkouts agree. Registration evidence also names the exact trimmed source line. A focused test file in a record identifies its scope, while a built interaction requires a separate receipt.

A review descriptor names the exact source revision, built artifact hash, surface, route or state, device class, viewport, scale, theme, locale, passed outcome, and UTC review time. Captures also carry a SHA-256 and an explicit privacy review. Keep original receipts in their authorized storage and pass `--receipts <directory>` to the delivery check when reviewing those records. Public descriptors use neutral device classes and receipt IDs. Keep machine paths, addresses and credentials out of tracked records. Receipt matching validates provenance fields and requires a real local record. Reviewers are responsible for inspecting the underlying interaction and capture.

Changes to the expected product surface contract require a deliberate review. Run `node --test tests/feature-evidence.test.mjs` to verify that an omitted or duplicate record, omitted proof slot, stale source, or unsupported delivery claim rejects correctly.
