# 排好版嘅供應商文字

由其他人寫嘅文字，例如擴充功能報告，會喺一個安全嘅檢視入面顯示做排好版嘅 Markdown。

狀態：**進行中**。三個桌面 app 都有載入呢個渲染器，但淨係 manager 嘅擴充功能報告有用到。App 入面仲未會排版 release notes。

## 佢做啲咩

一個共用渲染器會解析一個安全嘅 Markdown 子集（標題、段落、強調、行內同區塊程式碼、有剔格嘅清單、引用、分隔線、簡單表格、連結同 emoji 短碼），淨係用普通 DOM 元件同文字砌出頁面。原始 HTML 會照字面顯示，乜都唔會執行，圖片唔會下載（會顯示做連結），連結要撳咗先會經主程序打開。超過 200,000 字元或者疊多過六層嘅文字會受限制。冇文字會顯示誠實嘅空白狀態。

## 未做嘅嘢

- 更新橫額嘅 **Release notes** 掣會喺 app 外面打開 release 頁面，唔係喺入面排版顯示。
- App 入面仲未有地方顯示 issue、pull request 同 commit 文字。
- 文件網站冇用呢個渲染器。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/guidance-render.js` 嘅原始碼，同 `tests/guidance.test.mjs` 入面嘅解析測試。未做過打包版本測試。

## 建議文章

- [自動更新](automatic-updates.md)
- [編寫擴充功能](../extensions/README.md)
- [所有功能同佢哋嘅狀態](README.md)
