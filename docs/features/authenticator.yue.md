# 內置驗證器同 QR 配對

一個本機雙重驗證碼產生器（TOTP 同 HOTP），同一個整秘密同可以掃描嘅 QR 碼嘅配對工具。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。

## 佢做啲咩

- **Authenticator**：用 HMAC-SHA-1、SHA-256 同 SHA-512 嘅 TOTP 同 HOTP 項目，用你密語衍生嘅鑰匙（PBKDF2-SHA-256，600,000 次）以 AES-GCM 密封。主程序報告作業系統憑證庫（Electron `safeStorage`）用得嘅話，密封咗嘅保險庫會儲喺嗰度。秘密只會喺解鎖期間留喺記憶體，閒置之後保險庫會自己鎖。可以由 `otpauth://` 連結加項目；平台有條碼偵測器嘅話，都可以由 QR 圖片加。
- **QR pairing**：整一個本機秘密，喺 app 入面畫出佢 `otpauth://` 連結嘅 QR 碼（QR 編碼器係內置，唔使網絡），要你明確撳顯示先會見到秘密，儲存之前要你打返一個驗證碼。

## 喺邊度

每個桌面 app 嘅 **Tools → Authenticator** 同 **Tools → QR pairing**。

## 未做嘅嘢

- 讀 QR 圖片要靠平台嘅條碼偵測器；冇嘅話，請用連結或者打秘密。
- 文件網站冇驗證器。
- 未喺打包版本度檢查過。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/safety-tools-auth.js` 同 `safety-tools-core.js` 嘅原始碼，同 `tests/safety-tools.test.mjs` 入面嘅 RFC 測試向量同 QR 測試。未做過打包版本測試。

## 建議文章

- [元件鎖、解鎖階梯同支援票](element-locks.md)
- [安全模型](../reference/security.md)
- [所有功能同佢哋嘅狀態](README.md)
