# Material VM Labs 維基

要揀實驗環境、確認建置結果，或者復原即棄虛擬機，可以睇呢幾篇實務指南。呢度用嘅係已審閱、準備畀獨立 GitHub 維基嘅內容。GitHub 維基仲未發佈。

- [維基首頁](pending/Home.md)：按而家嘅工作階段揀指南。
- [準備即棄實驗環境](pending/Prepare-a-disposable-lab.md)：揀客體同網絡，核實基準狀態。
- [用收據核實建置](pending/Verify-a-build.md)：核對原始碼、環境、結果同驗收條件。
- [工作忙緊或者失敗嘅時候](pending/When-a-job-is-busy-or-fails.md)：睇吓運行緊乜、排隊代替等待，同埋睇明失敗。

維護者可以喺專案簽出目錄執行 `node scripts/build-wiki-bundle.mjs <new-output-directory>`。檢查清單同產生嘅 `wiki/` 目錄。只將 `wiki/` 入面嘅內容放入獨立維基儲存庫。保留已有維基頁面，發佈後用清單核對已儲存檔案。匯出程式唔會連網。
