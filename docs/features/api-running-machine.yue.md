# API 運行機

喺 Material VM Labs 入面整、send、寫 script、測試、成批行同埋 mock HTTP API request，Postman 嘅
collection 同 environment 原封不動咁開得返。唔使帳戶、唔使裝 Postman，亦唔使任何網上服務。

狀態：**進行中**。做好咗乜、未做乜，列喺呢篇文最尾。

## Collection、folder 同變數

Collection 用 Postman collection v2.1 格式儲存，所以喺 Postman export 出嚟嘅檔可以喺度開，喺度
export 嘅亦可以喺 Postman 開。Folder 會將佢嘅認證同 script 傳落入面嘅 request。

變數寫做 `{{name}}`，搵嘅次序同 Postman 一樣：local（script 設定嘅）、data file 嗰一行、
environment、collection、globals。`{{$guid}}`、`{{$timestamp}}`、`{{$isoTimestamp}}`、
`{{$randomInt}}` 呢類動態變數喺 send 嗰陣先填。未定義嘅名會原樣留低，response 會講邊幾個搵唔到。

Environment 入面嘅值可以標做秘密。秘密值用作業系統嘅憑證儲存封好；畫面只會顯示有冇設定，export
出去嘅 environment 唔會包埋佢哋，code snippet 亦只會顯示變數名，唔會顯示個值。

## 認證

Inherit、none、API key（header 或者 query）、Bearer、Basic、Digest（回應伺服器嘅 challenge，MD5
同 SHA-256）、OAuth 1.0（HMAC-SHA1、HMAC-SHA256、PLAINTEXT）、OAuth 2.0（client credentials、
password、refresh token，同埋經你個瀏覽器同 127.0.0.1 一次性 listener 嘅 authorization code，有冇
PKCE 都得）、Hawk、AWS Signature version 4、Akamai EdgeGrid 同 JWT Bearer（HS256、HS384、
HS512）。OAuth 2.0 token 同秘密值一樣咁封好。

NTLM、Atlassian ASAP，同埋用 RS 或者 ES key 嘅 JWT 仲未做：揀咗佢哋會停低唔 send，講明原因，唔會
send 啲錯嘢出去。

## Script 同測試

Collection、folder 同 request 三層嘅 pre-request 同 test script 用一個同 Postman 相容嘅 `pm`
物件：`pm.environment`、`pm.collectionVariables`、`pm.globals`、`pm.variables`、
`pm.iterationData`、`pm.request`、`pm.response`、`pm.cookies`、`pm.test`、`pm.expect`（大家常用嘅
Chai 斷言，包括 `jsonSchema`）、`pm.sendRequest`、`pm.execution.skipRequest` 同
`pm.execution.setNextRequest`，仲有舊式嘅 `postman.setNextRequest` 同 `tests["name"]`。

Script 喺另一個 process 入面行，受 Node.js permission model 限制：唔可以讀寫檔案、開程式或者開
worker，亦冇 `require`。一個 collection 嘅 script 要你揀咗信任嗰個 collection 先會行，因為 import
入嚟嘅檔可以有任何 code。

## Collection runner 同命令列

Runner 可以將成個 collection 或者一個 folder 行若干次，配一個 CSV 或 JSON data file（每次一行）、
request 之間嘅延遲，同埋第一次失敗就停嘅選項。每個 request 同測試一完成就顯示，request 之間保留
cookie。結果可以 export 做 JSON、JUnit XML 同 HTML。

同一個 runner 亦係一個命令，用 Newman 嘅選項同 exit code，俾 build pipeline 用：

```
mvl api run tests\lab.postman_collection.json -e tests\local.postman_environment.json -d rows.csv -r cli,junit --reporter-junit-export results.xml
```

全部 request 同測試都過就 exit 0，有嘢失敗就 exit 1。`--bail`、`--folder`、`-n`、
`--delay-request`、`--timeout-request`、`-k`、`--env-var`、`--global-var`、
`--export-environment`、`--suppress-exit-code` 同 `--no-scripts` 同 Newman 一樣用法。

## Import、export 同 code

Import Postman collection（v2.0 同 v2.1）、Postman environment、OpenAPI 3 同 Swagger 2（JSON）、
HAR 檔、Insomnia export 同 cURL 命令。讀唔到嘅嘢會逐個列名。Export Postman v2.1 collection 同
environment、OpenAPI 3 同 Markdown 文件。

Code snippet：cURL、PowerShell、JavaScript fetch、Node.js、Python requests、C# HttpClient、Go、
Java HttpClient、Kotlin OkHttp、Swift URLSession、PHP cURL 同 Ruby Net::HTTP。

## Mock server、WebSocket 同 server-sent events

Mock server 只喺 127.0.0.1 用 collection 儲低嘅 example response 回覆。路徑入面嘅 `:name` 同
`{{name}}` 部分當萬用字元，`x-mock-response-name` header 可以按名揀 example。每次有人打嚟都有記錄。

WebSocket 同 server-sent events 嘅 session 會顯示一條收發訊息嘅時間線。

## 仲未做嘅

- App 入面嘅畫面（engine、runner、命令同 main process 嗰邊做好咗，亦測試咗）。
- gRPC、MQTT 同 Socket.IO：顯示做未能用，講明原因。
- HTTP/2、畫面入面嘅 client certificate、proxy 設定、capture proxy、排程運行同比較兩次運行。
- 喺即用即棄嘅 container image 或者 SSH 主機上面行，並寫 log 檔。
- 喺真正 Windows 主機嘅打包版本上檢查：未做。
