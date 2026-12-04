# 可以復原嘅設定歷史

一份只會加、唔會改嘅本機設定改動歷史，你可以瀏覽、比較、復原、重做、還原同匯出。

狀態：**進行中**。三個桌面 app 已經有，記錄設定同偏好；文件網站未有。

## 佢做啲咩

佢會記錄主題、主色、減少動畫、動畫設定檔、語言、玩味程度、emoji 開關，同埋有冇載入個人用詞檔（永遠唔記內容）。Manager 會再加預設網絡同 state root。每次真正嘅改動係一個有標籤嘅版本；冇變就唔記。復原、重做同還原本身都會記做新版本，所以歷史只會加長。佢會保留最新 300 個版本，同埋講明刪咗幾多個舊嘅。

面板可以按日期範圍、動作同文字或 regex 篩選。可以匯出（JSON、YAML、TOML、XML、CSV、HTML、Markdown 或純文字）、匯入設定，同幫版本加標籤。刪除選咗嘅版本同清空歷史要用雙鍵確認。指令面板有 **Undo the last settings change** 同 **Redo**。

## 喺邊度

每個桌面 app 嘅 **Tools → Settings history**。

## 未做嘅嘢

- 只記設定同偏好。機器、收據同其他紀錄嘅改動唔會記。
- 歷史儲喺 app 嘅本機儲存，唔係 app 資料旁邊嘅檔案。
- 文件網站冇歷史。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/manager-p1-history.js` 嘅原始碼，同 `tests/manager-p1.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [大量操作](bulk-actions.md)
- [所有功能同佢哋嘅狀態](README.md)
