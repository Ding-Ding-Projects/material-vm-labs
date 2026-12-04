# 學校模式

一個共用開關，令所有桌面 app 都只用簡單英文，同埋拎走啲玩味嘢，直至用本機 PIN 或者密碼再熄返佢。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。

## 佢做啲咩

學校模式開住嘅時候，廣東話、雙語模式、玩味程度、個人用詞檔同所有點心功能都會當冇安裝咁：佢哋嘅控制項會由頁面拎走，唔只係收埋。開定熄、你幫呢個模式改嘅名，同埋唯一一個解鎖 PIN 或密碼嘅 PBKDF2 雜湊，會儲喺三個 app 共用嘅一份紀錄。佢係一個舒適設定，唔係安全界線，控制項都有講明。

## 喺邊度

每個桌面 app 嘅 **Tools → School mode**、指令面板，同 manager 嘅 Settings。

## 未做嘅嘢

- 未用得 passkey 解鎖：啲 app 係由本機檔案開，冇 WebAuthn relying party 可以登記 passkey。控制項有講明，同埋俾你用 PIN 或密碼。
- 文件網站冇學校模式。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/personal-school.js` 嘅原始碼。`tests/data-locations.test.mjs` 檢查新工作區讀到共用嘅學校模式狀態。未做過打包版本測試。

## 建議文章

- [英文、廣東話同雙語模式](language-modes.md)
- [點心驚喜](dim-sum-surprise.md)
- [所有功能同佢哋嘅狀態](README.md)
