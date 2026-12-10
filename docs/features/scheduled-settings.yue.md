# 排程設定

一啲規則，喺你揀嘅星期幾同時間，改主題、語言、主色、動畫、顯示名稱同專注模式。

狀態：三個桌面 app **已推出**，有本機規則、HTTPS API 來源同 Home Assistant 來源。文件網站有本機規則。

## 佢做啲咩

每條規則寫明星期幾、開始同結束時間，同埋要用嘅值。排程嘅值只係臨時蓋過：永遠唔會儲做你嘅基本設定；冇規則生效嘅時候，基本設定即刻返嚟。規則重疊嘅時候，優先次序跟 `companion/renderer/shared/tools/personal-core.js` 入面定義同測試過嘅規則。時間跟呢部電腦嘅時區。

## 外部來源

一條規則亦可以跟住呢部電腦以外嘅嘢。揀 **Value comes from**（數值來源）：

- **HTTPS API：佢話 active 嗰陣先生效。** 一份 JSON 文件嘅地址，例如 `{"active": true}`。淨係 HTTPS，可以加 bearer token。
- **Home Assistant 實體：佢開住嗰陣先生效。** Home Assistant 地址、實體 id（例如 `input_boolean.focus_time`）同一個長期存取 token。實體嘅狀態係 on、home、open、true、playing 或者 active 就當係開住。喺呢個網絡入面嘅 Home Assistant（localhost、`.local`、`.lan`、`.home.arpa` 或者私人地址）可以用 http；其他地方一定要用 https。

來源由 app 嘅主程序讀，永遠唔係頁面讀：最多 64 KB，8 秒內，規則時段開咗嗰陣每分鐘一次。規則淨係喺佢嘅時段入面、而且最近 5 分鐘內最新嘅答案係開住先生效。唔係嘅話就會跳過，清單入面嗰行會講原因（來源關咗、連唔到同準確原因，或者 5 分鐘冇答），基本設定或者較低嘅規則會照用。

Token 會用作業系統嘅憑證儲存（Windows 用 DPAPI）密封，同規則分開、用規則 id 儲存，之後唔會再顯示，亦永遠唔會喺匯出嘅規則檔入面。**Test now**（而家試）會問來源一次，講佢答咗咩；**Forget the stored token**（刪除儲存咗嘅 token）會刪除佢。用唔到憑證儲存嘅時候，唔會留 token，面板會講。

## 喺邊度

每個桌面 app 嘅 **Tools → Scheduled settings**，同 manager 嘅 Settings。

## 未做嘅嘢

- 來源淨係用嚟答開定關；佢唔可以設定一個值，例如顏色。
- 文件網站上用瀏覽器自己時鐘嘅規則用得；HTTPS 同 Home Assistant 來源要用桌面 app，會講明。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/personal-schedule.js` 嘅原始碼，同 `tests/personal.test.mjs` 同 `tests/settings-sources.test.mjs` 入面嘅針對性測試（地址同答案規則、主程序讀取器對住真正本機 HTTP 伺服器用密封 token 同 64 KB 上限，同埋喺瀏覽器用模擬橋接測試面板試 Home Assistant 來源同套用規則）。未做過打包版本測試，亦未接過真正嘅 Home Assistant。

## 建議文章

- [專注同低刺激模式](focus-modes.md)
- [英文、廣東話同雙語模式](language-modes.md)
- [所有功能同佢哋嘅狀態](README.md)
