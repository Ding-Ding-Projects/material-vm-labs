# Build a Windows domain lab: domain controller, joined machines, users and roles

Make a Windows Server 2025 domain controller by typing a domain name, hang Windows 11 machines
that are already joined to it underneath, manage the domain's users and passwords, and add
Exchange Server or Configuration Manager with one click.

Status: **In progress**. See [What has been proven](#what-has-been-proven) for exactly what has
run end to end.

## What it does

- **Domain controller.** A guided wizard (or `mvl dc`) downloads the free 180-day Windows Server
  2025 evaluation from Microsoft once, installs it unattended, gives it a fixed address on the
  hypervisor's host-only network, and promotes it to the first domain controller of a new forest
  with its DNS server. After a restart the guest checks its own DNS service record, SYSVOL and
  NETLOGON shares, and only then is the clean baseline snapshot taken.
- **Machine tree.** On the Machines page a domain controller is shown as a tree: its joined
  machines hang under it on connector lines, with a dashed **Add sub machine** entry at the end.
- **Sub machines.** **Add sub machine** (or `mvl member`) installs Windows 11 on the same
  host-only network, points its DNS at the domain controller, joins the domain, restarts, checks
  the secure channel to the domain controller and saves the joined machine as its baseline. If
  the domain controller runs a Configuration Manager site, the client is installed too.
- **Users and passwords.** **Users** (or `mvl users`, `user-add`, `user-reset`, `user-disable`,
  `user-enable`) lists the domain's users and creates, resets, disables and enables them.
- **One-click roles.** **Roles** (or `mvl role`) installs Exchange Server Subscription Edition
  (Mailbox role, a mailbox for every user) or a Configuration Manager primary site (SQL Server 2022
  Developer, Windows ADK, WSUS, discovery and a boundary for the lab network).

## How to use it

In the manager, choose **Create machine**, then **Domain controller** under System, or
**Create a domain controller** on the Media page, and follow the five steps. From the command line:

```bat
echo YourPassw0rd! | mvl dc dc-1 --domain corp.lab.test --password-stdin
mvl member dc-1 ws-01 --user alice
echo Alice-Pass-2026 | mvl user-add dc-1 --sam alice --first Alice --last Ng --must-change
mvl users dc-1
mvl role dc-1 exchange --org "Corp Lab"
```

`mvl dc-plan --domain corp.lab.test` shows the names and the address `mvl dc` would use without
creating anything.

## Names and network

- The domain name needs at least two parts, letters, digits and hyphens, and a last part with a
  letter. A name ending in `.test` is the safe choice; `.local` works but is warned against.
- The short (NetBIOS) name comes from the first part (`corp.lab.test` gives `CORP`) and must differ
  from the computer name (`DC01` by default).
- The address is picked on the host-only network: host part 10, or 11 when this PC uses .10. The
  domain controller and its machines are reachable only from this PC and each other.

## Passwords

- The Administrator password becomes `DOMAIN\Administrator`. It needs 8 or more characters and
  three of capitals, small letters, digits and symbols, checked before the hour-long install. It is
  stored DPAPI-protected for your Windows account on this PC and used by the Remote Desktop button.
- The Directory Services Restore Mode password is generated, sealed to a one-time RSA key that only
  the guest holds, handed over through the hypervisor's in-memory channel, and stored
  DPAPI-protected beside the machine.
- Domain join, domain-user add and reset, and Configuration Manager client share access use a
  one-time RSA-OAEP credential exchange over the hypervisor's authenticated guest file-copy
  channel. The guest holds the private key in memory. Temporary exchange files carry a public
  key or ciphertext, are removed at exchange completion, and contain no plaintext password.

## Roles: what to expect

- Each role raises the domain controller to 16 GB of memory and needs about 60 GB free on this PC.
- The domain controller gets a temporary NAT adapter for the install, downloads only from verified
  Microsoft addresses and checks each installer's Microsoft signature. The adapter is kept out of
  the domain's DNS and removed afterwards. Nothing is installed on this PC.
- Exchange refuses mail to a domain ending in `.test`, `.example`, `.invalid` or `.localhost`. Mailboxes in
  such a domain use the same name under `.internal` (`corp.lab.test` becomes `corp.lab.internal`); the old
  addresses still receive mail.
- Exchange on Server 2025 needs the November 2025 or later update, so the role installs Windows
  updates first. Exchange and Configuration Manager on a domain controller are supported by
  Microsoft for labs but not recommended for production.
- Each takes about two to three hours.
- Downloads survive this PC's Wi-Fi going away. A dropped or stalled download waits, with no time
  limit, until the internet is back and then resumes from the bytes it already has; the guest log
  says it is waiting. Only a real answer (a missing file, a refused request, a hash that does not
  match) stops the install. The same applies to Windows installation media and Linux images.
- Before the first step, the role makes sure the domain Administrator has a real Windows profile.
  Without it every sign-in got a temporary profile and SQL Server setup failed inside it.

## Software Center catalog

Once Configuration Manager is installed, the Roles sheet offers **Fill Software Center**
(`mvl role <dc> catalog`). It reads the app list (`data/catalog.v1.json`) and the reviewed
install rules (`data/install-adapters.v1.json`) from the public Ding Ding Projects App Store repository,
then for every installable app:

- takes the latest public release and the one file that matches the reviewed installer pattern;
- downloads it on the domain controller and keeps it only if its bytes match the SHA-256 digest
  GitHub publishes for it (the apps are not code-signed, so that digest is the integrity check);
- creates a Configuration Manager application with the reviewed silent arguments and a detection
  rule built from the app's reviewed registry display names, distributes it, and deploys it as
  **Available** to All Users, so every domain user sees it in Software Center. Squirrel apps install
  per user; the others install for the whole machine.

Portable ZIP apps and apps the App Store marks as not installable are skipped with their reason.
Run it again to pick up new releases: unchanged apps are left alone. It needs about 30 GB free on
this PC, uses the temporary internet adapter like the roles, and keeps the result (offered, skipped,
failed, and the App Store commit it used) on the machine record. Software Center can install these
apps but not uninstall them yet, and an app only counts as needing an install when its display name
is missing, so Squirrel apps rely on their own updater for new versions.

![Software Center on a joined Windows 11 machine, signed in as a domain user, showing 39 applications](../images/software-center.png)

## Add the client to a machine you already had

A sub machine made after Configuration Manager gets its client by itself. For one that joined before,
press **Install client** on its card, or run `mvl client <sub-machine>`. On VirtualBox, the host copies
the Microsoft-signed `ccmsetup.exe` from the recorded controller through authenticated guest file
operations. Setup gets the remaining files through the lab's management point without forwarding the
controller password to the member. VMware uses its existing copied site-share files. The member
must have a working secure channel to the recorded controller. Success requires assignment to its
site, registration, policy from the recorded management point and Software Center. The guest log is
`C:\MaterialVmLabs\configmgr-client.log`.

## Verify a running domain lab

Run `mvl verify-domain <controller> <member> --json` to check one registered host-only VirtualBox
lab pair. The report lists each check as `passed`, `failed` or `unavailable`. It checks the
recorded machine identities, private controller address, member DNS and AD secure channel,
Configuration Manager site and client health, and Exchange services and the certificate-validated
OWA HTTPS endpoint. The command verifies current applied machine policy without requesting a policy
refresh. The CLI returns 0 when every requested check passes, 1 when any check is incomplete, and
2 for invalid syntax. A missing Guest Additions channel, a powered-off lab guest, or VMware's
unsupported secure verification transport yields unavailable evidence. The command leaves power,
configuration and user mailboxes alone, and attempts to remove its temporary guest verification
script even if the probes fail.

Add `--mailflow` to request the local Exchange `Test-Mailflow` probe to the controller's own
system mailbox. The default command sends no test message. An untrusted or wrong-name OWA
certificate yields failed HTTPS evidence.

## Networking inside the lab

A host-only lab has no router, and without a gateway Windows reports no network at all, so BITS (which the
Configuration Manager client and Software Center download with) never starts. Joined machines therefore use
the domain controller as a gateway of last resort. A real gateway, such as the temporary internet adapter,
always wins.

Host-only machines also cannot reach Microsoft to activate the Windows evaluation, so it can show an
expired notice and restart itself about once an hour. Switch the machine to NAT for a few minutes to activate it.

## When this PC or the machine restarts

- **This PC restarts during a role.** VMware suspends the machine and the install stops. Open the app again
  and it continues the role by itself, with the same options. A role that failed or that you cancelled is
  never continued by itself. A suspended machine shows as **Suspended** and is woken and shut down properly
  before its settings change.
- **The machine restarts by itself during a step.** Finishing Windows updates can do that. The app notices
  within about two minutes of the machine coming back and runs the step again.

Both were added after they happened on 2026-12-01. The app must be open for a role to continue; it does not
start itself when Windows starts.

## When something goes wrong

For a new machine, the read-only setup disc carries `Autounattend.xml` at its root. When the machine uses a generalized disk, this file contains first-boot settings and excludes the disk installation pass. An earlier golden-image seed used `Unattend.xml` on the optical disc. Use a fresh seed for a new controller if Setup does not pick up its settings. [Windows Setup answer-file search order](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/windows-setup-automation-overview?view=windows-11#implicit-answer-file-search-order)

During a VirtualBox installation the host checks the current VM log for a guest stop, a restart and a firmware boot failure in that order. If all three occur, the installation reports the Windows stop code. A later DVD prompt can appear after Windows Setup has already started. Check the earlier progress images before selecting the disc again.

The machine's status becomes `failed` with the error in `vm.json`, and a `failure.png` is saved.
Install progress screenshots are saved every five minutes. If the guest tools have not started an
hour after the install, the run stops with that reason instead of waiting longer. Guest logs:
`C:\MaterialVmLabs\join-domain.log` on a sub machine, `C:\MaterialVmLabs\roles\<role>.log`,
`C:\ProgramData\MaterialVmLabs\Server\server-exchange.log` and `C:\Windows\debug\dcpromo.log` on the domain controller.

## What has been proven

| Part | State |
| --- | --- |
| Domain controller | Proven on VMware Workstation 26, 2026-11-30: created, promoted and self-verified (DNS, SYSVOL, NETLOGON) in 20.5 minutes |
| Machine tree in the manager | Proven in the real app with a real domain controller and a joined machine |
| Sub machines | Proven: Windows 11 installed, joined and secure channel checked in 13 minutes |
| Users and passwords | Proven from the command line (list, create, reset, disable, enable) and in the app (list) |
| Exchange Server role | Installed on 2026-12-01 through the app, over several tries that found and fixed problems: every role configured, Exchange's own health check passes, webmail answers, and a message was delivered. The fixed steps have each run on a real machine, but one clean run from start to finish has not been done yet |
| Configuration Manager role | In progress, 2026-12-01: through the app's one-click role, every prerequisite (C++ runtimes, ODBC, ADK, WinPE, SQL Server 2022 Developer from its ISO, WSUS), the schema extension and the primary site install itself finished for real; the final step (discovery and the lab boundary) finished too, and the machine records the role with a new clean baseline. It took repeated retries and fixes; a clean first run with every fix in place is not yet proven |
| Software Center catalog | Proven through the app, 2026-12-01: 39 apps offered, 10 skipped with their reasons, 0 failed, in 16 minutes; a signed-in domain user sees all 39 in Software Center, and one (Material Sandbox) was installed on a sub machine by the site and reported Installed |
| Sub machine Configuration Manager client and Software Center | Proven, 2026-12-01: **Install client** on a machine that joined earlier; assigned, registered, approved, holding policy, and controlled by the site. A client installed by itself on a brand-new sub machine is not yet proven. The first run was slow (40 minutes) because host-only machines had no gateway; that is fixed, and the fixed path has been run from inside the guest only |
