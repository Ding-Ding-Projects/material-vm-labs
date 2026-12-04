# 版面探測矩陣

有個腳本會用每個支援嘅闊度、縮放、語言同主題，打開每個 app 畫面同文件網站，記低邊度擺唔落。

狀態：**進行中**。

## 佢做啲咩

`node scripts/layout-probe.mjs` 會經 `playwright-core` 用無畫面嘅 Chromium 打開管理器、文件閱讀器同建置 app 嘅畫面，再加建好嘅網站入面三頁（主頁、功能、入門）。每樣都會喺正常闊度（1280 px）同最窄闊度（app 係 390 px，網站係 320 px）、100、125、150 同 200% 縮放、英文、廣東話同雙語、淺色同深色之下量度：總共 288 個組合。

每個組合會記低：

- 頁面有冇闊過個視窗，
- 有冇元素被推出視窗外，而又唔係喺可以捲動嘅地方入面，
- 有冇文字被個框切走而冇省略號（有省略號嘅另外列出），
- 有冇可以撳嘅目標互相重疊，而又唔係一個包住另一個，
- console 同頁面錯誤，同埋截圖嘅 SHA-256。

有啲重疊係故意設計嘅，收據會列出嚟但唔當失敗：一個控制項包喺另一個入面、一個控制項最少 99% 喺另一個入面（例如搜尋欄入面嘅清除掣），同埋喺 app 手機導覽列下面嘅頁面內容。嗰條導覽列標咗 `data-layout-floating`；佢同頁面內容嘅重疊，要探測真係將內容捲離導覽列、再撳得中佢，先會豁免。被所在嘅捲動區完全遮住嘅控制項唔算目標。啲規則寫晒喺 `verification/layout/README.md`。

淨係俾螢幕閱讀器讀嘅文字同收埋喺頁面外面嘅「跳去內容」連結唔算問題。收據會寫去 `verification/layout/layout-probe.json`，摘要喺 `verification/layout/README.md`，綁住整佢哋嗰個 commit。

```sh
node scripts/build-site.mjs
node scripts/layout-probe.mjs --chrome /usr/bin/google-chrome
```

佢要有 Chrome 或者 Chromium：用 `--chrome`、設 `CHROME_PATH`，或者用 `npx playwright-core install chromium` 裝個瀏覽器。佢自己乜都唔會下載。GitHub 寄存嘅 Windows 同 Ubuntu 映像都有 Google Chrome，所以 workflow 可以傳個路徑入去；暫時未有 workflow 行佢。

## 狀態同仲有咩未做

已經 commit 咗嘅收據係真嘅量度結果。全部 144 個 app 組合（管理器、文件閱讀器同建置 app）都過咗；網站 144 個組合入面仲有 51 個未過，要喺網站嘅樣式表度修正（總共 288 個過咗 237 個）。啲 app 係喺 Chromium 入面行，main process 嘅橋接換咗做一律答「用唔到」嘅替身，所以畫面顯示嘅係空白狀態。呢個唔係 release 需要嘅打包 Windows app 檢查：嗰個仲要喺 Windows 上面對住建好嘅 `.exe` 行，每個組合都要留低截圖做證據。

## 建議文章

- [柔和玻璃外觀](soft-glass-look.md)
- [英文、廣東話同雙語模式](language-modes.md)
- [功能同狀態](README.md)
