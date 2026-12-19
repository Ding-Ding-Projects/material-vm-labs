# GitHub Actions 停用咗：揭曉

GitHub 話某個用戶、機構或者 repository 停用咗 GitHub Actions（通常係 HTTP 422）嘅時候，app 會播一段
越打越快嘅鼓聲，最後一下鑔，然後喺一張玻璃卡上面顯示嗰個帳戶，等你自己收埋先會消失。

狀態：**進行中**。三個桌面 app 已經做好；文件網站未有，亦未喺打包版本對住真正停用咗嘅帳戶試過。

## 張卡

- **帳戶**：repository（`owner/name`）、機構或者你嘅用戶帳戶，由指令或者錯誤入面攞。
- **範圍**：Repository、機構或者用戶帳戶。
- **當時做緊乜**，例如登記 runner 或者跟進黃金映像建置。
- **GitHub 原本嘅訊息**，似 token 或者 Authorization header 嘅嘢顯示之前會換走。秘密同 token 永遠唔會
  去到張卡、記錄或者截圖。
- **打開 Actions 設定**、**複製網址**、工作可以再試嘅時候有 **再試一次**，同埋 **收埋**。張卡永遠唔會自己閂。

只有「Actions 停用咗」嘅回覆先會播。其他 422，例如名已經俾人用咗，照舊係普通錯誤。

## 動畫

減少動畫、低刺激專注模式同閂咗動畫會跳過鼓聲，即刻顯示張卡。Windows 高對比模式會俾張卡一個系統顏色嘅邊框。

## 點樣砌

`companion/renderer/shared/actions-disabled.js` 會喺錯誤通知、失敗工作嘅全畫面通知同錯誤提示入面認出呢個回覆，
所以每個同 GitHub 溝通嘅地方都有。`tests/actions-disabled.test.mjs` 涵蓋每個範圍、普通 422、遮走 token、
動畫，同埋三個 app 嘅接駁。
