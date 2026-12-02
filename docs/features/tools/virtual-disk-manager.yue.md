# 管理本機虛擬磁碟

開虛擬磁碟管理器揀支援操作。試用時用可丟棄嘅磁碟，或者為快速打包揀新輸出。

## 點樣試

確認之前睇清楚所選目標同原生執行方式。打包後對照紀錄、複製檔嘅雜湊值同來源。

## 限制同驗證

操作可能需要 Windows 元件或者系統管理員權限。唔好用正式磁碟做調整大小或者格式化測試。選擇目標嘅測試唔代表真係打包過磁碟。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/vdisk-core.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/vdisk-selection.test.mjs)

## 相關文章

- [處理檔案同本機服務](README.md)
- [加入驗證器項目](authenticator.md)
