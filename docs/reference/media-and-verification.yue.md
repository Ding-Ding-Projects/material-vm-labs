# 安裝媒體同核實

來源：Microsoft Evaluation Center 嘅 Windows 11 Enterprise（英文，美國）連結 `https://go.microsoft.com/fwlink/?LinkId=2382600`，佢會轉去 `software-static.download.prss.microsoft.com`。試用版係授權俾測試用，唔使產品金鑰。

Microsoft **冇公佈**試用版 ISO 嘅 **SHA-256**，所以 `mvl media` 會咁樣核實：

1. 每一次轉址都會逐個跟，最後嘅網址一定要係 `microsoft.com` 或者佢子網域上面嘅 HTTPS；
2. 下載咗嘅位元組數會同 Microsoft 送出嘅 `Content-Length` 比較；唔同就會顯示警告同記入收據（`lengthMatchesReported`），但係單憑呢樣唔會當失敗，因為 Microsoft 會更新呢啲映像，佢報嘅大小可能慢咗。用唔用個映像由第 3 同第 4 步決定；
3. ISO 會以唯讀方式掛載，`setup.exe` 同 `sources\setup.exe` 一定要有 Microsoft Corporation 嘅**有效** Authenticode 簽名；`sources\install.wim` 或者 `.esd` 一定要存在；
4. SHA-256 會記入 `media\media-en-us.json`，每次開新機之前都會再檢查。

2026-11-17 核實過：`26300.9457.260913-1737.26h2_ge_release_svc_refresh_CLIENTENTERPRISEEVAL_OEMRET_x64FRE_en-us.iso`，8,225,329,152 位元組，SHA-256 `bc3f24086ebadc94489066b5ad78089e2cf5c3491e90e790bb81a2b199c10e38`。
