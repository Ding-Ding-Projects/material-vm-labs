# Changelog

## 0.1.0 (unreleased)

First public release of Material VM Labs.

- `mvl` command line and keyboard TUI for throwaway Windows 11, Ubuntu 24.04 and Debian 13 lab
  machines on VMware Workstation (first) or VirtualBox (fallback); Windows Server 2025 media can be
  inspected, and creating Server machines is still in preview.
- Windows domain lab (in progress): a guided Windows Server 2025 domain controller, a machine tree
  with joined Windows 11 sub machines, domain users and passwords, and one-click Exchange Server and
  Configuration Manager roles.
- Unattended installs from official Microsoft evaluation media with hash verification, guest tools and
  a clean baseline snapshot.
- Fresh-host build receipts (`mvl build`), installer tests (`mvl install`), screenshots, Remote Desktop,
  SSH, shared folders and network modes with an automatic NAT fallback.
- Self-hosted GitHub Actions runner hosting for private repositories.
- Material 3 companions: the manager, the documentation reader and the build GUI.
- Optional personal-vocabulary JSON: load your own wording file to rename terms in the apps and site.

## 0.1.0-build00031-build.31 (2026-12-01)

### Release source

- Merge the Configuration Manager role fixes. Published source: [f82c09787201c1207cf848c3938f57f4e756b8db](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/f82c09787201c1207cf848c3938f57f4e756b8db).

## 0.1.0-build00030-build.30 (2026-11-30)

### Release source

- Merge the Windows domain lab (unfinished). Published source: [fe7942f4c76a1438377cbe0e4003ff315af8b47c](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/fe7942f4c76a1438377cbe0e4003ff315af8b47c).

## 0.1.0-build00029-build.29 (2026-11-25)

### Release source

- Calm down the Machines page: one header, one action bar per card. Published source: [5eb23f8b0262859143abd410c293f1e7301339df](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/5eb23f8b0262859143abd410c293f1e7301339df).

## 0.1.0-build00028-build.28 (2026-11-25)

### Release source

- Stop failing media on size alone and add virtual disk quick pack. Published source: [a2a80705fe9d8a6c9334c5d80db1201a854d3fa6](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/a2a80705fe9d8a6c9334c5d80db1201a854d3fa6).

## 0.1.0-build00027-build.27 (2026-11-25)

### Release source

- Add the calm manager design canvas. Published source: [f17e25b4258f18623186d8ba82e120dccc317e97](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/f17e25b4258f18623186d8ba82e120dccc317e97).

## 0.1.0-build00026-build.26 (2026-11-25)

### Release source

- Record VirtualBox creation and a clean-desktop install check. Published source: [ecc2a22a3f44ba074c09f482e53956eee59a7719](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/ecc2a22a3f44ba074c09f482e53956eee59a7719).

## 0.1.0-build00025-build.25 (2026-11-25)

### Release source

- Find VBoxControl where Guest Additions 7.x install it. Published source: [73e2ac82d570484daad708f311c69747a43eace8](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/73e2ac82d570484daad708f311c69747a43eace8).

## 0.1.0-build00024-build.24 (2026-11-25)

### Release source

- Record a Windows 11 lab machine created and started from the manager. Published source: [ba6cc17b3831af185d9f4420e520f4c7fb77ff40](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/ba6cc17b3831af185d9f4420e520f4c7fb77ff40).

## 0.1.0-build00023-build.23 (2026-11-25)

### Release source

- Explain sandboxed ISO paths and refresh media state after a check. Published source: [f4da2c9f81f0bafefcbd73b2eb3e761c08e0df72](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/f4da2c9f81f0bafefcbd73b2eb3e761c08e0df72).

## 0.1.0-build00022-build.22 (2026-11-25)

### Release source

- Open the manager after the installer finishes. Published source: [16d65791c4c901288a259965bfccdedb1a7b2313](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/16d65791c4c901288a259965bfccdedb1a7b2313).

## 0.1.0-build00021-build.21 (2026-11-21)

### Release source

- Record the Cantonese feature articles in the handoff. Published source: [45fdc930d1664743532762d2de9675df0fc4442c](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/45fdc930d1664743532762d2de9675df0fc4442c).

## 0.1.0-build00020-build.20 (2026-11-21)

### Release source

- Show when the source was committed in the apps' version line. Published source: [973a2758c6566e021f27272632c28a42c1f3af78](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/973a2758c6566e021f27272632c28a42c1f3af78).

## 0.1.0-build00019-build.19 (2026-11-21)

### Release source

- Record the verified release and site deployment in the handoff. Published source: [4d9100a48a22af0dbf2b5894a808906c376b60db](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/4d9100a48a22af0dbf2b5894a808906c376b60db).

## 0.1.0-build00018-build.18 (2026-11-21)

### Release source

- Refer to the recovery branch by its tip commit in the handoff. Published source: [9cad6c78ee65e897f93473ddef0752ac293733ae](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/9cad6c78ee65e897f93473ddef0752ac293733ae).

## 0.1.0-build00016-build.16 (2026-11-21)

### Release source

- Give every PowerShell script a UTF-8 byte order mark. Published source: [0deb6fe18e6c535943016d7d84494fc0c7ec1d50](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/0deb6fe18e6c535943016d7d84494fc0c7ec1d50).

## 0.1.0-build00015-build.15 (2026-11-20)

### Release source

- Keep PATH intact after the dependency fetch. Published source: [e05c3a4a7ffe3124fbb9790ccb05066ca1939eec](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/e05c3a4a7ffe3124fbb9790ccb05066ca1939eec).

## 0.1.0-build.12 (2026-11-20)

### Release source

- Add the type generator, JSON editor and live activity charts. Published source: [60f23955cc4e00e8cd099c563f43c816f770e6ae](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/60f23955cc4e00e8cd099c563f43c816f770e6ae).

## 0.1.0-build.11 (2026-11-20)

### Release source

- Add a Tools surface that every companion shares. Published source: [ed27824bed1c44bdef7207130e3a9e5089b0b849](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/ed27824bed1c44bdef7207130e3a9e5089b0b849).

## 0.1.0-build.5 (2026-11-20)

### Release source

- Check only .js and .mjs files in the build's parse step. Published source: [b4ce2a000c151c404a1ddb75f717cc26af5cbd63](https://github.com/Ding-Ding-Projects/material-vm-labs/commit/b4ce2a000c151c404a1ddb75f717cc26af5cbd63).
