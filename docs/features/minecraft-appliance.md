# Export and host a Minecraft appliance

The manager exports partitioned raw disk images for an EFI x86-64 PC or a 64-bit Raspberry Pi supported by the Ubuntu image. Each image is a fresh server template. Existing worlds, server JARs, credentials and the EULA decision are excluded. An image checksum establishes byte identity. A successful game status request establishes server readiness.

## Prepare a version

The **Build Minecraft appliance disks** workflow accepts a Java 21-compatible version, for example `1.21.1`. It builds each disk on a matching Linux architecture from the pinned [Ubuntu 24.04.5 preinstalled server images](https://cdimage.ubuntu.com/ubuntu/releases/24.04/release/), installs Docker and Compose inside the guest, adds a persistent service, and produces `server.img.xz` and `image.json`. The Raspberry Pi build retains its firmware partition. The PC workflow boots an isolated copy with QEMU and waits for Docker and Compose readiness. The Pi smoke check boots the image kernel, board DTB, initramfs and root partition under an emulated Pi board. A physical Pi firmware boot still needs separate verification.

Download the archive for the intended architecture from your trusted build run and extract it. Import its two files into the current manager profile with Python 3.11 or newer:

```text
python appliance/import.py <extracted-build-directory> <manager-user-data-directory>
```

The importer bounds decompression, checks the partition table, hashes the raw bytes, and preserves existing images. Its receipt is supplied by the same build as the image. Obtain both from the intended authenticated workflow or release. To build on a native Linux machine with libguestfs, Python 3.11+, curl and an available guest kernel, run `python3 appliance/build.py amd64 1.21.1 <new-directory>` or use `arm64` on an arm64 host.

## Export a disk

Select the matching server version and architecture in Server Studio, then choose an unused local `.img` filename. The manager verifies and reads back the transferred bytes before publishing the file. The destination filesystem must support hard links and have room for the uncompressed disk. Export never writes a physical drive. A Raspberry Pi deployment needs the image on separately selected boot media and a per-instance setup disk to start the server.

## Host a private test instance

Choose a managed vanilla server whose official metadata specifies Java 21. Review [Mojang's EULA](https://aka.ms/MinecraftEULA) and record your decision for that server. With VirtualBox and the PC image available, hosting creates a new EFI VM with two virtual CPUs, 4 GiB memory, its own writable disk and its own setup disk. Only the selected version and the existing EULA decision travel on the setup disk. First startup requires Internet access to pull the pinned server container and retrieve the selected official server distribution inside the VM. The server volume persists across guest restarts.

The manager initially selects loopback. To allow local-network players, choose an explicit private IPv4 address on a physical network interface. On Windows the interface must have a Private network profile. The VM forwards one randomly selected port on exactly that address. Connect from the same computer using the displayed host and port once the selected server version answers a Minecraft status request. A pending result means first startup may still be in progress. Retry checks that same instance. A partially created or stopped VM is kept for inspection in VirtualBox. Its ownership receipt is in the manager profile under `minecraft-appliance-instances/<server-id>/instance.json`. A health check from the hosting computer does not prove a second LAN device can connect. Verify the displayed address from that device separately. Raspberry Pi boot also needs its own evidence.
