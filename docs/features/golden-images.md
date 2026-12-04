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
  GitHub CLI on standard input. Refresh an older builder before publishing with the current CLI.
  Both build modes create a temporary guest setup credential for each Windows build. When you make
  a machine from the image, that machine sets its own password locally on first boot from its seed.
- **Build** (**Build a test image**, or `mvl golden build`). The app starts the workflow and
  follows it step by step until it succeeds or fails, showing the real result either way.
- **Download** (**Download and check the test image**, or `mvl golden download`). The app pulls the
  ciphertext from the GitHub Container Registry, decrypts it with this PC's key and checks it.
  If the registry refuses anonymous access (a private package), the download signs in with the
  GitHub CLI's own sign-in for `ghcr.io` only. The sign-in is read from `gh` inside the process and
  is never put on a command line or in a log. It needs the `read:packages` permission; if it is
  missing, the message says to run `gh auth refresh -h github.com -s read:packages`.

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
Configuration Manager role then skips what the image already has. VMware remains the default.
Use `--hv virtualbox` to select VirtualBox. It checks the downloaded VMDK and uses
Oracle's signed converter to create a writable VDI for that machine. The conversion temporarily
needs room for a staging copy and the VDI in the machine's storage folder. The machine boots
from the VDI with Secure Boot and a virtual TPM, using its own seed and Guest Additions discs.
The downloaded VMDK stays unchanged and outside the VirtualBox media registry. Set
`MVL_GOLDEN_DIR` to keep downloads on a drive with more room.

The **Exchange image** is the same Windows Server with every Windows update, the Windows features and
runtimes Exchange needs, and the Exchange media. Build it with **Build the Exchange image**, download it with
**Download the Exchange image**, and the wizard offers **From the Exchange image**. A golden image only
shortens the role it was built for.

The build stops at the first failure, or when nothing happens inside the virtual machine for an hour.
The public workflow log shows time, disk growth and fixed status messages. The guest serial log and
last available guest screen are published only inside the encrypted build report.

### Verify a build without publishing

After setting up or refreshing the build repository, run `mvl golden build test --verify-only`
or substitute `configmgr` or `exchange`. In GitHub Actions, run **Golden image**, select the kind
and turn on **Verify locally on the runner without publishing**. The test kind checks the
deterministic sample byte for byte. The Windows builds use a temporary guest setup credential, check
the generated VMDK, and verify the size and SHA-256 after an authenticated local round trip with a
temporary encryption key. The run summary shows the kind, checks, size and SHA-256. The runner deletes
its working files, and this mode publishes no image, report, release or download page update.

## The download page

Every build also updates a public download page on the build repository's GitHub Pages site (its address is
the repository's website link). It shows each image with its date, build time, size, disk SHA-256, key and
every file, and says so when the last build failed. It has no logs and no personal wording. Successful
builds are also a normal GitHub release holding the encrypted parts, for downloading by hand: put every
file in one folder and choose **Open downloaded files** on the Media page (`mvl golden open <kind> --from
<folder>`). The app checks every part and the finished disk exactly as it does for its own download.

## The build report

Every publication build, failed ones included, can leave a full report encrypted to the same key: the details, a timeline
of every step on the runner and inside the machine, every log in full with search, every problem found in
the logs, and the last guest screen when one was captured. The producer removes the temporary setup
credential and its encoded answer-file values from the logs before writing the report. Under
**Build reports** on the Media page:

- **Host the report here** uses the local Docker Engine to serve a new neutral report from a read-only
  container on `127.0.0.1` only. The app verifies the local URL before showing it. It requires Docker
  Engine 28.3.3 or later for [loopback port isolation](https://docs.docker.com/engine/network/port-publishing/#setting-the-default-bind-address-for-containers), including the [28.3.3 firewall reload fix](https://docs.docker.com/engine/release-notes/28/#2833).
  Authenticated HTTPS LAN hosting is unavailable through this command.
- **Open the desktop report** opens new and historical decrypted reports in the private viewer.
  The first open can fetch the pinned desktop runtime if it is missing. Historical bundles that may
  contain embedded wording remain available through this viewer.
- **Download the newest report** only downloads and decrypts it.

From the command line: `mvl golden report <kind> get | host | stop | desktop | status`.

### Personal wording

Use `mvl golden words --from <file>` to save a validated local wording file for the private desktop
viewer. The file must be UTF-8 JSON, under 2 MB, with 1 to 1,024 entries. The saved copy is protected
for your Windows account. The viewer applies wording when it opens, after decryption. Downloaded
HTML, container reports, public pages, logs and workflow inputs retain their original wording.
Use `mvl golden words --clear` to restore the original wording on the next private desktop open.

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
| Configuration Manager role on that machine | Proven on 2026-12-01: installed at the first try in 32.5 minutes through the app; a new sub machine then joined and got its client by itself |
| Hosted Configuration Manager verification | [Run 46842883701](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883701) on December 2 prepared Windows Server, checked the generated VMDK and authenticated an encryption round trip. The restored disk was 20,023,279,616 bytes with SHA-256 `0799399d5d3bf0506db143244f9f6a740424b3e8d457d771fa1247d7f4acb5ed`. |
| Hosted Exchange verification | [Run 46842883771](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883771) passed the same checks on December 2. The restored disk was 33,937,227,776 bytes with SHA-256 `4e60531e3da74f52d5bfa82766416f4712743e67c52f57048084f16b53212e44`. |
| Download page, release and report | Proven on 2026-12-01 with the test image: encrypted release, live download page, decrypted report and desktop launch. That run used the earlier hosting route. Live verification of the current loopback host and private wording viewer is pending. |

Both December 2 verification runs used [the same builder revision](https://github.com/DingDingChae/mvl-golden-images/commit/e2dd5a8d32e86f9102196925de7ac7d26918c079). They skipped the release and website jobs and removed the verification files. The earlier published Configuration Manager disk used for the local VirtualBox trial was a separate 19,723,845,632-byte file. Its 15 authenticated parts restored the digest recorded in [its release](https://github.com/DingDingChae/mvl-golden-images/releases/tag/golden-configmgr-46777622522). See the domain lab article for installed-role and member verification.

## Suggested articles

- [Build a Windows domain lab](domain-lab.md)
- [Lab machines](lab-machines.md)
