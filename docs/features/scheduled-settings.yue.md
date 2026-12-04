# 排程設定

一啲規則，喺你揀嘅星期幾同時間，改主題、語言、主色、動畫、顯示名稱同專注模式。

狀態：**進行中**。三個桌面 app 已經有本機規則。外部來源未整。文件網站未有。

## 佢做啲咩

每條規則寫明星期幾、開始同結束時間，同埋要用嘅值。排程嘅值只係臨時蓋過：永遠唔會儲做你嘅基本設定；冇規則生效嘅時候，基本設定即刻返嚟。規則重疊嘅時候，優先次序跟 `companion/renderer/shared/tools/personal-core.js` 入面定義同測試過嘅規則。時間跟呢部電腦嘅時區。

## 喺邊度

每個桌面 app 嘅 **Tools → Scheduled settings**，同 manager 嘅 Settings。

## 未做嘅嘢

- 可以揀 HTTPS API 來源同 Home Assistant 開關，但係佢哋要一個主程序擷取器同作業系統憑證庫，呢個版本冇。呢類規則會保留，顯示做唔用得同原因，然後略過，所以你嘅基本設定會照用。
- 文件網站冇排程設定。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/personal-schedule.js` 嘅原始碼，同 `tests/personal.test.mjs` 入面嘅針對性測試。未做過打包版本測試。

## 建議文章

- [專注同低刺激模式](focus-modes.md)
- [英文、廣東話同雙語模式](language-modes.md)
- [所有功能同佢哋嘅狀態](README.md)
