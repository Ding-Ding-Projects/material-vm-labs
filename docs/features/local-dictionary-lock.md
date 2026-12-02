# Local dictionary lock

Maintainers can set `VOCABULARY_SOURCE` to the standalone private dictionary file stored outside the checkout. The check reads the dictionary locally, normalizes CRLF to LF and compares its SHA-256 with the lock beside the dictionary. `VOCABULARY_LOCK` can select a different lock filename in that same directory.

## Configure and renew

- In a checkout without a configured dictionary, builds report a skip and continue.
- After reviewing the private dictionary, run `node scripts/check-vocabulary.mjs --relock` to initialize or renew its external lock. Then run `node scripts/check-vocabulary.mjs` to verify the result.
- Enable the checked-in pre-push hook for each clone with `git config --local core.hooksPath .githooks` if no hook path is configured. If you already use another hook path, keep it and call `node scripts/check-vocabulary.mjs` from its pre-push hook.

## Results

A configured but missing or unreadable dictionary, a missing or stale lock, and an unsafe lock path all fail the check. The build and installer entry points, documentation and PDF builders, and companion packaging use the same check. A matching lock confirms that the configured dictionary matches the last reviewed copy. Review of conversation wording is a separate check.

Keep both files outside the repository. The tool prints neither their contents nor their digest.
