# 離線字型

管理程式、組建工具、文件閱讀器、文件網站同 PDF 都會用隨產品提供嘅 Roboto Flex 同 Roboto Mono。
Noto Sans HK 提供香港粵語字形，唔需要網絡連線，亦唔需要喺電腦另外安裝字型。
字型檔案同 SIL 開放字型授權通知一齊隨附。原生客體設定程式會用平台本身嘅字型。

## 核對或更新字型

執行 `node scripts/vendor-fonts.mjs`，可以離線核對完整字型清單、檔案 SHA-256、可變字型資料表、
樣式表宣告同授權。組建文件同打包程式嗰陣會自動做呢項核對。

執行 `node scripts/vendor-fonts.mjs --refresh`，就會按已記錄嘅設計稿下載兩組 Google Fonts 字型，
同埋 Noto Sans HK。指令碼會用新版 Chromium 嘅使用者代理字串，核對所有字型樣式齊全，
並保留字重、字寬同 Unicode 範圍。更新預期數量之前，請先核對來源清單同授權嘅改動。
Noto Sans HK 嘅授權來自 Google Fonts 版本 `3be84ecb1cb6f259e6766badc72d86fcb28f5232`
入面嘅 `ofl/notosanshk/OFL.txt`。

## 檢查實際顯示

喺冇網絡連線嘅情況下開啟組建完成嘅文件。核對拉丁文字有冇用 Roboto Flex、程式碼有冇用齊
Roboto Mono 提供嘅三個字重，以及粵語文字有冇用 Noto Sans HK。可以喺瀏覽器嘅開發者工具揀選
畫面元素，查看實際用咗邊款字型。組建成功本身並唔能夠證明個別字形係用邊款字型顯示。
