# 英文、廣東話同雙語模式

揀英文、香港廣東話，或者兩樣一齊顯示嘅雙語模式。揀咗嘅會儲喺呢部機度。

狀態：**已推出**，喺三個桌面 app 同文件網站都有。仲未喺打包好嘅 Windows 版本度檢查過。

## 佢做啲咩

語言開關會根據一個詞句表，改寫睇到嘅文字同 `aria-label`、`title`、`placeholder` 屬性，之後先出現嘅文字都會跟住改，而且會保留英文原文，所以可以一字不差咁轉返英文。程式碼、指令同輸入欄永遠唔會翻譯。雙語模式入面，長啲嘅句子會自己一行，喺窄視窗都睇得清楚。佢同個人用詞檔可以一齊用。

## 喺邊度

- Manager：**Settings → Language**。
- 文件閱讀器同建置 GUI：設定對話框。
- 文件網站：**Settings → Language**，或者喺指令面板（`Ctrl+Shift+F`）打 *Language*。

## 未做嘅嘢

只有喺詞句表（`companion/renderer/shared/i18n-zh-hk.js`）入面嘅文字先會翻譯；其他文字會保持英文。暫時冇自動檢查去確定每句睇到嘅文字都有翻譯。學校模式開住嘅時候，廣東話同雙語會熄咗。

## 點樣檢查過

睇過 `companion/renderer/shared/i18n.js` 同網站設定頁嘅原始碼。未做過打包版本測試。

## 建議文章

- [玩味程度同對話框 emoji](playfulness-and-emoji.md)
- [學校模式](school-mode.md)
- [所有功能同佢哋嘅狀態](README.md)
