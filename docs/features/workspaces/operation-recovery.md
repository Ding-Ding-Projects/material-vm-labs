# Monitor and recover a build operation

In the build companion, start the requested build and follow its active status and output. Keep the first error and exit code when a run fails.

## Try it

Use Cancel only when you intend to stop the active operation. Compare its terminal state with the log before retrying after a problem.

## Limits and verification

Review diagnostics for private paths or credentials before sharing them. A displayed result records the operation state and does not independently validate a produced installer.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/build-panel.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/build-operation-recovery.test.mjs)

## Related articles

- [Navigate and operate the workspace](README.md)
- [Finish or resume first-run setup](onboarding.md)
