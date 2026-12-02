# Start with a lab goal

Choose the operating system, baseline and evidence based on the question you need the lab to answer.

## Choose what to prove

| Goal | Starting point | Evidence to keep |
| --- | --- | --- |
| Verify the Windows build from a fresh host | Use a Windows lab and follow [Run a fresh build](../../building/fresh-build.md) | Keep the source commit, receipt and entrypoint logs. |
| Verify the Windows installer | Use a Windows lab and follow [Test an installer](../../building/installer-tests.md) | Keep the installer identity and the actual installation and update results. |
| Try a Linux workflow | Use an [Ubuntu or Debian lab](../../getting-started/linux.md) | Keep the guest version, downloaded image hash and the actual command results. |
| Register a private repository runner | Follow [Register a self-hosted runner](../../runners/register.md) | Record the selected repository and labels. Keep authentication values out of the report. |

## Protect the baseline

Use [NAT and isolated guest data](../../reference/security.md) for routine lab work. Check the machine and baseline before each fresh-host run. Keep a runner guest separate from a disposable proof guest when you need repeatable resets.

## Continue the work

If execution stops, [investigate the run](Investigate-a-Run.md). After a successful fresh build, [review its evidence](Review-Build-Evidence.md) before sharing the result.
