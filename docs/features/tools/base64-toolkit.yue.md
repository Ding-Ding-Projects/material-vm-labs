# 本機編碼同解碼 Base64

喺「工具 → 資料工具 → Base64」選文字、檔案或者資料網址，再揀接收方預期嘅變體。

## 點樣試

用安全樣本編碼再解碼，逐 byte 比對結果。解碼失敗時，檢查字母表、填充同來源多餘字元。

## 限制同驗證

Base64 係一種表示方法，攞到輸出嘅人可以解碼。唔好將密碼或者私人檔案放入會複製或分享嘅範例。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/data-tools-base64.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/data-tools-ipc.test.mjs)

## 相關文章

- [處理檔案同本機服務](README.md)
- [轉換本機檔案](file-converter.md)
