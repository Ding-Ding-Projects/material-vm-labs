# 寫擴充功能

擴充功能可以喺唔改 manager 嘅情況下，幫 Material VM Labs manager 加一個動作。佢可以總結一張全新建置收據、喺你開機之前檢查部機嘅名，或者檢查一部機係咪準備好用。你可以用任何語言寫：manager 會當佢係一個獨立程式運行，同佢用一行 JSON 入、一行 JSON 出咁溝通。

呢頁講資料夾、manifest、權限、協定、限制，同埋一個示範例子。[範例](https://github.com/Ding-Ding-Projects/material-vm-labs/tree/main/docs/extensions/samples/)係完整嘅擴充功能，你可以直接抄。

## 擴充功能係乜

擴充功能係一個資料夾，入面有兩樣嘢：

- `extension.json`，即係 manifest：擴充功能係邊個、佢掛喺邊度、佢嘅動作同權限。
- 一個程式：Node.js 腳本、Python 腳本、PowerShell 腳本或者 `.exe`。

Manager 永遠唔會將擴充功能嘅程式碼載入自己入面。你執行一個動作嗰陣，佢會開個程式，寫一行請求去程式嘅標準輸入，再讀程式嘅標準輸出，直到收到一行答覆。壞咗或者卡住嘅擴充功能搞唔冧 manager：時間一到就會停咗佢。

## 擴充功能放喺邊

擴充功能放喺 manager app-data 資料夾入面嘅 `extensions` 資料夾，通常係 `%APPDATA%\Material VM Labs\extensions`。每個擴充功能都有一個用佢 `id` 命名嘅資料夾。

建置 app 同文件 app 喺佢哋自己嘅 **Tools**（工具）入面都有同一個 Extensions（擴充功能）管理器，用佢哋自己 app-data 資料夾入面嘅擴充功能資料夾，所以每個 app 嘅選擇同同意都係分開嘅。今日每個掛鈎都係處理收據同機器，而淨係 manager 讀到呢啲，所以喺嗰兩個 app 你可以加、允許、熄同移除擴充功能，而動作嘅 **Run**（執行）會叫你去 manager 執行，唔會估佢睇唔到嘅資料。

喺 manager 打開 **Tools**（工具），再撳 **Extensions**（擴充功能）（或者撳 `Ctrl+Shift+F` 再打 *Extensions*）：

- **Add from a folder**（由資料夾加入）會檢查完 manifest 之後，將你揀嘅資料夾抄入擴充功能資料夾。如果已經裝咗同一個 id 嘅擴充功能，佢會先問過你先取代。
- **Open the extensions folder**（打開擴充功能資料夾）會喺 File Explorer 打開佢。
- **Reload**（重新載入）會喺你用手改完嘢之後再讀一次個資料夾。
- **總開關**會一次過熄晒所有擴充功能。

## Manifest

```json
{
  "manifestVersion": 1,
  "id": "receipt-to-pr-comment",
  "name": "Receipt to pull-request comment",
  "version": "1.0.0",
  "apiVersion": 1,
  "description": "Writes a short pull-request comment from a fresh-build receipt.",
  "author": "You",
  "runtime": "node",
  "main": "main.js",
  "hooks": ["receipt"],
  "actions": [
    { "id": "comment", "title": "Write a pull-request comment", "hook": "receipt" }
  ],
  "permissions": ["receive:receipt", "answer:report"],
  "timeoutSeconds": 5
}
```

| 欄位 | 必需 | 意思 |
| --- | --- | --- |
| `manifestVersion` | 係 | 永遠係 `1`。 |
| `id` | 係 | 2 至 48 個細楷字母、數字或者連字號。一定要同資料夾名一樣。 |
| `name` | 係 | Manager 顯示嘅名，最多 60 個字元。 |
| `version` | 係 | `major.minor.patch`，例如 `1.2.0`。新版本會再問你攞權限。 |
| `apiVersion` | 係 | 擴充功能講嘅協定版本。呢個 manager 講 `1`；數字大過呢個會被拒絕，並話你知要用較新嘅 manager。 |
| `description` | 係 | 一至兩句，最多 400 個字元。 |
| `author` | 唔係 | 最多 80 個字元。 |
| `runtime` | 係 | `node`、`python`、`powershell` 或者 `executable`（見下面）。 |
| `main` | 係 | 程式檔，相對於擴充功能資料夾，用正斜線。佢唔可以走出個資料夾。 |
| `hooks` | 係 | 擴充功能掛入去嘅地方（見下面），一至三個。 |
| `actions` | 係 | 一至十個動作。每個都有 `id`、`title`、佢喺邊個 `hook` 運行，同一個可選嘅 `description`。 |
| `permissions` | 係 | 擴充功能可以收到同答覆啲咩（見下面）。 |
| `timeoutSeconds` | 唔係 | 每次運行最多可以用幾耐，1 至 30 秒。預設係 10。 |

任何其他欄位都會被拒絕，咁打錯字就會被捉到，唔會俾人無聲無色咁忽略。

## 掛鈎

| 掛鈎 | 喺邊度出現 | 擴充功能收到嘅輸入 |
| --- | --- | --- |
| `receipt` | 收據頁每張收據上面嘅一個掣，同埋 Extensions 工具入面有收據揀選器嘅 Run | `input.receipt` |
| `machine-plan` | 開機表單上面嘅 **Check with extensions**（用擴充功能檢查） | `input.plan` |
| `machine` | Extensions 工具入面有機器揀選器嘅 Run | `input.machine` |

配對掛鈎唔使任何成本：你撳掣嗰陣程式先會開始。

`input.receipt` 有 `kind`、`runId`、`verdict`、`repository`、`commit`、`hostMinutes`、`finishedUtc`、`entrypoints`（每個都有 `name`、`result`、`exitCode`）、`dependencies`（`tools`、`programs`、`choco` 套件、`folders` 同 `megabytes` 嘅數目）同 `machine`（`name`、`project`、`hypervisor`、`memoryMB`、`cpus`、`network`、`guestOs`）。佢永遠唔會有檔案路徑。

`input.plan` 有 `name`、`project`、`os`、`hypervisor`、`memoryMB`、`cpus`、`network`、`guestUser`、`usesDefaultSignIn`（true 或者 false）、`forWhom` 同 `requireTpm`。佢永遠唔會有密碼，淨係話你知係咪用緊預設密碼。

`input.machine` 有 `name`、`project`、`os`、`hypervisor`、`power`、`status` 同 `runners`，擴充功能有 `receive:machine-address` 權限嘅話仲會有 `ip`。

## 權限

| 權限 | 容許啲咩 |
| --- | --- |
| `receive:receipt` | 收到收據摘要。`receipt` 掛鈎需要。 |
| `receive:machine-plan` | 收到開機表單嘅選擇。`machine-plan` 掛鈎需要。 |
| `receive:machine` | 收到一部現有機器嘅資料。`machine` 掛鈎需要。 |
| `receive:machine-address` | 仲會收到部機嘅 IP 地址。只可以同 `receive:machine` 一齊用。 |
| `answer:report` | 用一份報告答覆，會以 render 好嘅 Markdown 顯示。 |
| `answer:checks` | 用一列標咗通過、警告或者失敗嘅檢查答覆。 |

Manager 喺兩邊都會執行權限：佢淨係交出權限涵蓋嘅欄位，亦會拒絕任何包含擴充功能無權答覆嘅內容嘅答覆。

### 同意

新擴充功能會保持熄咗，直到你允許佢要求嘅權限，一個唔多一個唔少。提示會用淺白字眼列出嚟。擴充功能嘅版本或者權限一變，佢會自己再熄咗，提示會顯示乜嘢係新嘅、乜嘢之前已經允許咗，同乜嘢已經唔再要求。你決定之前乜都唔會行。

### 永遠唔會交出嘅嘢

客機密碼、runner 登記 token、憑證、金鑰同你嘅個人詞彙檔永遠唔會交出。輸入係由一張允許欄位清單砌出嚟，送出之前會再移除睇落似秘密嘅名同值。程式開始嗰陣嘅環境亦都係最少嘅：你嘅 `PATH`、臨時資料夾同幾個 `MVL_EXTENSION_*` 變數，但係冇 manager 其他嘅環境變數，所以 `GH_TOKEN` 呢類 token 去唔到佢度。

### 執行唔到嘅嘢

擴充功能始終係一個以你身份運行嘅程式。佢讀得到你讀得到嘅任何檔案，亦好似其他程式咁用到網絡。權限限制嘅係 Material VM Labs 交出啲咩同接收返啲咩；佢哋唔係沙盒。淨係加你信任嘅擴充功能。

## 協定

Manager 會寫一行去標準輸入，然後閂咗佢：

```json
{"protocol":"mvl-extension/1","type":"run","apiVersion":1,"extension":{"id":"receipt-to-pr-comment","version":"1.0.0"},"action":"comment","hook":"receipt","input":{"receipt":{"repository":"octo-org/my-app","commit":"4f1c2ab9d0e7","verdict":"passed","entrypoints":[{"name":"build","result":"passed","exitCode":0}]}},"limits":{"timeoutMs":5000,"maxAnswerBytes":65536,"maxReportChars":32000,"maxChecks":50}}
```

擴充功能會寫幾行去標準輸出，每行都係一個完整嘅 JSON 物件，跟住一個換行：

- 任何數量嘅日誌行，manager 會喺結果底下顯示：`{"type":"log","message":"Reading the receipt"}`
- 剛好一行答覆，之後 manager 就唔再讀：

```json
{"type":"answer","summary":"Comment ready","report":"**Fresh-host build passed** for `4f1c2ab9d0e7`."}
```

或者，有 `answer:checks` 嘅話：

```json
{"type":"answer","summary":"1 problem to fix","checks":[{"status":"fail","title":"Name format","detail":"Use letters, digits and dashes."}]}
```

答覆可以有 `summary`（最多 200 個字元）、`report`（Markdown，最多 32,000 個字元）同 `checks`（最多 50 個，每個都有 `status`，值係 `pass`、`warn` 或者 `fail`，一個最多 120 個字元嘅 `title`，同一個可選、最多 1,000 個字元嘅 `detail`）。報告會 render 埋標題、清單、表格、程式碼、連結同 emoji 短碼，例如 `:white_check_mark:`。原始 HTML 會當文字顯示，乜都唔會行，連結淨係喺你撳嗰陣先會喺瀏覽器打開。

其他嘢，例如除錯輸出，就寫去標準錯誤。運行失敗嗰陣會顯示出嚟。

## 限制

| 限制 | 數值 |
| --- | --- |
| 每次運行嘅時間 | manifest 嘅 `timeoutSeconds`，預設 10 秒，最多 30 秒。時間一到程式就會停。 |
| 一行輸出 | 64 KB |
| 全部輸出 | 256 KB |
| 保留嘅標準錯誤 | 16 KB |
| 報告 | 32,000 個字元 |
| 檢查 | 50 |
| 由磁碟加入嘅資料夾 | 20 MB 同 500 個檔案；捷徑連結會跳過 |

每個失敗都會講明係邊個擴充功能同出咗咩事，例如 *Sample did not answer within 5 seconds and was stopped*（Sample 喺 5 秒內冇答覆，已經停咗）或者 *Sample gave an answer the manager refused: the answer contains checks, but the extension was not allowed answer:checks*（Sample 俾咗一個 manager 拒絕嘅答覆：答覆有檢查，但擴充功能冇 answer:checks 權限）。

## Runtime

| `runtime` | 點樣開始 |
| --- | --- |
| `node` | 用 Material VM Labs 內置嘅 Node.js，所以一定用得。 |
| `powershell` | 用 Windows PowerShell（`powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File main.ps1`），每部 Windows 電腦都有。 |
| `python` | Windows 用 `py -3`，否則用 `python3`。冇裝 Python 嘅話，運行結果會講明。 |
| `executable` | 直接行 `main`。喺 Windows 一定要係 `.exe`。 |

程式會喺佢自己嘅資料夾開始，中間冇 shell。

## 內置擴充功能

Manager 附帶兩個擴充功能，標住 **Built in**（內置）：

- **Receipt summary**（收據摘要）會將一張收據變成一份可以直接貼落 pull request 嘅 Markdown 摘要。
- **Machine name policy**（機名規則）會喺開機表單檢查新機嘅名同選項：名嘅格式、Windows 網絡名嘅 15 字元限制、Windows 保留嘅名、項目標籤，同埋用預設登入嘅 bridged 網絡。

佢哋同其他擴充功能一樣要你允許。Manager 淨係喺你未改過佢哋嗰陣先會更新佢哋；你一改咗其中一個，佢就會標做 **Modified**（已修改），唔再理佢。你可以移除佢哋，**Restore built-in extensions**（還原內置擴充功能）會攞返佢哋返嚟。

## 示範例子

呢度由零開始整 [receipt-to-pr-comment](https://github.com/Ding-Ding-Projects/material-vm-labs/tree/main/docs/extensions/samples/receipt-to-pr-comment/) 範例。

1. 喺任何地方開一個叫 `receipt-to-pr-comment` 嘅資料夾，例如喺你嘅桌面。
2. 將上面嘅 manifest 以 `extension.json` 儲喺入面。
3. 將呢段以 `main.js` 儲喺同一個資料夾：

   ```js
   let raw = '';
   process.stdin.on('data', (chunk) => { raw += chunk; });
   process.stdin.on('end', () => {
     const r = JSON.parse(raw.split('\n')[0]).input.receipt;
     const report = `**Fresh-host build ${r.verdict}** for \`${r.commit}\`.`;
     process.stdout.write(JSON.stringify({ type: 'answer', summary: 'Comment ready', report }) + '\n');
   });
   ```

4. 加入之前先用手試吓。喺嗰個資料夾開一個終端機：

   ```bat
   echo {"type":"run","action":"comment","hook":"receipt","input":{"receipt":{"verdict":"passed","commit":"4f1c2ab"}}} | node main.js
   ```

   佢會印出 `{"type":"answer","summary":"Comment ready","report":"**Fresh-host build passed** for `4f1c2ab`."}`。
5. 喺 manager 打開 **Tools**（工具）、**Extensions**（擴充功能）、**Add from a folder**（由資料夾加入），再揀嗰個資料夾。
6. 同意提示會列出 `receive:receipt` 同 `answer:report`。揀 **Allow and turn on**（允許並開啟）。
7. 打開 **Receipts**（收據）。而家每張收據都有一個 **Write a pull-request comment**（寫 pull request 留言）掣。撳佢就會見到 render 好嘅留言。

如果有嘢唔啱，Extensions 工具會顯示拒絕原因同準確嘅欄位，例如 *The receipt hook needs the receive:receipt permission*（receipt 掛鈎需要 receive:receipt 權限）。

## 範例

| 範例 | 語言 | 掛鈎 | 示範啲咩 |
| --- | --- | --- | --- |
| [receipt-to-pr-comment](https://github.com/Ding-Ding-Projects/material-vm-labs/tree/main/docs/extensions/samples/receipt-to-pr-comment/) | Node.js | `receipt` | 有表格嘅報告，同埋日誌行 |
| [machine-power-check](https://github.com/Ding-Ding-Projects/material-vm-labs/tree/main/docs/extensions/samples/machine-power-check/) | Python 3 | `machine` | 檢查，同埋可選嘅地址權限 |
| [receipt-gate](https://github.com/Ding-Ding-Projects/material-vm-labs/tree/main/docs/extensions/samples/receipt-gate/) | PowerShell | `receipt` | 當 release 關卡用嘅檢查 |

Repository 嘅測試會用真正嘅程序執行器行晒每個範例，所以佢哋會一直用得。
