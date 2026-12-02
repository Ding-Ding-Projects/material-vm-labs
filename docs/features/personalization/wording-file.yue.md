# 套用本機用字檔

喺設定揀本機 JSON 用字檔，或者拖到支援匯入嘅桌面視窗。

## 點樣試

先試有效檔，再試格式有錯嘅副本。無效匯入應該保留現有用字，清除設定之後就應該還原原文。

## 限制同驗證

使用跟足格式嘅安全樣本。用字檔唔好放憑證，再檢查指令或者路徑有冇保持原文。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/vocab.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/wording-drop.test.mjs)

## 相關文章

- [調校顯示偏好](README.md)
- [調校動畫同減少動態](motion.md)
