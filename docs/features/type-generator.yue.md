# 型別產生器同 JSON 編輯器

由 JSON 範例、JSON Schema、TypeScript 宣告或者 GraphQL schema 產生有型別嘅模型，同埋用樹狀、文字或者表格編輯 JSON。兩樣都喺呢部機度運行。

狀態：三個桌面 app **已推出**；文件網站未有。

## 佢做啲咩

- **Type generator**：解析一個或者多個 JSON 範例，推斷出一個合併咗嘅結構，再寫出 TypeScript、C#、Python、Go、Rust、Java、Kotlin、Swift 或 JSON Schema 型別。頁面開得到 worker 就喺 worker 度做，唔得就喺介面執行緒度做，同埋會講明。佢係喺呢個 repository 寫嘅，冇用 quicktype 函式庫。
- **有型別嘅來源**：揀 **Source kind**（來源類型），就可以讀 JSON Schema、TypeScript 或者 GraphQL schema，而唔係範例。唔會推斷；會照寫好嘅結構讀，再寫成同樣嗰九種語言。
  - JSON Schema：`type`（包括 `["string", "null"]`）、`properties`、`required`、`items`、`additionalProperties`（map）、`enum`、`const`、`anyOf`、`oneOf`、由物件組成嘅 `allOf`、`format`（date-time、date、time、uuid、uri、email）、`nullable`，同埋指去 `$defs` 或者 `definitions` 嘅本地 `$ref`。指去其他檔案或者 URL 嘅參照會被拒絕，並講明原因。
  - TypeScript：`interface`（包括 `extends`）、物件字面、union 同 intersection 嘅 `type` 別名、`enum`、可選成員、`string | null`、當做 enum 嘅字串字面 union、`T[]`、`Array<T>`、`Record<K, V>`、`Map<K, V>` 同 `Date`。方法會跳過，因為佢哋唔係資料。
  - GraphQL：`type`、`input`、`interface`、`enum`、`union` 同 `scalar`，有 `[T!]!` 清單同 non-null 記號；`String`、`ID`、`Int`、`Float`、`Boolean` 同常見嘅日期、UUID 同 URL scalar。`Query`、`Mutation` 同 `Subscription` 會跳過。
  - 讀唔到嘅來源會喺下面顯示行、欄同原因。每種類型都有 **Use the example**（用個例子）掣，揀咗嘅類型同佢嘅文字會記住。
- **JSON editor**：同一份文件，有 Tree、Code、Split 同 Table 四種檢視，有標籤嘅復原同重做、regex 尋找、JSONPath 查詢列、結構驗證，同埋可以交俾型別產生器。解析器會保留鍵嘅次序，報告準確嘅錯誤位置，有嚴格同寬鬆兩種模式。

## 喺邊度

每個桌面 app 嘅 **Tools → Type generator** 同 **Tools → JSON editor**。

## 未做嘅嘢

一次淨係讀一個有型別嘅來源，同埋 JSON Schema 指去其他檔案或者 URL 嘅參照唔會跟。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/dev-tools-typegen.js` 同 `dev-tools-studio.js` 嘅原始碼，同 `tests/dev-tools.test.mjs` 同 `tests/typegen-sources.test.mjs` 入面嘅針對性測試（每種來源寫成每種語言、有行同欄嘅錯誤，同埋喺瀏覽器入面嘅面板）。未做過打包版本測試。

## 建議文章

- [Base64 工具同檔案轉換器](data-tools.md)
- [所有功能同佢哋嘅狀態](README.md)
