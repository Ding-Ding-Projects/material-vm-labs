# Investigate an interrupted run

Preserve the machine's evidence before deciding whether to retry.

## Locate the stage

1. Read the selected machine's status and inspect its most recent provisioning image or log. See [lab creation failure evidence](../../getting-started/create-a-lab-machine.md#if-it-fails).
2. If provisioning is still incomplete, identify the last successful step. Use the [hypervisor reference](../../reference/hypervisors.md) for host compatibility and [media verification](../../reference/media-and-verification.md) for input identity.
3. If the guest was ready and the build stopped later, find the entrypoint and exit code in its [build receipt](../../building/receipts.md). Read that command's log before comparing later steps.

## Retry from a known state

Retain the relevant logs and source commit before resetting a guest. Use [machine management](../../getting-started/manage.md) to check which operation returns the lab to its baseline. If you cannot establish a trustworthy baseline, document the interrupted result and start the next run in a new proof guest.

## Review the next result

[Review build evidence](Review-Build-Evidence.md) after the retry, or go back to [choose a lab goal](Home.md) if the available guest cannot run the intended operation.
