# Status workspace

Open **Status** from the destination catalog or command palette. Start with the latest known build and release for the selected product. Each row shows the operation, state in words, observed time with timezone, source revision and a link to its supporting public record when available. Use the [build view](Build.dc.html) for progress hierarchy and the [reliability article](../07-docs-site/Reliability.dc.html) for the public explanation of evidence. A published release, a successful build and an acknowledged report are separate facts.

## Read public evidence

Render the available reviewed public snapshot when the page opens. **Refresh public evidence** is a deliberate read. Handle an empty snapshot with “No verified build information is available.” Retain the last observation when refresh fails and show its actual age. Allow only reviewed public build, release and source fields and links in the published data. Never derive public text by redacting private session records. The website contains no private session controls, credentials, address defaults, user identities, local paths or reporting endpoint. Opening a page sends no report.

## Report from a configured desktop

Use [Settings](Settings.dc.html) and the [compact settings layout](SettingsPhone.dc.html) for the optional **Private reporting** preference. Default to disconnected. The owner chooses a preconfigured SSH destination, verifies its host identity and explicitly initiates the connection. The native process uses authenticated SSH to invoke the supported client on the server. The client validates and submits the bounded input there; its credentials stay there. The browser and desktop renderer receive display-safe status only. Do not expose a free-form shell, collect SSH passwords into the renderer or fall back to a direct web request.

**Review report** lists the permitted fields and their intended destination in the owner-only desktop view. **Send report** starts one operation. Display an acknowledgement only after the server's accepted record is read back. Handle a lost acknowledgement as an unknown outcome and reconcile before retrying. Disconnect ends the reporting connection without erasing existing evidence.

| State | What the person sees and can do |
| --- | --- |
| Disconnected | “Private reporting is disconnected.” Local work continues. Open Settings to configure or reconnect. |
| Running | Show the operation being observed, its start time and last observation. While sending, display “Sending report”; completion requires a receipt. |
| Acknowledged | “Report acknowledged,” with verified receipt time. The underlying build keeps its independently verified state. |
| Failed | Name the failed operation and a safe actionable cause, such as authentication unavailable. Offer retry after correction; omit raw transport output. |
| Stale | “Last verified” plus the original observation time and its age. Show the reason for lost freshness and a refresh action. Never advance timestamps while offline. |

## Interaction and verification

Use headings for public build evidence and owner-only reporting. At 360 CSS pixels, stack fields with visible labels and keep every action keyboard-reachable with 48 px targets. Translate status verbs, actions and recovery copy in English, Cantonese and bilingual modes. Keep source revisions literal. Announce state transitions once through a polite live region. Refresh preserves focus and selection; reduced motion replaces animation with static status text.

Exercise all five states with synthetic records, including an acknowledged report about a failed build and a stale successful build. Inspect published assets and requests for private fields and unexpected reporting traffic. Verify actual SSH and receipt readback independently before claiming live reporting. This handoff records intended behavior only.
