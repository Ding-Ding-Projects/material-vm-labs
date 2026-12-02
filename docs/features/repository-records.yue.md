# Roadmap、設計檔同 HTTP API 說明

個項目將佢嘅狀態、設計同介面都放喺 repository 入面，任何人都睇得到。

狀態：**已推出**。

## 佢做啲咩

`ROADMAP.md` 係一張清單，同功能頁上面嘅狀態一一對應。Material 3 設計板放喺 `design/canvases/`。Material VM Labs 冇 HTTP API，所以冇 Postman collection。

## 去邊度搵介面

想自動化實驗室操作，可以參考[命令列指南](../reference/cli.md)。桌面工具經 Electron IPC
呼叫本機處理程式，文件網站就提供靜態檔案。Ollama 工具會呼叫 Ollama 自己嘅本機 API，
而版本檢查同 runner 下載就用 GitHub 嘅服務。呢啲 HTTP 端點由各自嘅服務供應商提供。

[參考索引](../reference/README.md#http-api)記低咗點解 Postman collection 唔適用。
如果 Material VM Labs 日後提供自己嘅 HTTP API，就要再檢視呢項記錄。

## 點樣檢查過

Roadmap 同功能索引會喺改行為嘅同一個改動入面一齊更新。

## 建議文章

- [貢獻者指南同交接筆記](handoff-and-contributor-guide.md)
- [所有功能同佢哋嘅狀態](README.md)
- [README 版面同社群檔案](readme-and-community-files.md)
