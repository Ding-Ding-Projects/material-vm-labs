# 轉換本機檔案

喺「工具 → 資料工具 → 檔案轉換器」揀輸入，睇偵測到嘅格式同可用輸出方式。

## 點樣試

揀新輸出路徑，再睇轉換會唔會遺失資料。某種轉換用唔到時，睇說明了解缺少嘅功能。

## 限制同驗證

保留原檔，用適合嘅程式重新開輸出。如果係 WAV 樣本，放棄原檔之前比較播放長度同聲音。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/data-tools-converter.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/file-converter-audio.test.mjs)

## 相關文章

- [處理檔案同本機服務](README.md)
- [編輯 JSON 同產生類型](json-and-type-studio.md)
