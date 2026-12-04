# 用你嘅編輯器打開

用 Visual Studio Code 或者你揀嘅其他編輯器，打開 state root、runs 資料夾或者一張收據。

狀態：**進行中**。三個桌面 app 都有；文件網站冇。Manager 打開 state root、runs 同收據；建置 app 打開佢儲存咗嘅建置記錄；文件閱讀器打開你睇緊嗰篇文章嘅 Markdown 原始檔。

## 佢做啲咩

主程序會偵測已安裝嘅編輯器，Visual Studio Code 優先（PATH 上嘅 `code`、個人安裝、全機安裝、Insiders，或者你加入嘅便攜版），同埋記住你揀嗰個。資料夾會喺 VS Code 以工作區根目錄打開。程式用參數陣列啟動，永遠唔會用 shell 字串，而且只會用喺 manager 擁有嘅資料夾入面嘅路徑，或者你喺系統對話框揀嘅路徑。冇安裝 VS Code 嘅話會講明，同埋提供下載頁面；佢永遠唔會打開你冇要求嘅其他編輯器。收據卡嘅右鍵選單會有 **Open in VS Code**。

## 喺邊度

Manager 嘅 **Tools → External editor**。

## 喺建置同文件 app

建置 app 會將每次執行嘅輸出儲存做記錄檔（保留最新 20 個，每個最多 32 MB），放喺佢自己資料夾嘅 `build-logs`。Start 旁邊嘅「用 VS Code 打開記錄」、記錄嘅右鍵選單、指令面板同「工具 → 外部編輯器 → 建置記錄」都可以打開最新或者最近嘅記錄。頁面唔會傳路徑，只會問主程序攞記錄清單。

文件閱讀器喺「複製做 Markdown」同「匯出」旁邊加咗「用 VS Code 打開原始檔」，文章嘅右鍵選單都有同樣動作。頁面只傳文章編號；主程序只接受呢個版本附帶嘅文章，喺 app 搵到嘅原始碼 checkout 入面搵檔案，或者解壓同一個 commit 嘅內嵌原始碼（第一次可能要解壓）。冇 checkout 就照直講，唔會打開其他嘢。

## 未做嘅嘢

- 除咗 state root、runs 同收據，其他證據資料夾同匯出檔仲未有打開動作。
- 建置 app 同文件 app 嘅交接只係喺頁面用模擬主程序通道，同埋用記錄同文章原始檔檢查嘅單元測試檢查過，未喺真正行緊嘅 Electron app 度檢查。
- 未喺打包版本度檢查過。

## 點樣檢查過

睇過 `companion/src/shared/editor-ipc.js` 同 `companion/renderer/shared/tools/guidance-editor.js` 嘅原始碼，同 `tests/guidance.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [有快速鍵嘅右鍵選單](context-menus.md)
- [全新主機建置收據](fresh-build-receipts.md)
- [所有功能同佢哋嘅狀態](README.md)
