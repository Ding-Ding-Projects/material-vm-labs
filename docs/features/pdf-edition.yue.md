# 手機大細嘅 PDF 版

可以離線睇文件同內附嘅 Wiki 指南，PDF 版面按手機大細排好。

狀態：**已推出**。

## 佢做啲咩

`node scripts/build-docs-pdf.mjs` 會用文件網站同一套經審閱嘅文件同 Wiki 指南產生 PDF，包括已有嘅廣東話譯本。發佈流程會喺每次正式發佈附上 `material-vm-labs-docs.pdf`。

## 點樣用

喺最新嘅正式發佈下載 PDF，再喺目錄撳文章或者廣東話項目。每篇文章最尾都有連結返目錄。想自己建置，可以喺裝好網站用嘅 Node 套件同 Playwright Chromium 之後執行 `npm run build:pdf`。

## 點樣檢查過

產生 PDF 之前會檢查有冇重複嘅跳轉位置同失效連結。驗證正式發佈嗰陣，打開 PDF 檢查紙張大細，再按原始文章同 Wiki 清單核對目錄同文章連結。

## 建議文章

- [App 入面嘅離線文件](offline-documentation.md)
- [連結預覽](link-previews.md)
- [所有功能同佢哋嘅狀態](README.md)
