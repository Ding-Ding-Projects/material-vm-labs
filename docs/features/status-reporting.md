# Report companion activity to a Status Hub

Open **Status Hub** in the manager, build companion, or offline documentation reader to see the current reporting state. The manager reports the start and result of a lab command. The build companion reports the start and actual result of each build request. The reader opens a session when it starts. The companions continue working when reporting is off or unavailable.

## Configure an owner-managed integration

The launcher can set `MVL_STATUS_HUB_PROVIDER` to the absolute path of a trusted Node module outside the checkout and installation. Protect that directory from writes by untrusted users. The companion loads the module in the trusted main process. An unset variable leaves reporting off.

Export an asynchronous `createClient(options)` from that module. Forward the supplied options to the maintained `createStatusHubClient` factory. Supply the owner's explicit Hub base URL, the enrollment credential loaded through the owner's protected store, the approved validation configuration, the machine label and the permitted checkout inventory. Keep credentials out of the module source, process environment, command line, and renderer. Use the maintained transport adapter or the deployment's supported route. The companion does not implement the Hub protocol itself.

The reporting card distinguishes a saved update from a healthy connection by using the client's successful-write state. When the module is missing, invalid, unreachable, or rejected by the Hub, the card displays that reporting is unavailable. The local operation result remains visible either way.

## Data sent

The integration supplies a random session identifier, fixed companion title, public project identifier, default branch, installed version and generic operation outcomes. It does not forward commands, user parameters, receipts, paths from lab operations, or raw command output. The owner-controlled provider supplies any machine and source inventory according to the deployment's privacy rules.

The public documentation is static and has no write credential. This companion integration does not enroll the public site, guest setup, or the terminal entry points. The fixture tests verify the companion lifecycle without contacting an external service.
