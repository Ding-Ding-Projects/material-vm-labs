# Ollama 模型

一個經 Ollama 本機 API 運作嘅本機模型管理工具：安裝狀態、下載、對話、卸載同刪除。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。冇內置 Ollama 安裝程式。

## 佢做啲咩

所有嘢都經主程序去一個固定嘅本機迴環端點；頁面本身永遠唔會上網。工具會講 Ollama 有冇安裝、有冇回應，列出 Ollama 真正報告嘅模型（永遠唔會作），下載模型時串流顯示進度，同模型對話，由記憶體卸載同刪除模型。模型名去到 Ollama 之前會先驗證，仲有一個保守嘅檢查，講模型大概放唔放得入呢部電腦嘅記憶體。

## 喺邊度

每個桌面 app 嘅 **Tools → Ollama models**。

## 未做嘅嘢

- 有引導嘅安裝程式未整。冇 Ollama 嘅時候，**Get Ollama** 會喺瀏覽器打開官方下載頁；裝好之後撳 **Check again**。
- 未喺打包版本度用真正嘅 Ollama 檢查過。

## 點樣檢查過

睇過 `companion/src/shared/ollama-core.js` 同 `companion/renderer/shared/tools/system-suites-ollama.js` 嘅原始碼，同 `tests/system-suites.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [喺桌面 studio 管理 Minecraft 伺服器](minecraft-server-studio.md)
- [所有功能同佢哋嘅狀態](README.md)
