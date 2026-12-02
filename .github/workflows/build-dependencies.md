# Build workflow dependencies and outputs

The `windows` job in `build.yml` uses this inventory. Run the local test suite separately from the packaging workflow.

| Tool | Required version and source | Preparation |
| --- | --- | --- |
| Windows, `cmd.exe`, Windows PowerShell, and PowerShell Core | Windows runner image and its native shells | The runner starts the PowerShell Core step, which checks for the other shells before checkout. |
| Git for Windows | 2.x, supplied by the Windows runner image | Check the executable and reported version before checkout. |
| .NET SDK | 8.0.428 from Microsoft, acquired by the pinned setup action | Install under the job's temporary directory and check the resolved SDK version. NuGet uses its own job-local cache directory. |
| Node.js and npm | Windows x64 archive pinned by version and SHA-256 in `dependencies.json` | The dependency fetcher verifies the archive before extraction and revalidates the installed tools when the batch entrypoints run again. |
| Site and companion npm packages | `package-lock.json` and `companion/package-lock.json` | The dependency fetcher runs `npm ci` and npm uses a job-local cache. |
| Guest Setup runtime, desktop packaging tools and Squirrel.Windows | Guest Setup project, npm lockfile and packaging configuration | `dotnet publish` and the companion packaging commands acquire their build inputs. |

The job invokes `build.bat /s` and `build-installer.bat /s`. Outside the workflow, these entrypoints still run their local source checks and offline tests by default.

When an earlier step fails, the status receipt records the job result, run and attempt IDs, source revision, operating system and architecture. The upload also picks up any completed portable ZIP, portable executables and Squirrel installer files from the explicit output paths. A missing output or upload failure leaves the original build result intact. The bundle is retained for seven days.

A fresh-runner verification must reach both batch entrypoints with empty dependency directories. The focused local bootstrap check verifies a cold Node.js archive acquisition and reuse in an empty temporary directory. It does not run the hosted job or create a guest VM.
