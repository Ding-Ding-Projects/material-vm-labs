# 更新紀錄檢視器

隨附嘅 `CHANGELOG.md` 入面每個版本，連日期、代號、分類同改動，可以用文字同日期搜尋。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有呢個檢視器。

## 佢做啲咩

佢由建置隨附嘅文件讀 `CHANGELOG.md`，所以永遠同佢所屬嘅版本一致。每個版本有日期同 release 代號嘅話就會顯示；項目入面寫咗嘅 commit SHA 會變成一條短連結。文字或 regex 搜尋同日期範圍可以一齊用，冇結果嘅時候會講係乜嘢篩走咗。篩選咗嘅內容可以複製，或者匯出做 HTML、Markdown、純文字或 JSON。冇日期、代號或 commit 嘅版本會講明。

## 喺邊度

每個桌面 app 嘅 **Tools → Changelog**，同 manager 嘅指令面板。

## 未做嘅嘢

- `CHANGELOG.md` 而家得一部分，**0.1.0 (unreleased)**，所以檢視器只會顯示一個冇日期、冇代號嘅版本。
- 文件網站將 `CHANGELOG.md` 當普通頁面顯示，冇搜尋或者日期篩選。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/manager-p1-changelog.js` 嘅原始碼，同 `tests/manager-p1.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [App 入面嘅離線文件](offline-documentation.md)
- [所有功能同佢哋嘅狀態](README.md)
