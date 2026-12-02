# 手機大細嘅 PDF 版

成套文件整成一個 PDF，每頁係手機大細，仲有可以撳嘅目錄。

狀態：**已推出**。

## 佢做啲咩

`node scripts/build-docs-pdf.mjs` 會將文件文章排版成 `material-vm-labs-docs.pdf`。目錄連到每篇英文文章同每份已審閱嘅粵語譯文，兩個語言版本亦可以互相跳轉。文章插圖會嵌入檔案，離線都睇到。每次正式發佈都會附上呢份 PDF。

## 點樣用

喺最新嘅 release 下載，或者先行 `node scripts/build-site.mjs` 再行 `node scripts/build-docs-pdf.mjs` 自己建置。

## 點樣檢查過

建置工具會檢查列印版面入面嘅插圖同內部連結，全部通過先取代上一份 PDF。測試亦會核對兩個語言版本嘅提醒文章有冇嵌入原圖。驗證發佈時會打開實際可下載嘅 PDF，核對頁面尺寸同每篇文章嘅目錄目的地。

## 建議文章

- [App 入面嘅離線文件](offline-documentation.md)
- [連結預覽](link-previews.md)
- [所有功能同佢哋嘅狀態](README.md)
