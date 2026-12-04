# 安全模型

**喺主機上面永遠唔會做：**唔會改你嘅登入、UAC 提示或者電源狀態，亦唔會繞過任何嘢。安裝 hypervisor 要用 `--approve`，佢原生嘅 UAC 提示由坐喺鍵盤前面嘅人回應。`install-cli` 淨係寫一個 shim 檔；唔會改 PATH。

**點樣處理秘密：**

- 受追蹤嘅應答檔範本淨係有佔位符；如果出現真嘅值，一個防護測試會失敗。
- 每部機嘅客機密碼預設係 `1234`，除非用咗 `--password-stdin` 或者 `--random-password`（CSPRNG）。佢淨係以目前 Windows 使用者嘅 DPAPI blob 儲存，亦淨係開到嗰部即用即棄嘅客機。每部客機入面都開咗有 Network Level Authentication 嘅 Remote Desktop；用預設密碼加 `bridged` 網絡嘅話，LAN 上面任何人都登入到，`mvl` 會警告你。NAT 仍然係預設。
- `mvl rdp` 會將客機憑證以 `TERMSRV/<ip>` 儲入目前使用者嘅 Credential Manager，等 Remote Desktop 一開就登入咗；`mvl rm` 會刪除佢。
- 每部機嘅應答檔用 Setup 嘅編碼（唔係加密）密碼格式，淨係放喺 seed image 入面，而影完基線之後 seed image 就會刪除。
- 自架 runner 嘅登記 token 由標準輸入入嚟，淨係經 hypervisor 嘅記憶體內客機變數去到客機，用完即刻清走。
- VirtualBox 客機操作會經一條每次操作專用、只限目前使用者、並會對照已啟動程序檢查嘅本機 named pipe，收到客機登入密碼。VMware 嘅 `vmrun` 仍然以主機程序參數收到客機登入密碼。嗰個帳戶開到佢對應嘅實驗客機。
- 網域操作嘅憑證會用每個工作專用嘅金鑰封好，金鑰經已驗證嘅客機檔案複製送過去。金鑰喺客機入面產生，私鑰嗰半留喺記憶體。如果突然中斷，可能會留低一個公鑰或者密文檔，但係冇私鑰打開個封包。

**喺客機入面：**冇你嘅憑證，亦冇真實資料。剪貼簿、拖放同共用資料夾都係關嘅。網絡係 NAT（或者 host-only）。自架 runner 只限私人 repository。

**刻意唔做：**客機入面永遠唔會調低 User Account Control，Defender 亦保持開住，咁樣全新建置收據先反映到一部真正全新嘅主機。
