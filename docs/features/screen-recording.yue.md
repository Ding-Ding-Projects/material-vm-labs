# 螢幕錄影

每個建好嘅 app 都有一段真實運行嘅短片，commit 入 repository，喺 README 度顯示。

狀態：**未錄**。

## 佢做啲咩

`node scripts/record-app.mjs --exe <建好嘅 app> --app manager` 會開一個 `build.bat /s` 整出嚟嘅便攜 app，經 127.0.0.1 上面嘅本機 DevTools 埠連過去，用 DevTools 螢幕投射錄低個 app 自己嘅頁面，跟住一條固定路線行：開 app、逐個分頁行一次、用指令面板，再做完一件事。佢永遠唔會錄成個螢幕，ffmpeg 亦都淨係攞到錄落嘅畫格，唔會攞到任何螢幕裝置。結果係一段細細嘅 WebM（每秒 10 格、最闊 960 px、少過 8 MB），放喺 `docs/images/recordings/`，附一張收據寫低 commit、app 同錄影嘅 SHA-256，同埋錄影方法。

`node scripts/record-app.mjs --plan` 會印出每個 app 錄嘅路線。喺隱藏桌面度錄，咁個視窗就唔會喺見到嘅桌面度出現。

## 狀態同仲有咩未做

腳本已經寫好，佢嘅檢查喺 `node --test` 入面行，但未試過對住真嘅建置行：要有一部有建好嘅 app 同 ffmpeg 嘅 Windows 桌面。暫時未 commit 任何錄影，所以 README 冇嘢可以顯示。介面一改，就要重新錄過。

## 建議文章

- [全新主機建置收據](fresh-build-receipts.md)
- [版面探測矩陣](layout-probe.md)
- [功能同狀態](README.md)
