# API running machine

Build, send, script, test, run and mock HTTP API requests inside Material VM Labs, with Postman
collections and environments opening unchanged. Nothing needs an account, a Postman install or an
online service.

Status: **In progress**. What is built and what is not is listed at the end of this article.

## The example collection

The API running machine opens with **Material VM Labs**, the app's own collection: every HTTP API the
app serves or calls (the GitHub releases it downloads, the runner endpoints for private
repositories, Ollama on this computer, Home Assistant settings sources, the Minecraft download links
and the whitelist approval page). Each request has tests and an example response, so the runner, the
mock server and the snippet generator work on it at once.

It ships with the app and is refreshed when the app updates, so it is read-only. You can change and
send its requests to try them; **Make a copy** gives you an editable copy that updates never touch.
**Add the example environment** adds its variables; fill in the ones marked secret (a GitHub token,
a Home Assistant token) before sending. The example responses show the documented shape of each
answer; they are not recordings.

The collection lives in the repository at `collections/material-vm-labs.postman_collection.json`
and is written by `node scripts/build-postman-collection.mjs`.

## Collections, folders and variables

Collections are kept in the Postman collection v2.1 format, so an export from Postman opens here and
an export from here opens in Postman. Folders pass their authorization and scripts down to the
requests inside them.

Variables are written as `{{name}}` and are looked up in this order, the same as Postman: local
(set by a script), data file row, environment, collection, globals. Dynamic variables such as
`{{$guid}}`, `{{$timestamp}}`, `{{$isoTimestamp}}` and `{{$randomInt}}` are filled in when the
request is sent. A name that is not defined stays as it is and the response says which ones were
missing.

An environment value can be marked secret. Secret values are sealed with the operating system's
credential store; the screen only shows whether one is set, exported environments leave them out,
and code snippets show the variable name instead of the value.

## Authorization

Inherit, none, API key (header or query), Bearer, Basic, Digest (answers the server's challenge,
MD5 and SHA-256), OAuth 1.0 (HMAC-SHA1, HMAC-SHA256, PLAINTEXT), OAuth 2.0 (client credentials,
password, refresh token, and authorization code with or without PKCE through your browser and a
one-time listener on 127.0.0.1), Hawk, AWS Signature version 4, Akamai EdgeGrid and JWT Bearer
(HS256, HS384, HS512). OAuth 2.0 tokens are sealed the same way as secret values.

NTLM and Atlassian ASAP, and JWT with RS or ES keys, are not built yet: choosing one stops the send
with that reason instead of sending something wrong.

## Scripts and tests

Pre-request and test scripts at collection, folder and request level use a Postman-compatible `pm`
object: `pm.environment`, `pm.collectionVariables`, `pm.globals`, `pm.variables`,
`pm.iterationData`, `pm.request`, `pm.response`, `pm.cookies`, `pm.test`, `pm.expect` (the Chai
assertions people use, including `jsonSchema`), `pm.sendRequest`, `pm.execution.skipRequest` and
`pm.execution.setNextRequest`, plus the older `postman.setNextRequest` and `tests["name"]` forms.

Scripts run in a separate process under the Node.js permission model: they cannot read or write
files, start programs or start workers, and `require` is not available. A collection's scripts run
only after you choose to trust that collection, because an imported file can contain any code.

## Collection runner and the command line

The runner runs a collection or one folder for a number of iterations, with a CSV or JSON data file
(one row per iteration), a delay between requests and an option to stop at the first failure. It
shows each request and test as it finishes and keeps the cookies between requests. Results export as
JSON, JUnit XML and HTML.

The same runner is a command with Newman's options and exit codes, for build pipelines:

```
mvl api run tests\lab.postman_collection.json -e tests\local.postman_environment.json -d rows.csv -r cli,junit --reporter-junit-export results.xml
```

It exits with 0 when every request and test passed and 1 when something failed. `--bail`,
`--folder`, `-n`, `--delay-request`, `--timeout-request`, `-k`, `--env-var`, `--global-var`,
`--export-environment`, `--suppress-exit-code` and `--no-scripts` work as in Newman.

## Import, export and code

Import Postman collections (v2.0 and v2.1), Postman environments, OpenAPI 3 and Swagger 2 (JSON),
HAR files, Insomnia exports and cURL commands. Anything that could not be read is listed by name.
Export Postman v2.1 collections and environments, OpenAPI 3 and Markdown documentation.

## Code snippet generator

The generator turns one request, a folder or a whole collection into code in cURL, PowerShell,
JavaScript fetch, Node.js, Python requests, C# HttpClient, Go, Java HttpClient, Kotlin OkHttp, Swift
URLSession, PHP cURL or Ruby Net::HTTP.

- **Keep variables** writes `{{name}}` where the request uses a variable, instead of its current
  value. Signed authorization (Digest, OAuth 1.0, Hawk, AWS, EdgeGrid, JWT) needs real values, so
  those requests say so instead.
- Secret values are always written as their variable name.
- **Comments** puts the folder path of each request above its code, and lists variables that are
  not defined.
- A folder or collection becomes one script. In JavaScript, Node.js, C#, Java, Kotlin and Swift each
  request sits in its own block so the names do not clash; Go needs one program per request.

## Running in a disposable container or on an SSH host

A collection or folder can run away from the app:

- **Container on this computer.** The app builds a small image on demand from `node:22.23.5-alpine`
  with the same engine and runner, writes the base image's digest to the log, runs the collection in
  a container (no added capabilities, `no-new-privileges`, 1 GB memory, 256 processes, removed when
  it stops), and disposes of the image afterwards. **Keep image** keeps it for the next run; an
  unchanged engine reuses it. **Dispose of everything** removes every container and image the app
  labelled `material-vm-labs.api-runner`. It needs Docker Desktop or the Docker service running.
- **SSH host.** A Linux or macOS host reached with `ssh` and `scp`, using your own keys, with
  `BatchMode` and strict known-hosts checking (a host not already in `known_hosts` is refused). When
  the host has Docker, the same image is built there; otherwise the runner is copied to a temporary
  folder and run with the host's Node.js 22 or newer. The temporary folder, the container and the
  image the run built are removed afterwards. Saved hosts keep only `user@host`, the port and the
  path of an identity file.

Secret environment values reach the runner on standard input, never in a file or an argument.
Every check, build, copy, run and disposal writes timestamped lines to a log file that streams in
the app, stays with the run (open it, save it, show it in its folder) and has secret values masked.
Disposal says exactly what it removed and why anything stayed. Each step can be cancelled.

## Mock server, WebSocket and server-sent events

A mock server answers from a collection's saved example responses on 127.0.0.1 only. The path
matches with `:name` and `{{name}}` parts as wildcards, and an `x-mock-response-name` header picks
an example by name. Every hit is logged.

WebSocket and server-sent events sessions show a timeline of sent and received messages.

## HTTP/2, gRPC and MQTT

- **HTTP/2**: choose it for every request in Settings, or for one request; h2 over TLS and h2c in the
  clear. The response says which version answered. `mvl api run --http2` does the same.
- **gRPC**: import the service's `.proto` file in the gRPC tab, pick a method, and invoke it with a
  JSON message that starts with every field. Unary, server-streaming, client-streaming and
  bidirectional methods work; Headers go as metadata; the answer shows the gRPC status, every
  message and the trailers. Server reflection, imports of other `.proto` files (including Google's
  well-known types) and compressed messages are not built yet and say so.
- **MQTT 3.1.1**: connect to `mqtt://` or `mqtts://` with a client id, user name and password,
  subscribe with `+` and `#` filters, and publish at QoS 0 or 1 with retain. QoS 2 and MQTT 5
  properties are not built yet.

## On the documentation site

**Tools → API running machine** on the site is the same tool running in your browser: the same
engine, collections, environments, variables, authorization, `pm` scripts and tests, collection
runner, imports, exports and code snippets, and the example collection. Your work stays in this
browser's storage, secret values included (there is no credential store in a web page). Scripts run
in a hidden sandboxed frame that cannot reach the network or this page's storage.

A web page has limits the desktop app does not, and the site says so where they apply:

- An answer from another site shows only when that site allows it (CORS); cookies are never sent,
  and headers such as `User-Agent` and `Cookie` cannot be set.
- Connection timings, Digest, the OAuth 2.0 authorization-code grant, gRPC, MQTT, the mock server,
  container and SSH host runs need the desktop app. WebSocket and server-sent events work (without
  custom headers).

## What is not built yet

- The screen is built in all three desktop apps (Tools, Developer tools) and checked in a browser
  with a stand-in bridge; it has not been checked in a packaged build on Windows.
- gRPC server reflection, MQTT QoS 2 and MQTT 5, and Socket.IO: shown as unavailable with their
  reasons.
- Client certificates in the screen, a proxy setting, a capture proxy, scheduled runs and
  comparing two runs.
- Container and SSH host runs have not been run against a real Docker engine or SSH host yet; the
  tests check every command they send with a stand-in.
- Checked on a real Windows host in a packaged build: not yet.
