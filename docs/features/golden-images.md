# Encrypted golden images

Build lab images on GitHub's free public runners without letting anyone but you open them. The
runner encrypts each image to a key that never leaves your PC, so only ciphertext is ever
published, and the app downloads, decrypts and checks it.

Status: **In progress**. See [What has been proven](#what-has-been-proven).

## What it does

- **Set up** (Media page, **Set up golden image builds**, or `mvl golden setup`). Using the GitHub
  CLI and the account it is signed in to, the app creates (or reuses) a public repository named
  `material-vm-labs-golden`, writes the build workflow and the encryption script into it, and sets
  this PC's public key as the `MVL_GOLDEN_PUBLIC_KEY` repository secret. The key is passed to the
  GitHub CLI on standard input, never in a command line, file or log.
- **Build** (**Build a test image**, or `mvl golden build`). The app starts the workflow and
  follows it step by step until it succeeds or fails, showing the real result either way.
- **Download** (**Download and check the test image**, or `mvl golden download`). The app pulls the
  ciphertext from the GitHub Container Registry, decrypts it with this PC's key and checks it.

The first image kind is a test image: 300 MiB of seeded, incompressible bytes in 128 MiB parts. It
proves the whole path (repository, secret, runner, encryption, registry, download, decryption)
cheaply. After decryption the app regenerates the expected bytes from the seed and compares them
byte for byte, then deletes the test image. 

The **Configuration Manager image** is a generalized Windows Server 2025 evaluation with the runtimes, the
Windows ADK, a prepared SQL Server 2022 Developer and the Configuration Manager files already in place.
Build it with **Build the Configuration Manager image** (about 100 minutes on GitHub's runner), then
**Download the Configuration Manager image**. Once it is on this PC, the domain controller wizard offers
**From the golden image** (or `mvl dc <name> --domain corp.lab.test --golden`), and the machine starts from
that disk instead of installing Windows. No installation disc is attached, so nothing can wipe it. The
Configuration Manager role then skips what the image already has. VMware only for now. Set
`MVL_GOLDEN_DIR` to keep images on a drive with more room.

The build stops at the first failure, or when nothing happens inside the virtual machine for an hour.

## How the encryption works

- **Your key.** The first time it is needed, the app makes an RSA-3072 key pair on this PC. The
  private half is sealed to this machine with Windows DPAPI (machine scope) and only ever handed to
  the decryptor on standard input. Only the public half goes to GitHub.
- **Each build.** The runner makes a fresh 256-bit data key, wraps it with RSA-OAEP (SHA-256) to
  your public key, and encrypts the image in parts (1 GiB by default) with AES-256-GCM. Each part's
  authentication tag also covers the build id, the part number, the number of parts and the total
  size, so a part cannot be changed, swapped, dropped or added without the decryption refusing it.
- **What is public.** The repository, the workflow logs, the number and size of the parts and their
  timing are public. The image content and the data key are not; the runner itself cannot decrypt
  what it published.
- **Losing the key.** The key is tied to this PC. A new PC or a reinstalled Windows cannot open old
  images, but nothing is lost: the images are rebuilt from Microsoft's public downloads and
  encrypted to the new key.

## Settings

- **Check download hashes** (on by default). When on, every downloaded part is checked against the
  SHA-256 the registry publishes for it, and again against the SHA-256 in the image manifest. When
  off, those checks are skipped and the app says so. Decryption still authenticates every part, so
  a changed part is still refused.

## Downloads and the network

The download resumes after a dropped or stalled connection, with no time limit: it waits for the
registry to answer again and continues from the bytes already on disk. A stall is no data for two
minutes. Only a real answer, such as an unknown image or a refused request, stops it.

## Security considerations

- The public runner only ever receives the public key. A leaked workflow log, a copied repository or
  a downloaded part reveals no image content.
- The private key is sealed with DPAPI for this machine; any local administrator of this PC could
  unseal it, which is the same trust as the lab machines themselves.
- Images built from Microsoft evaluation software are uploaded to a public registry in encrypted
  form. Whether that suits Microsoft's terms for evaluation media is your decision.

## What has been proven

| Part | State |
| --- | --- |
| Encryption format | Proven by automated tests: round trip across several parts, a changed byte refused (also with hash checks off), swapped and dropped parts refused, another key refused; each check fails when its protection is removed |
| Key sealed to this PC | Proven by an automated test: made, sealed with DPAPI, used to decrypt, no readable private key on disk |
| GitHub-hosted runner | Probed on 2026-12-01: hardware virtualization (KVM) available, 38 GB free after cleanup |
| Set up, build and download from the app | Proven on 2026-12-01 from the app's Golden images card: set up reused an existing public repository and set the secret; the test build finished green on a GitHub-hosted runner; the 300 MiB test image came down as three parts with SHA-256 checked, decrypted with this PC's key and matched its seed byte for byte. Creating a brand-new repository and a download with Check download hashes off have not been run yet |
| Configuration Manager image | Built on GitHub's runner, 2026-12-01, in 1 hour 40 minutes (the first try failed and is fixed); downloaded and decrypted on this PC with every part checked, and the 18.3 GB disk matched the SHA-256 its build recorded |
| Domain controller from the image | Proven on VMware Workstation 26, 2026-12-01: created, promoted and self-verified in 11.6 minutes, against 20.5 from the installation disc |
| Configuration Manager role on that machine | Written, not yet run |
| Configuration Manager golden image | Not built yet |

## Suggested articles

- [Build a Windows domain lab](domain-lab.md)
- [Lab machines](lab-machines.md)
