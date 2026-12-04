# 大量操作

用點擊、Shift 同鍵盤揀好多項目，睇清楚會發生乜嘢，然後逐個執行，每個都有結果。

狀態：**進行中**。Manager 嘅機器同收據有；三個桌面 app 嘅通知同分頁都有；文件網站未有。

## 佢做啲咩

- 揀選支援點擊、Shift 點擊揀範圍、揀顯示緊嘅、揀晒所有、反轉同清除。
- 一條浮動工具列提供動作。執行之前，會列出每個受影響嘅項目；破壞性動作要用雙鍵確認。
- 項目逐個執行，你可以喺做完而家嗰個之後停。結果會列出每個項目，略過咗嘅會講原因，再發一個總結通知。
- Manager 機器卡：Start、Stop、Reset、Destroy 同匯出揀咗嘅。收據：複製 run id、全新建置同匯出。
- 通知中心（三個 app 都有）：用 regex 建構器搜尋、多選、匯出同移除。
- **Close tabs in bulk** 一步過關閉所有符合搜尋嘅分頁。

## 未做嘅嘢

- 安裝媒體、runner 同其他清單仲未可以大量揀選。
- 文件網站冇大量操作。
- 未喺打包版本度檢查過。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/manager-p1-bulk.js` 同 `manager-p1-manager.js` 嘅原始碼，同 `tests/manager-p1.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [可以復原嘅設定歷史](settings-history.md)
- [所有功能同佢哋嘅狀態](README.md)
