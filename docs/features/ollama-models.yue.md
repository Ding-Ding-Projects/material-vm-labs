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

## 喺邊度

每個桌面 app 嘅 **Tools → Ollama models**。

## 未做嘅嘢

- 一步步安裝程式淨係俾 Windows 用。
- Model Store、本機 harness 設定檔同 GPU 偵測未整。
- 未喺打包版本度用真正嘅 Ollama 檢查過。

## 點樣檢查過

睇過 `companion/src/shared/ollama-core.js` 同 `companion/renderer/shared/tools/system-suites-ollama.js` 嘅原始碼，同 `tests/system-suites.test.mjs` 同 `tests/ollama-installer.test.mjs` 入面嘅針對性測試（版本、雜湊、轉址同簽署規則，同埋喺瀏覽器用模擬橋接測試卡片安裝、檢查失敗同取消）。未做過打包版本測試，亦未試過真正由 GitHub 安裝。

## 建議文章

- [喺桌面 studio 管理 Minecraft 伺服器](minecraft-server-studio.md)
- [所有功能同佢哋嘅狀態](README.md)
