# Manage a Minecraft server from the desktop studio

Open **Tools → Minecraft servers** in the desktop manager. Create a Vanilla Java or Paper instance using a version from the official catalogue. Download verification runs before the instance appears in the server list. Read the licence on **Overview** and record your own agreement for that instance before starting it.

## Create a native Bedrock instance

Choose **New server → Bedrock**, review the linked vendor terms, choose the stable or preview distribution and record consent for that instance. The studio rereads the official catalogue at creation, downloads the exact platform ZIP over HTTPS, checks its entries before extracting into a new directory, and records the archive SHA-256. The vendor link catalogue does not include an independent archive checksum. Older links, ARM binaries and unofficial mirrors are not inferred. The native target supports the official x86-64 Windows distribution and Ubuntu 22.04 or later. The studio keeps its own per-instance terms record. It does not write a Java EULA file for Bedrock.

Open **Settings** to review UDP ports and LAN visibility, then **Overview → Start Bedrock**. Watch **Console**, stop the instance gracefully and back up its world while stopped. The Java world generator and Java appliance require a Java server. The Paper plugin controls operate on Paper only.

Vendor references: [Bedrock server download](https://www.minecraft.net/en-us/download/server/bedrock), [dedicated server properties](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/server-properties).

## Run the selected instance

| Target | Where to go | What it operates |
| --- | --- | --- |
| Local Java process | **Overview → Start locally** | The selected detected Java runtime and the instance's own server directory. |
| Local Docker engine | **Overview → Start in Docker** | An attached container with the instance directory mounted at `/server`. Install the official `eclipse-temurin:<major>-jre` image in the local engine first. The studio resolves its immutable local image ID and publishes the configured TCP port on loopback. Use **Stop** for a graceful shutdown. |
| SSH process or SSH Docker | **Remote services** | An explicitly registered user-owned systemd service on a pinned host. Select the host and target, then read state, start, or stop. Service state does not prove that clients can join. |
| Bootable appliance | **Host and export** | Choose x86-64 or ARM64. **Host appliance** requests a local managed appliance. Access defaults to this computer. To allow other devices to join, select a private network interface returned by the appliance backend. The studio rechecks the selection before launch and shows the address only when returned by the host operation. **Export disk image** saves a raw partitioned image through a native save dialog. Both actions require a stopped local server and its recorded licence agreement. Availability depends on the appliance backend, build resources and hypervisor. |

## Prepare an SSH service

The SSH actions operate pre-provisioned services. They do not enroll a machine, upload a world, change SSH settings or accept a remote licence. The host operator must separately verify the service's working directory, version, licence, port, data ownership and runtime.

The administrator installs the supplied `companion/src/shared/minecraft-ssh-subsystem.py` as the OpenSSH subsystem `material-minecraft-v1` for an unprivileged service account. Scope the account to its assigned instances and disable interactive access appropriate to that account. Its registry at `~/.config/material-vm-labs/minecraft-servers.json` maps the exact desktop instance ID to its provisioned targets, for example `{"example-abc123":["ssh","ssh-docker"]}`. The respective user units are `mvl-minecraft-ssh-example-abc123.service` and `mvl-minecraft-ssh-docker-example-abc123.service`. Each must already exist and be loaded. Name only services the operator intends the studio to manage.

Under the desktop manager's user-data directory, `minecraft/ssh/hosts.json` contains a JSON array of approved records, for example `[{"id":"lab","host":"lab.example.test","user":"games","port":22}]`. Beside it, `lab.known_hosts` contains the independently verified public host key with alias `mvl-minecraft-lab`. The SSH client uses public-key authentication through the user's existing authentication agent. The studio neither collects a password nor forwards that agent to the server.

## Install a Paper plugin

Open a stopped Paper instance, choose **Plugins → Import plugin JAR**, then select a JAR from a trusted publisher. Check upstream version support and licensing before installation. The importer checks for a plugin descriptor, publishes the complete file without replacing an existing filename and reports its SHA-256. A descriptor is not a compatibility or security verdict. The server loads the installed plugin on its next start.

## Current boundaries

Native Bedrock runtime verification, automatic remote service installation, plugin upgrades and rollback, and remote client-connectivity measurement are pending. Appliance export and host results are independent. A completed image export does not establish a successful guest boot.
