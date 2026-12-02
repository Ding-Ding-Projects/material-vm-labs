# 執行破壞性操作前先覆核

跟確認步驟之前睇清楚操作同目標名稱。用唔到指標時，可以用鍵盤路線。

## 點樣試

如果目標或者影響同預期唔同，就取消。可以用測試頁試取消同鍵盤流程，唔需要刪除實驗機。

## 限制同驗證

確認視窗只係核實操作意圖。真正刪資料之前，先睇備份同清楚邊啲操作可以復原。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/superconfirm.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/fixtures/destructive-confirmation.html)

## 相關文章

- [導覽同使用工作區](README.md)
- [監察同復原建置工作](operation-recovery.md)
