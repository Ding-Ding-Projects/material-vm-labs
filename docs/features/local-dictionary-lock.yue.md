# 本機詞典鎖

維護者可以將 `VOCABULARY_SOURCE` 設為工作目錄以外嘅獨立私有詞典檔案。檢查程式喺本機讀取詞典，將 CRLF 轉成 LF，再同詞典旁邊嘅鎖檔核對 SHA-256。`VOCABULARY_LOCK` 可以指定同一目錄入面另一個鎖檔名。

## 設定同更新

- 未設定詞典嘅工作目錄會顯示略過訊息，然後繼續建置。
- 核對私有詞典之後，執行 `node scripts/check-vocabulary.mjs --relock` 去建立或更新外置鎖檔，再執行 `node scripts/check-vocabulary.mjs` 核對結果。
- 每個副本如果未設定 hook 路徑，可以用 `git config --local core.hooksPath .githooks` 啟用專案提供嘅 pre-push hook。如果已有 hook 路徑，保留原設定，喺原本嘅 pre-push hook 加入 `node scripts/check-vocabulary.mjs`。

## 結果

已設定嘅詞典如果搵唔到或讀唔到、鎖檔遺失或過期，又或者鎖檔路徑唔安全，檢查就會停止建置。建置同安裝程式入口、文件網站同 PDF 建置程式，以及配套程式封裝都用同一項檢查。鎖檔吻合代表目前設定嘅詞典同上次核對嘅版本一致。對話用詞要另外核對。

兩個檔案都放喺專案以外。程式唔會顯示檔案內容或者摘要值。
