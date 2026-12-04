# Base64 工具同檔案轉換器

兩個本機資料工具：Base64 工具同檔案轉換器。乜都唔會上載。

狀態：**進行中**。三個桌面 app 都有；文件網站兩樣都冇。

## Base64 工具

編碼同解碼文字、檔案同 `data:` URL，有標準、URL 安全同 MIME 分行三種格式，文字編碼同換行方式由你揀。每個結果都會顯示 SHA-256，而且要過咗 SHA-256 來回檢查先會顯示完成。檔案結果可以儲喺來源檔嘅同一個資料夾。本機歷史會保留最近做過嘅嘢，可以復原同重做。

## 檔案轉換器

一個可以搜尋嘅轉換目錄。只有用 app 本身已有嘅嘢、離線都做到嘅轉換器先會開放：用內置解碼器處理圖片、文字同結構化資料、Base64、十六進位同二進位文字、ZIP 同 gzip。每個輸出交俾你之前都會檢查（檔案簽名、解析或者來回檢查），來源檔永遠唔會改。

其他已知嘅轉換都會列做唔用得，同埋講明缺少邊個轉換器，例如 PDF 同 Office 文件（冇隨附 PDF 或 Office 引擎）、音訊同影片（冇隨附 FFmpeg 之類嘅編解碼器）、HEIC、TIFF、輸出 AVIF、動畫 GIF、SVG 轉 PNG、ICO、RAR、7z、TAR、bzip2、xz 同加密 ZIP。

## 喺邊度

每個桌面 app 嘅 **Tools → Base64 toolkit** 同 **Tools → File converter**。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/data-tools-*.js` 嘅原始碼，同 `tests/data-tools.test.mjs` 同 `tests/data-tools-ipc.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [型別產生器同 JSON 編輯器](type-generator.md)
- [所有功能同佢哋嘅狀態](README.md)
