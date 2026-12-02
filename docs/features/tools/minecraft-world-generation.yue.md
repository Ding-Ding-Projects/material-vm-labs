# 檢查 Minecraft 世界區塊位置

喺 Minecraft 工具先確認世界同產生範圍，再執行世界操作。保留一份原世界副本。

## 點樣試

先用細小可丟棄嘅範圍測試。比對儲存結果同指定區域，驗證失敗就保留來源副本。

## 限制同驗證

專門測試驗證區塊位置解析。要依賴輸出之前，喺目標伺服器版本同版本種類真正試產生。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/minecraft-chunk-locations.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/minecraft-chunk-locations.test.js)

## 相關文章

- [處理檔案同本機服務](README.md)
- [管理本機虛擬磁碟](virtual-disk-manager.md)
