# 改 app 名

改桌面 app 顯示俾你睇嘅名，撳一下就可以重設。

狀態：**進行中**。三個桌面 app 已經有；未喺打包版本度檢查過。

## 佢做啲咩

你揀嘅名會取代 app 喺畫面上點稱呼自己：視窗標題、側欄標籤、About、通知同介紹 app 嘅文字。**Reset the app name** 會轉返原本嘅名。資料夾、安裝程式同套件 id、更新來源同其他標記都嚟自一個固定身份，呢個功能永遠唔會改。診斷同當機報告會保留原本嘅名。

## 喺邊度

每個桌面 app 嘅 **Tools → App name**，同 manager 嘅 Settings。排程設定都可以改佢。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/personal-name.js` 嘅原始碼。未做過打包版本測試。

## 建議文章

- [揀標誌](logo-choice.md)
- [所有功能同佢哋嘅狀態](README.md)
