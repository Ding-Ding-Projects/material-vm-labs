# 型別產生器同 JSON 編輯器

由 JSON 範例產生有型別嘅模型，同埋用樹狀、文字或者表格編輯 JSON。兩樣都喺呢部機度運行。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。

## 佢做啲咩

- **Type generator**：解析一個或者多個 JSON 範例，推斷出一個合併咗嘅結構，再寫出 TypeScript、C#、Python、Go、Rust、Java、Kotlin、Swift 或 JSON Schema 型別。頁面開得到 worker 就喺 worker 度做，唔得就喺介面執行緒度做，同埋會講明。佢係喺呢個 repository 寫嘅，冇用 quicktype 函式庫。
- **JSON editor**：同一份文件，有 Tree、Code、Split 同 Table 四種檢視，有標籤嘅復原同重做、regex 尋找、JSONPath 查詢列、結構驗證，同埋可以交俾型別產生器。解析器會保留鍵嘅次序，報告準確嘅錯誤位置，有嚴格同寬鬆兩種模式。

## 喺邊度

每個桌面 app 嘅 **Tools → Type generator** 同 **Tools → JSON editor**。

## 未做嘅嘢

用 JSON Schema、TypeScript 同 GraphQL 做*輸入*，喺來源選擇器入面列做仲未整。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/dev-tools-typegen.js` 同 `dev-tools-studio.js` 嘅原始碼，同 `tests/dev-tools.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [Base64 工具同檔案轉換器](data-tools.md)
- [所有功能同佢哋嘅狀態](README.md)
