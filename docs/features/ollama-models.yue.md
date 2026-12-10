# Ollama 模型

一個經 Ollama 本機 API 運作嘅本機模型管理工具：一步步安裝、安裝狀態、下載、對話、卸載同刪除。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。

## 佢做啲咩

所有嘢都經主程序去一個固定嘅本機迴環端點；頁面本身永遠唔會上網。工具會講 Ollama 有冇安裝、有冇回應，列出 Ollama 真正報告嘅模型（永遠唔會作），下載模型時串流顯示進度，同模型對話，由記憶體卸載同刪除模型。模型名去到 Ollama 之前會先驗證，仲有一個保守嘅檢查，講模型大概放唔放得入呢部電腦嘅記憶體。

## 一步步安裝（Windows）

冇 Ollama 嘅時候，狀態卡會分六步幫你裝，每一步做緊嘅時候都會顯示結果，隨時都可以撳 Cancel 停：

1. **Check this PC**（檢查呢部電腦）：Ollama 未裝，而且至少有 4 GB 空位。
2. **Find the latest release on GitHub**（喺 GitHub 搵最新版本）：Ollama 自己嘅最新版本，唔係草稿或者預覽版，同埋佢嘅 `OllamaSetup.exe`。
3. **Download OllamaSetup.exe**（下載）經 HTTPS 由 GitHub 下載，有進度條。如果轉址去咗 GitHub 自己下載主機以外嘅地方，就會停止下載。
4. **Check its SHA-256 and signature**（檢查 SHA-256 同簽署）：SHA-256 一定要同 GitHub 為呢個檔案公佈嘅摘要一樣，Windows 簽署一定要有效而且係 Ollama 嘅。唔係嘅話檔案會刪除，咩都唔會行。冇公佈摘要嘅版本唔會安裝。
5. **Install for you, no administrator**（幫你安裝，唔使管理員）：安裝程式會為你嘅使用者靜靜雞行。
6. **Start Ollama and check its API**（開 Ollama，再檢查佢嘅 API）：`127.0.0.1:11434` 有回應先算做完。

下載咗嘅檔案之後一定會刪除。喺 macOS 同 Linux，**Get Ollama** 會改為開官方下載頁。

## Model Store

**Model Store** 列出 Ollama 官方 library 入面每一個模型同每一個公佈咗嘅 tag。模型列表嚟自
`ollama.com/library`，每個模型嘅 tag 嚟自官方 registry 嘅 tag 列表，每一頁都會讀。頁面會記錄回覆嘅
SHA-256 做版本、時間、讀咗幾多頁，同埋係咪每個模型嘅 tag 都讀到；讀唔到 tag 嘅模型會顯示佢上次核實
嘅 tag 同埋列名。離線嗰陣會保留上次核實嘅目錄，同埋講佢幾舊。

搜尋涵蓋所有模型同 tag，旁邊有 regex 產生器；篩選有已安裝與否、能力同適合程度。**Read every tag's
size and metadata** 會讀每個 tag 嘅 manifest（每一層嘅準確下載大小）同 config（公佈嘅系列、參數數目同
量化）。之後每個 tag 會根據呢啲資料、呢部電腦嘅記憶體、顯示記憶體同剩餘磁碟空間，得到 **Runs well**、
**Runs with limits**、**Unlikely** 或 **Unknown**，並列出背後嘅證據同假設。永遠唔會用模型名嚟估大小。
**Add to batch** 會將個 tag 放入 Pull 批次：呢個購物車只係安排本機下載，永遠唔係購買。

## 顯示硬件

**Hardware and profiles** 顯示用嚟判斷適合程度嘅顯示記憶體：NVIDIA 顯示卡用 `nvidia-smi`，Windows 用
顯示 registry（準確嘅 64 位元大小）或者 `Win32_VideoController`，Linux 上嘅 AMD 用 `rocm-smi`，Apple
silicon 用統一記憶體嘅三分之二（Metal 嘅預設上限）。讀唔到嘅來源會列出。冇偵測到顯示記憶體嘅話，冇
任何判斷會講 Runs well。

## 本機 harness 設定檔

Harness 設定檔會用一個本機模型開另一個程式。呢個係 app 自己嘅啟動器；Ollama 本身開唔到程式。內置
設定檔有喺終端機行 `ollama run`、喺專案 folder 行 aider，同喺 folder 行 OpenCode；**Register a
program** 可以加任何其他程式。

設定檔係一個程式（內置嘅喺 PATH 搵，其他嘅用 Browse 揀）、一列參數（淨係會填 `{model}` 同
`{host}`）、一個用 Browse 揀嘅 folder，同埋名格式固定嘅環境變數。永遠冇 shell、命令字串或者 script
文字；batch 檔同 script 唔可以做設定檔嘅程式，shell 式展開會被拒絕，`PATH` 之類嘅變數唔可以設定。
秘密變數由作業系統封好，喺每個預覽都顯示做點點。

**Check before launch** 會列出每個阻礙（程式唔見咗、模型未裝、folder 唔見咗、秘密未存），同埋準確顯示
會行乜嘢同模型嘅適合程度。冇阻礙先可以 **Launch**，而且程式幾秒之後仲行緊先算開咗。每次改動同每次
啟動之前 app 都會影一個快照；啟動失敗會將設定檔還原到嗰個快照，**Snapshots** 可以還原任何較早嘅狀態。

## 喺邊度

每個桌面 app 嘅 **Tools → Ollama models**。

## 未做嘅嘢

- 一步步安裝程式淨係俾 Windows 用。
- Harness 設定檔未用真嘅 aider 或 OpenCode 試過；測試用替身程式。
- 目錄讀取靠 `ollama.com/library` 嘅版面；如果版面改咗，更新會講頁面冇模型，並保留上次嘅目錄。
- 未喺打包版本度用真正嘅 Ollama 檢查過。

## 點樣檢查過

睇過 `companion/src/shared/ollama-core.js` 同 `companion/renderer/shared/tools/system-suites-ollama.js` 嘅原始碼，同 `tests/system-suites.test.mjs` 同 `tests/ollama-installer.test.mjs` 入面嘅針對性測試（版本、雜湊、轉址同簽署規則，同埋喺瀏覽器用模擬橋接測試卡片安裝、檢查失敗同取消）。未做過打包版本測試，亦未試過真正由 GitHub 安裝。

## 建議文章

- [喺桌面 studio 管理 Minecraft 伺服器](minecraft-server-studio.md)
- [所有功能同佢哋嘅狀態](README.md)
