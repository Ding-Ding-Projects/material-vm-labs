# Review a fresh-build claim

Read the receipt alongside its logs to establish exactly what a lab run demonstrated.

## Match the source

Compare the receipt's commit with the intended source. If the check was for the default branch, compare it with the remote head recorded at run time. Record any difference so a check against an older revision stays attributable to that revision.

## Confirm the starting environment

Check the recorded guest operating system, hypervisor, baseline and whether the machine reset before the run. Read [what a receipt covers](../../building/receipts.md#what-a-receipt-proves-and-what-it-does-not) before using lab evidence for a claim about a particular host.

## Check outputs and evidence

Confirm every intended entrypoint has a result in the receipt. Compare actual artifact hashes with the recorded SHA-256 values. Preserve any nonzero exit code and its matching log. For an installation claim, pair the build receipt with the actual [installer test evidence](../../building/installer-tests.md).

If a required fact is missing, report which claim remains unverified and use the [interrupted-run guide](Investigate-a-Run.md) to plan the retry.
