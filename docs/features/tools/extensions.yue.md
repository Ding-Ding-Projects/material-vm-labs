# 檢查同執行本機擴充功能

喺「工具 → 自訂 → 擴充功能」先睇擴充功能聲明嘅操作，再啟用。

## 點樣試

用隨附範例同可丟棄紀錄試用。停用之後，確認清單已經冇嗰個操作。

## 限制同驗證

本機擴充功能可以收到獲准操作嘅資料。先看原始碼，只授予需要嘅權限。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/extensions-ipc.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/guidance.test.mjs)

## 相關文章

- [處理檔案同本機服務](README.md)
- [本機編碼同解碼 Base64](base64-toolkit.md)
