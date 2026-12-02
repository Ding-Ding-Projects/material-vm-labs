# Prepare a disposable lab

Use a Windows guest to validate Windows batch entrypoints and installers. Choose Ubuntu or Debian when the acceptance criteria concern Linux. Record the hypervisor and guest OS before starting.

## Choose the network and baseline

Leave the lab on NAT for ordinary provisioning and build verification. Choose host-only only when the workflow calls for an isolated host-to-guest connection. Use bridged networking only when another device must reach the guest and you have reviewed the guest credentials and exposure.

Follow [create a lab machine](../../getting-started/create-a-lab-machine.md) or the [Ubuntu and Debian guide](../../getting-started/linux.md). For a Windows run that needs fresh-install evidence, wait for the machine to report `ready` and confirm the `mvl-baseline` snapshot exists before starting the build. If provisioning fails, review the reported error and the saved provisioning evidence before deciding whether to retry.

## Confirm the machine you selected

Match the machine name and hypervisor in the manager or the CLI to the run you intend to start. Check that the expected guest is ready and that its network mode matches your plan.

![Lab machines listed in the manager](../../images/manager-machines.png)

The example shows sample machines without a hypervisor attached. Use the readiness state from your own run.

Use [manage lab machines](../../getting-started/manage.md) for lifecycle controls and [verify a build from its receipt](Verify-a-build.md) after running it.
