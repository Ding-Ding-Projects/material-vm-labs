# 調校動畫同減少動態

用程式嘅動態控制調校轉場。如果動畫影響閱讀，可以開啟減少動態。

## 點樣試

改設定前後各開一次面板或者切一次分頁作比較。作業系統嘅減少動態偏好有優先權。

## 限制同驗證

減少動態後檢查鍵盤焦點同狀態文字。判斷完成狀態時唔好淨係靠動畫。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/motion.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/motion-precedence.test.mjs)

## 相關文章

- [調校顯示偏好](README.md)
- [安排偏好設定切換](scheduled-settings.md)
