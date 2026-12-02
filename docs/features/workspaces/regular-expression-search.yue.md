# 用正規表達式搜尋

喺要調校嘅搜尋欄旁邊開正規表達式工具。先用細樣本試，例如配對 build 同 builder 呢兩個有相同開頭嘅字。

## 點樣試

套用之前睇清楚引擎同旗標。格式有錯時會顯示驗證訊息。開另一個搜尋欄，可以確認佢有自己嘅設定。

## 限制同驗證

唔同引擎嘅表達式行為可以有差別。按照工具顯示嘅支援狀態，亦唔好將敏感內容加落測試或者匯出範例。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/regex-workbench.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/site-regex.test.mjs)

## 相關文章

- [導覽同使用工作區](README.md)
- [開啟情境操作同快捷鍵](context-menu.md)
