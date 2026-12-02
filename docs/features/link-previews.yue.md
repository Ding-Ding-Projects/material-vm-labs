# 連結預覽

有人分享呢個網站嘅連結嗰陣，聊天 app 會顯示一張真正 app 嘅大圖。

狀態：**進行中**。

## 佢做啲咩

`scripts/make-social-preview.mjs` 會用 app 圖示同一張 manager 嘅真實截圖，喺 repository 根目錄整出 `social-preview.png`（1280 x 640）。網站建置會將佢抄去一個包含佢 hash 嘅檔名，檢查副本逐個 byte 一樣，再喺每一頁寫入 Open Graph 同 Twitter 標籤：標題、描述、URL、類型、網站名、一個連埋闊度、高度同替代文字嘅絕對圖片 URL、`summary_large_image`，同埋 `theme-color`。

## 核對已發佈嘅預覽

先執行 `npm run build:site`，再執行 `node --test tests/link-previews.test.mjs`，就可以核對建置出嚟嘅 HTML 同 PNG 副本。
將 `PREVIEW_TEST_LIVE` 設為 `1`，就會逐頁比對已部署嘅預覽標籤，並以匿名方式下載 PNG。
如果要核對另一個部署，建置用嘅 `SITE_URL` 同檢查用嘅 `PREVIEW_TEST_URL` 要設為同一個網址。

2026 年 12 月 1 日核對咗已部署網站嘅全部 48 頁。公開嘅 1280 × 640 PNG 同根目錄檔案逐個 byte 一樣，網站主機嘅 `/robots.txt` 回傳 HTTP 404。

## 設定儲存庫嘅預覽圖

GitHub 顯示儲存庫仲使用緊預設預覽圖。請去儲存庫嘅 **Settings → General → Social preview**，
上載根目錄嘅 `social-preview.png`。呢個上載仲未做，網站同儲存庫嘅預覽係分開設定嘅。

## 建議文章

- [第一個畫面顯示版本同建置時間](version-on-first-screen.md)
- [手機大細嘅 PDF 版](pdf-edition.md)
- [所有功能同佢哋嘅狀態](README.md)
