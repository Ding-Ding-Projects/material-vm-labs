# Changelog

## 0.1.0 (unreleased)

First public release of Material VM Labs.

- `mvl` command line and keyboard TUI for throwaway Windows 11, Ubuntu 24.04 and Debian 13 lab
  machines on VMware Workstation (first) or VirtualBox (fallback); Windows Server 2025 media can be
  inspected, and creating Server machines is still in preview.
- Windows domain lab (in progress): a guided Windows Server 2025 domain controller, a machine tree
  with joined Windows 11 sub machines, domain users and passwords, and one-click Exchange Server and
  Configuration Manager roles.
- Setup installs into its own folder. Earlier builds installed into the folder that also holds lab
  machines, media and keys, and the installer deletes that folder on reinstall or uninstall. Update an
  earlier build from inside the app before uninstalling it, and do not run an earlier Setup again.
- A role install continues by itself when the app opens again after this PC restarted, suspended machines
  are woken before their settings change, and a machine that restarts by itself under a step is noticed.
- Golden images: an Exchange image, a public download page, normal releases of the encrypted parts, and a full
  encrypted build report for every build that the app hosts in a container or opens as a desktop app.
- Setup puts the `mvl` command on the user PATH; uninstalling removes it.
- Scheduled settings rules can follow an HTTPS JSON document or a Home Assistant entity. The app's
  main process reads it every minute while the rule's window is open, and a token is sealed with the
  operating system's credential store and never shown again.
- The manager's Runners page converts a private repository's workflows for a lab machine runner:
  preview the copies in a private checkout, then push them or open a pull request after the two-key
  confirmation, with the output streamed and the commit read back.
- Accessibility tools on every screen, in dialogs and on the site: text size, contrast, motion, focus,
  larger targets, read-aloud, keyboard help and reset.
- Action sounds: eight short cues through one path with a switch, a volume slider and Try the sounds.
- The dim sum surprise stays away while a problem is showing, a task is running or an update is
  under way.
- Quick pack can pack on a GitHub-hosted Windows runner instead of this PC, encrypted both ways,
  using Material File Encryptor's engine.
- A local `build-installer.bat` run ends by publishing a normal GitHub release through gh, after
  refusing on uncommitted changes, an unpushed HEAD, an existing tag or missing installer files, and
  reads the release back before showing its link.
- A drop helper beside every folder and file path box: drop one folder or file of the right kind
  to fill the box; anything else is refused with the reason.
- The web app builder in Tools in all three desktop apps and on the site: drag and drop more than 60
  elements, edit every setting per breakpoint, and download a project with its own Dockerfile,
  Compose file and server, or deploy it to Docker on this computer in one click with versions,
  a health check and rollback. Versions compare side by side and restore, each project is a Git
  repository in the desktop apps, and All projects shows live previews.
- Installer Studio in Tools in all three desktop apps: the reference Installer Studio, embedded at a
  pinned version and opened in its own sandboxed window, builds Inno Setup, NSIS, WiX MSI,
  Squirrel.Windows, self-extractor and zip installers from one project, unsigned by default.
- The API running machine engine: Postman v2.0 and v2.1 collections and environments, variables with
  Postman's precedence, API key, Bearer, Basic, Digest, OAuth 1.0, OAuth 2.0, Hawk, AWS Signature v4,
  EdgeGrid and JWT, `pm` scripts in a separate permission-limited process, a collection runner with
  CSV and JSON data, JSON, JUnit and HTML reports, `mvl api run` with Newman's options, imports from
  OpenAPI, Swagger, HAR, Insomnia and cURL, twelve code snippet languages, a mock server on 127.0.0.1,
  and WebSocket and server-sent events sessions. Secret values are sealed by the operating system.
- The API code snippet generator writes a request, folder or collection as one script with variables
  kept or resolved and secrets as variable names. Collections can run in a disposable container or on
  an SSH host, built and disposed of on demand, with a timestamped log file for every step.
- The app's own Postman collection (`collections/`) covers every HTTP API it serves or calls and ships as
  the read-only example collection of the API running machine, with Make a copy.
- The site's Tools page also has settings history, scheduled settings (local rules), the app name and
  the logo.
- The site's Home page offers a direct installer download only for a release whose installer matched
  GitHub's own SHA-256 digest; otherwise it says no verified installer is published and links to the
  releases page.
- The documentation site's Tools page has the API running machine: the same engine in the browser,
  scripts in a sandboxed frame without network access, and the browser's limits named where they apply.
- The API running machine speaks HTTP/2 (per request or for all), gRPC from imported .proto files
  (unary and every streaming kind, status and trailers) and MQTT 3.1.1 (subscribe and publish at QoS 0
  and 1).
- The Ollama tool has a Model Store: every model in the official library and every tag, read page by
  page with a revision and a completeness verdict, exact sizes and published metadata per tag, and a
  fit verdict with its evidence, using graphics memory detected from nvidia-smi, the Windows display
  registry, rocm-smi or Apple silicon. Adding a tag schedules a local pull; nothing is bought.
- Ollama harness profiles start ollama run, aider, OpenCode or a registered program against a local
  model: argument lists only, no shell, a preflight with every blocker and the exact command, and a
  snapshot before every change and launch with rollback when a launch fails.
- The Ollama tool installs Ollama on Windows in six checked steps: the official OllamaSetup.exe from
  Ollama's latest GitHub release runs only when its SHA-256 matches the published digest and its
  signature is Ollama's; it installs per user, starts Ollama and checks its API.
- The type generator reads a JSON Schema, TypeScript declarations or a GraphQL schema as well as
  JSON samples, and writes all nine languages from each; errors give the line and column.
- The documentation reader, the changelog and the settings history fold their search into a round
  Show search button like Receipts and Runners, remember the choice and say when a search is still on.
- Every action that loses work now asks for two keys: stopping a machine, a fresh build that resets
  first and changing the guest password join destroy and reset in the apps; the keyboard TUI asks
  for two keypresses (1, then 2, then Enter) before reset, up, stop, fresh build and destroy; `mvl reset` needs
  `--yes`.
- Creating a lab machine for you no longer stops with "needs the .NET SDK": the .NET 8 SDK installs
  itself per user, without administrator rights, from Microsoft's signed installer (winget and
  Chocolatey are fallbacks), and the guest Setup app is then built.
- Unattended installs from official Microsoft evaluation media with hash verification, guest tools and
  a clean baseline snapshot.
- Fresh-host build receipts (`mvl build`), installer tests (`mvl install`), screenshots, Remote Desktop,
  SSH, shared folders and network modes with an automatic NAT fallback.
- Self-hosted GitHub Actions runner hosting for private repositories. `mvl runner convert` writes a
  `.lab-runner.yml` copy of each workflow with Windows jobs moved to the lab machine runner and missing
  setup actions added, pushes it and can start it; `--install-deps` installs the tools the jobs
  need inside the lab machine. The original workflows are never changed.
- Material 3 companions: the manager, the documentation reader and the build GUI.
- Optional personal-vocabulary JSON: load your own wording file to rename terms in the apps and site.
