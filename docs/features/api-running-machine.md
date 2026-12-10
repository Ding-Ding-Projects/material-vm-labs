# API running machine

Build, send, script, test, run and mock HTTP API requests inside Material VM Labs, with Postman
collections and environments opening unchanged. Nothing needs an account, a Postman install or an
online service.

Status: **In progress**. What is built and what is not is listed at the end of this article.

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

Code snippets: cURL, PowerShell, JavaScript fetch, Node.js, Python requests, C# HttpClient, Go,
Java HttpClient, Kotlin OkHttp, Swift URLSession, PHP cURL and Ruby Net::HTTP.

## Mock server, WebSocket and server-sent events

A mock server answers from a collection's saved example responses on 127.0.0.1 only. The path
matches with `:name` and `{{name}}` parts as wildcards, and an `x-mock-response-name` header picks
an example by name. Every hit is logged.

WebSocket and server-sent events sessions show a timeline of sent and received messages.

## What is not built yet

- The screen in the apps (the engine, the runner, the command and the main-process side are built
  and tested).
- gRPC, MQTT and Socket.IO: shown as unavailable with their reasons.
- HTTP/2, client certificates in the screen, a proxy setting, a capture proxy, scheduled runs and
  comparing two runs.
- Running in a disposable container image or on an SSH host, with a log file.
- Checked on a real Windows host in a packaged build: not yet.
