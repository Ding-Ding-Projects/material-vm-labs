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

只有喺詞句表（`companion/renderer/shared/i18n-zh-hk.js`，同埋工具用嘅 `companion/renderer/shared/tools/*-zh-hk.js`）入面嘅文字先會翻譯；其他文字會保持英文。2026 年 12 月 3 日對 `companion/renderer` 做咗一次原始碼掃描，搵到 4,172 句唔同嘅可見文字（文字、`aria-label`、`title` 同 `placeholder`）；當中 2,415 句冇廣東話。今次加咗 2,257 句詞句同 41 條處理有名或者數目嘅句子嘅規則，剩低 176 句：產品名、按鍵名、示範數值，同埋運行時先駁埋一齊嘅句子碎片，當中好多句喺顯示完整句子嗰陣已經由新規則處理。暫時仍然冇自動檢查去確定每句睇到嘅文字都有翻譯；個掃描係一次性腳本，唔係測試。學校模式開住嘅時候，廣東話同雙語會熄咗。

而家每篇文件文章都有廣東話版本（`<name>.yue.md`），如果加咗文章但冇廣東話版本，`tests/docs-cantonese-twins.test.mjs` 會失敗。

## 點樣檢查過

睇過 `companion/renderer/shared/i18n.js` 同網站設定頁嘅原始碼，亦用腳本經真正嘅 `i18n.js` 查詢核對過新加嘅翻譯。未做過打包版本測試，亦未喺每個視窗嘅畫面度逐句檢查過翻譯。

## 建議文章

- [玩味程度同對話框 emoji](playfulness-and-emoji.md)
- [學校模式](school-mode.md)
- [所有功能同佢哋嘅狀態](README.md)
