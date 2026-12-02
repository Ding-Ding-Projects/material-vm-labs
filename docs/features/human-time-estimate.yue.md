# 行數同人手工作量估算

發佈記錄會列出項目嘅行數，同埋估計一個人親手重寫產品程式碼需要幾耐。README 引用咗第 31 版同一次發佈嘅行數同估算。
[第 31 版發佈記錄](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00031-build.31)

## 點樣計算

發佈流程會計一次指定程式碼版本嘅行數，並將結果儲存做 JSON。行數表同工作量估算都讀取同一份結果。
估算用產品嘅原始碼、測試同標記語言嘅非空白行數，邊個寫都照計。文件同其他檔案可以列喺行數表，
但唔會加落估算。設計參考同自動產生嘅檔案分開計，唔入產品總數。依賴套件同建置輸出都唔計。

模型假設較快／較慢嘅速度分別係每鐘頭 40／20 行原始碼、80／40 行測試同 120／60 行標記語言，
包括撰寫、覆核同驗證。每類行數除以所用嘅速度，再分別加總得出範圍兩端。每個工作星期當 40 個鐘，
冇再乘任何系數。發佈流程所用時間就另外實際量度。

## 重做發佈估算

切換去發佈記錄所列嘅完整程式碼版本，喺 PowerShell 執行以下指令。行數表同估算都用 JSON
記錄入面嘅程式碼版本同分類行數。

```powershell
node scripts/count-lines.mjs --json | Set-Content -Encoding utf8 lines.json
node scripts/count-lines.mjs --from-json lines.json
node scripts/human-time-estimate.mjs lines.json
```

重做第 31 版估算要用嗰個版本嘅指令。當時標記語言行數有計設計畫板，而家就只計產品嘅標記語言，
所以兩個估算涵蓋嘅工作唔同。

## 建議文章

- [README 版面同社群檔案](readme-and-community-files.md)
- [建置入口](build-entry-points.md)
- [所有功能同佢哋嘅狀態](README.md)
