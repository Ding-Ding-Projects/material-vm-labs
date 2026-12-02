# Verify a build from its receipt

Start with a completed [fresh-environment build](../../building/fresh-build.md). Keep the receipt and corresponding entrypoint logs together so another person can review the same run.

## Compare the receipt to the requested run

1. Match `repository` and `commit` to the intended source. Compare `remoteHeadAtRun` if the result is supposed to describe the default branch.
2. Confirm the machine, guest OS, baseline, and reset flag meet the run criteria. Check `guestElevated` if the build required elevation inside the guest.
3. Check the overall verdict, the requested entrypoints, and their exit codes. The run stops after the first failed entrypoint. Report subsequent entrypoints as unrun.
4. Match each expected output against the recorded byte count and SHA-256. Evaluate installation or launch separately when those activities were required.

## Report missing evidence

Name the exact missing entrypoint, artifact, or environment check. Keep the build verdict and any installer, launch, or current-host proof separate. See [Read a receipt](../../building/receipts.md) for the complete field reference and [Wiki home](Home.md) for other guides.
