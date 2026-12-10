# API 運行機

喺 Material VM Labs 入面整、send、寫 script、測試、成批行同埋 mock HTTP API request，Postman 嘅
collection 同 environment 原封不動咁開得返。唔使帳戶、唔使裝 Postman，亦唔使任何網上服務。

狀態：**進行中**。做好咗乜、未做乜，列喺呢篇文最尾。

## 示範 collection

API 運行機一開就有 **Material VM Labs**，即係 app 自己嘅 collection：app 提供或者會用嘅所有 HTTP
API（佢下載嘅 GitHub release、私人 repository 嘅 runner endpoint、呢部電腦上面嘅 Ollama、Home
Assistant 設定來源、Minecraft 下載連結同白名單批核頁）。每個 request 都有測試同 example response，
所以 runner、mock server 同 snippet 產生器即刻用得。

佢跟 app 一齊出，app 更新嗰陣會一齊更新，所以係唯讀嘅。你可以改同 send 入面嘅 request 試吓；
**整一個副本** 會俾你一個可以改、更新永遠唔會掂到嘅副本。**加入示範 environment** 會加佢嘅變數；send
之前填好標咗秘密嘅值（GitHub token、Home Assistant token）。Example response 顯示每個回覆文件上嘅
格式，唔係錄落嚟嘅真回覆。

呢個 collection 喺 repository 嘅 `collections/material-vm-labs.postman_collection.json`，由
`node scripts/build-postman-collection.mjs` 寫出嚟。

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

## Code snippet 產生器

產生器可以將一個 request、一個 folder 或者成個 collection 變做 cURL、PowerShell、JavaScript fetch、
Node.js、Python requests、C# HttpClient、Go、Java HttpClient、Kotlin OkHttp、Swift URLSession、
PHP cURL 或 Ruby Net::HTTP 嘅 code。

- **保留變數**：request 用變數嘅地方寫 `{{name}}`，唔寫佢而家個值。要簽名嘅認證（Digest、
  OAuth 1.0、Hawk、AWS、EdgeGrid、JWT）需要真值，所以嗰啲 request 會講明。
- 秘密值永遠寫做佢嘅變數名。
- **註解**：每個 request 嘅 code 上面寫佢嘅 folder 路徑，並列出未定義嘅變數。
- Folder 或 collection 會變做一個 script。JavaScript、Node.js、C#、Java、Kotlin 同 Swift 入面每個
  request 放喺自己嘅 block，名唔會撞；Go 每個 request 要一個程式。

## 喺即用即棄 container 或 SSH 主機上面行

Collection 或 folder 可以唔喺 app 入面行：

- **呢部電腦嘅 container。** App 要用嗰陣先由 `node:22.23.5-alpine` 整一個細 image，入面有同一個
  engine 同 runner，將 base image 嘅 digest 寫入 log，喺 container 入面行個 collection（冇加任何
  capability、`no-new-privileges`、1 GB 記憶體、256 個 process、停咗就刪），之後清走個 image。
  **保留 image** 會留低俾下次用；engine 冇改就會再用。**全部清走** 會刪晒 app 標咗
  `material-vm-labs.api-runner` 嘅 container 同 image。要 Docker Desktop 或 Docker 服務開咗先得。
- **SSH 主機。** 用 `ssh` 同 `scp` 連去嘅 Linux 或 macOS 主機，用你自己嘅 key，開咗 `BatchMode` 同
  嚴格 known-hosts 檢查（未喺 `known_hosts` 嘅主機會被拒絕）。主機有 Docker 就喺嗰度整同一個
  image；冇就將 runner 抄去一個臨時 folder，用主機嘅 Node.js 22 或以上行。之後會刪走臨時 folder、
  container，同埋嗰次整嘅 image。儲低嘅主機只記 `user@host`、port 同 identity 檔嘅路徑。

秘密環境值經標準輸入交俾 runner，永遠唔會寫入檔案或者參數。每個檢查、整、抄、行同清走嘅步驟都會
寫有時間嘅行入 log 檔，喺 app 入面即時顯示，跟住嗰次運行保存（可以開、儲存、喺 folder 顯示），
秘密值會遮住。清走嗰陣會講清楚刪咗乜、點解有嘢留低。每一步都可以取消。

## Mock server、WebSocket 同 server-sent events

Mock server 只喺 127.0.0.1 用 collection 儲低嘅 example response 回覆。路徑入面嘅 `:name` 同
`{{name}}` 部分當萬用字元，`x-mock-response-name` header 可以按名揀 example。每次有人打嚟都有記錄。

WebSocket 同 server-sent events 嘅 session 會顯示一條收發訊息嘅時間線。

## HTTP/2、gRPC 同 MQTT

- **HTTP/2**：喺設定揀做所有 request 用，或者淨係一個 request 用；TLS 上面嘅 h2 同明文嘅 h2c 都得。
  Response 會講係邊個版本回覆。`mvl api run --http2` 一樣。
- **gRPC**：喺 gRPC 分頁 import 服務嘅 `.proto` 檔，揀一個方法，用一個預先填好所有欄位嘅 JSON
  訊息呼叫。Unary、server streaming、client streaming 同雙向方法都用得；Header 當 metadata send；
  答覆會顯示 gRPC 狀態、每條訊息同 trailer。Server reflection、其他 `.proto` 檔嘅 import（包括
  Google 嘅 well-known types）同壓縮咗嘅訊息仲未做，會講明。
- **MQTT 3.1.1**：用 client id、用戶名同密碼連去 `mqtt://` 或 `mqtts://`，用 `+` 同 `#` 篩選訂閱，
  用 QoS 0 或 1 同 retain 發佈。QoS 2 同 MQTT 5 屬性仲未做。

## 喺文件網站上

網站嘅 **Tools → API running machine** 係同一個工具喺你嘅瀏覽器入面行：同一個 engine、collection、
environment、變數、認證、`pm` script 同測試、collection runner、import、export 同 code snippet，同埋
示範 collection。你嘅嘢留喺呢個瀏覽器嘅儲存入面，秘密值都係（網頁冇憑證儲存）。Script 喺一個隱藏、
受限制嘅 frame 入面行，上唔到網，亦讀唔到呢版嘅儲存。

網頁有桌面 app 冇嘅限制，網站會喺用到嘅地方講明：

- 由第二個網站嚟嘅答覆，要嗰個網站容許（CORS）先會顯示；永遠唔會 send cookie，亦唔可以設定
  `User-Agent` 同 `Cookie` 之類嘅 header。
- 連線時間、Digest、OAuth 2.0 authorization-code、gRPC、MQTT、mock server、container 同 SSH 主機
  運行要用桌面 app。WebSocket 同 server-sent events 用得（唔可以加自訂 header）。

## 仲未做嘅

- 三個桌面 app 入面嘅畫面（工具 → 開發者工具）做好咗，亦喺瀏覽器配替身 bridge 檢查過；仲未喺 Windows
  打包版本上檢查。
- gRPC server reflection、MQTT QoS 2 同 MQTT 5，同埋 Socket.IO：顯示做未能用，講明原因。
- 畫面入面嘅 client certificate、proxy 設定、capture proxy、排程運行同比較兩次運行。
- Container 同 SSH 主機運行仲未喺真嘅 Docker engine 或 SSH 主機上試過；測試用替身檢查佢哋送出嘅
  每一個命令。
- 喺真正 Windows 主機嘅打包版本上檢查：未做。
