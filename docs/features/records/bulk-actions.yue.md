# 一次處理多項紀錄

喺有提供嘅畫面開批次操作，揀啱項目。繼續之前睇清楚所選項目同操作。

## 點樣試

完成後逐項睇結果。先確認目前狀態，再重試出錯項目。

## 限制同驗證

先試可逆操作。批次內可以同時有成功同失敗，重試之前保留每項結果。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/manager-p1-bulk.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/bulk-outcomes.test.mjs)

## 相關文章

- [檢查同分享紀錄](README.md)
- [用外部編輯器開紀錄](external-editor.md)
