# Create a lab machine for you

A lab machine is set up either **for you** or **for Claude**. The difference decides what is
inside it.

| | For you | For Claude |
| --- | --- | --- |
| Git, Chocolatey, Node.js, GitHub CLI | preinstalled | not installed (a bare fresh host) |
| Codex desktop and CLI | preinstalled | not installed |
| Setup app at first sign-in | yes, with the official sign-ins | never |
| Shared folder with this PC | yes, opened here when ready | no |

A machine created for Claude stays bare on purpose: it exists to prove that `build.bat` and
installers fetch every dependency on a fresh Windows host. It never gets Setup or a sign-in.

## Create one

In the manager: **+ Create a new one**, choose **You** under *Who uses it*. The switches for tools and
the shared folder start on; turn either off if you do not want it.

From a console:

```bat
mvl new proof-4 --for you
```

`--for` defaults to `you` in a console and to `agent` with `--json` (which is how Claude calls
it). `--no-tools`, `--no-share`, `--tools` and `--share` override the defaults. `--no-open` skips
opening the shared folder on this PC when the machine is ready.

## What happens inside the guest

During the unattended install, before the clean baseline is taken, the guest runs
`C:\MaterialVmLabs\guest-tools.ps1`:

1. It waits for the network: `community.chocolatey.org`, `github.com` and `registry.npmjs.org`
   must resolve and answer over HTTPS. It checks again after 5, 10, 20, 30 and then every 60
   seconds, for up to 10 minutes, and Setup shows **Waiting for the network** meanwhile. If the
   network never comes, it still tries each tool so every tool records its own reason.
2. Chocolatey through its official install script over HTTPS.
3. Git, Node.js LTS and the GitHub CLI (`gh`), each through the first route that works:
   Chocolatey, then winget (when it is present and its source answers), then the maker's own
   installer: Git for Windows from its GitHub releases, the Node.js LTS MSI from nodejs.org
   (checked against the release's `SHASUMS256.txt`) and the GitHub CLI MSI from its GitHub releases
   (checked against the release checksums). A downloaded installer runs silently and only when its
   Authenticode signature is **Valid**.
4. The Codex CLI: `npm install -g @openai/codex`. It needs Node.js; if Node.js did not install, it
   shows as **blocked: needs Node.js** rather than as a second failure.
5. The Codex desktop app: `winget install --id 9PLM9XGG6VKS -s msstore`, the route
   OpenAI documents for the Microsoft Store package.

A tool counts as installed when it is found afterwards, on PATH (refreshed from the registry) or in
its install folder (for example `C:\Program Files\Git\cmd`, `C:\Program Files\nodejs` or
`C:\Program Files\GitHub CLI`). Installed but not yet on PATH for the current session is not a
failure.

Each step records its result in `C:\ProgramData\MaterialVmLabs\setup-state.json`. For a tool that
did not install, that is the real reason: what each route did, the exit code and the last
meaningful lines of the install output (shortened, with anything that looks like a credential
removed). The full log is `C:\ProgramData\MaterialVmLabs\guest-tools.log`. Because this all happens
before the baseline, a reset keeps the tools and only forgets sign-ins.

## Setup and sign-in

At your first sign-in the **Material VM Labs Setup** app opens (Start menu, *lab machine
Setup*, opens it again later). It shows each tool's state with an icon (installed, installing,
waiting, waiting for the network, failed or blocked) and, for a tool that did not install, the whole
reason as text you can select and copy. It has two sign-ins:

- **Codex**: opens the desktop app, or a console running `codex login`, which opens the
  official sign-in page in the browser.
- **GitHub**: a console running `gh auth login --web`, which shows a one-time code and opens
  GitHub's device page.

You type your own password on the official pages. Setup never sees, stores, copies or sends a
password or token; it only reads the exit code of `codex login status` and `gh auth status`.

**Closed by accident?** The installs run in their own task (`\MaterialVmLabs\Guest Tools`), not in
Setup. Close Setup mid-install and the install keeps going; open Setup again and it shows a
*Resumed* banner and picks up at the same step. **Retry what did not install** reruns the task:
tools that are already installed are skipped, so it only works on what failed or was blocked.

**Your own wording.** If you applied a personal wording file in the manager (Settings, *Personal
vocabulary*), a Windows machine you create for yourself afterwards gets a copy in its seed, and
Setup uses the same words. It travels only from the manager to that machine's seed on the
command's standard input; it is not written to logs or to the machine's record, and School mode
stops it being sent. With no wording file applied, nothing changes. The machine folder's
`seed.iso` holds the seed, like it holds the answer file.

**Look.** Setup uses the soft glass look of the other apps: translucent panels over a dark colour
field, Lagoon cyan. On Windows 11 22H2 or later the window also gets the system acrylic backdrop.
The colour field only drifts when Windows animations are on.

## The shared folder

| Side | Path |
| --- | --- |
| This PC | `<MVL_HOME>\shared\<name>` |
| VMware guest | `\\vmware-host\Shared Folders\<name>` |
| VirtualBox guest | `\\VBOXSVR\<name>` |

The guest gets a *Shared with host* shortcut on the desktop. `mvl share <name>` (or the
**Shared folder** button in the manager) opens it on this PC. Scrapping the machine keeps the
folder and its files.
