# Optional owner reporting

The desktop Status tool can submit one reviewed **public** build or release observation to an owner's separately managed receiver. It is disconnected on startup. Opening Settings, enabling the window preference, choosing a destination and previewing a report do not submit an observation. An explicit **Connect** checks the pinned SSH destination and receiver readiness. **Send report** checks the operation journal and submits the reviewed record at most once. **Check receipt** sends an operation identifier. The public documentation website has no reporting connection.

## Windows destination provisioning

A system administrator provisions the existing Microsoft OpenSSH client at `C:\Windows\System32\OpenSSH\ssh.exe` and the system-protected directory `C:\Program Files\Material VM Labs Status`. The application never creates these resources or enrolls host keys. Keep this directory and its ancestors under administrative control, with read-only access for the application. Redirected paths and symbolic links are unsupported.

Place `destinations.json` in that directory. Each entry has these four fields. This example uses a reserved, non-routable domain.

```json
[{"id":"team-status","host":"receiver.example.invalid","port":22,"user":"status_owner"}]
```

Beside it, `team-status.known_hosts` contains exactly one independently verified Ed25519 public host-key entry for the alias `mvl-status-team-status`. Obtain the public host key through the owner's trusted administrative channel. Compare the displayed SHA-256 fingerprint before connecting. Each owner uses a dedicated account on the receiver. Authentication uses the configured Windows OpenSSH agent. The application does not load personal key files, SSH configuration or passwords. A missing agent credential, an unknown host key or a changed host key leaves the connection unavailable.

## Server prerequisites and trust boundary

An administrator installs a dedicated SSH subsystem named `material-status-v1` for each authorized owner's non-root service account. The subsystem runs the fixed Node executable and the fixed installed `integrations/status-receiver/receiver.cjs` once for a single request on standard input. Preserve its relative reference to `companion/src/shared/status-report-wire.js`. Both files, the executable, their ancestors and all installed modules must be administrator-owned and unwritable by the service account and other users. The account has no general-purpose command, interactive shell, forwarding or terminal access. Constrain the account's authorized key and SSH server configuration to this receiver only. Never accept client-provided environment variables or enable user-managed startup scripts. Launch Node with a server-managed, sanitized environment, including no Node preload or module-path overrides.

The owner installs the official client separately at `/opt/material-vm-status/client/status-hub-client.mjs`, with its original sibling modules and protected validation resources. The server-managed validation entry resides at `/opt/material-vm-status/private/guard.mjs`. The service's protected environment supplies its own enrollment and loopback service configuration. No client code, credentials, validation resources or service address are distributed by this project. Without those resources the receiver reports **client unavailable**. The receiver runs no heartbeat and makes no automatic submission on startup, connection, shutdown or retry.

Provision `/var/lib/material-vm-status/<numeric-service-uid>` as a directory owned only by that dedicated account with mode 0700 beneath root-managed ancestors. The receiver atomically claims a deterministic operation before the client can submit it. Its journal contains the outcome, bounded receipt identity and receipt timestamp when available. A lost response is reconciled against that owner's journal; an unresolved operation remains unknown.

**Report acknowledged** requires the official client's returned server record to match the newly generated session identity, repository, revision, operation marker and evidence ID, URL, label and state, with a valid service timestamp. The receiver reads the saved outcome back before replying. A successful transport response without this record yields **Report sent. An authoritative receipt is unavailable.** An ambiguous failure remains unknown. The documented client has no independent session-read API. There is no fallback to a direct HTTP request, an administrative API or a shell command.
