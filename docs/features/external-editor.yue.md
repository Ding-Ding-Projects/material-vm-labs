# 用你嘅編輯器打開

用 Visual Studio Code 或者你揀嘅其他編輯器，打開 state root、runs 資料夾或者一張收據。

狀態：**進行中**。只有 manager 有；文件閱讀器同建置 GUI 冇，文件網站都冇。

## 佢做啲咩

主程序會偵測已安裝嘅編輯器，Visual Studio Code 優先（PATH 上嘅 `code`、個人安裝、全機安裝、Insiders，或者你加入嘅便攜版），同埋記住你揀嗰個。資料夾會喺 VS Code 以工作區根目錄打開。程式用參數陣列啟動，永遠唔會用 shell 字串，而且只會用喺 manager 擁有嘅資料夾入面嘅路徑，或者你喺系統對話框揀嘅路徑。冇安裝 VS Code 嘅話會講明，同埋提供下載頁面；佢永遠唔會打開你冇要求嘅其他編輯器。收據卡嘅右鍵選單會有 **Open in VS Code**。

## 喺邊度

Manager 嘅 **Tools → External editor**。

## 未做嘅嘢

- 除咗 state root、runs 同收據，其他證據資料夾同匯出檔仲未有打開動作。
- 文件閱讀器同建置 GUI 冇呢個功能。
- 未喺打包版本度檢查過。

## 點樣檢查過

睇過 `companion/src/shared/editor-ipc.js` 同 `companion/renderer/shared/tools/guidance-editor.js` 嘅原始碼，同 `tests/guidance.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [有快速鍵嘅右鍵選單](context-menus.md)
- [全新主機建置收據](fresh-build-receipts.md)
- [所有功能同佢哋嘅狀態](README.md)
