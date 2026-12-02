# 監察同復原建置工作

喺建置配套程式啟動所需建置，跟住睇狀態同輸出。發生錯誤時，記低第一個錯誤同退出碼。

## 點樣試

真係要停止進行中嘅工作先揀取消。遇到問題要再試之前，對照最終狀態同記錄。

## 限制同驗證

分享診斷資料前檢查有冇私人路徑或者憑證。顯示嘅狀態係操作結果，安裝程式本身仍要另外驗證。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/build-panel.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/build-operation-recovery.test.mjs)

## 相關文章

- [導覽同使用工作區](README.md)
- [完成或者繼續首次設定](onboarding.md)
