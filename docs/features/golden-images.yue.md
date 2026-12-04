# 加密黃金映像

用 GitHub 免費嘅公開 runner 砌實驗室映像，但除咗你之外冇人開得到。runner 會用一條永遠唔會離開你部電腦嘅密鑰將每個映像加密，所以公開出去嘅淨係密文；app 會下載、解密同檢查。

狀態：**進行緊**。睇下面「已經證實嘅部分」。

## 佢做啲咩

- **設定**（媒體頁 **設定黃金映像建置**，或者 `mvl golden setup`）。app 用 GitHub CLI 同佢登入咗嘅帳戶，開（或者沿用）一個叫 `material-vm-labs-golden` 嘅公開 repository，寫入建置 workflow 同加密腳本，再將呢部電腦嘅公鑰設做 `MVL_GOLDEN_PUBLIC_KEY` repository secret。密鑰經標準輸入交俾 GitHub CLI，從來唔會出現喺命令列、檔案或者記錄度。
- **建置**（**建置測試映像**，或者 `mvl golden build`）。app 開始 workflow，一步一步跟住，直到成功或者失敗，兩樣都照實顯示。
- **下載**（**下載並檢查測試映像**，或者 `mvl golden download`）。app 由 GitHub Container Registry 拎密文，用呢部電腦嘅密鑰解密再檢查。

如果用緊舊版建置 repository，先用新版 CLI 更新設定再發佈。兩種建置模式每次砌 Windows 映像都會用一個臨時設定密碼。由映像開新機嗰陣，部機第一次開機會喺本機按自己嘅設定碟設定密碼。

第一種映像係測試映像：300 MiB 由種子產生、壓縮唔到嘅資料，分做 128 MiB 一份。佢用好少成本就證明成條路（repository、secret、runner、加密、registry、下載、解密）。解密之後 app 會用種子重新產生預期嘅資料，逐個 byte 比較，比完就刪走測試映像。預先裝好 Configuration Manager 先決條件嘅映像係下一種，仲未砌。

**Configuration Manager 映像**係一般化咗嘅 Windows Server 2025 評估版，入面已經有齊 runtime、Windows ADK、準備好嘅 SQL Server 2022 Developer 同 Configuration Manager 檔案。撳 **Build the Configuration Manager image**（GitHub runner 大約 100 分鐘），再撳 **Download the Configuration Manager image**。落到呢部電腦之後，網域控制器精靈就會有**由黃金映像開始**（或者 `mvl dc <name> --domain corp.lab.test --golden`），部機直接由嗰隻碟開始，唔使再裝 Windows。唔會插安裝碟，所以冇嘢可以洗走佢。之後 Configuration Manager 角色會跳過映像已經有嘅嘢。預設仍然用 VMware。加 `--hv virtualbox` 可以用 VirtualBox。佢驗證下載咗嘅 VMDK，再用 Oracle 簽署嘅工具整一隻屬於部機、可以寫入嘅 VDI。轉換期間，部機嘅儲存位置要有空間放臨時副本同 VDI。開機會用 Secure Boot 同虛擬 TPM，只掛載部機自己嘅設定碟同 Guest Additions 碟；原本嘅 VMDK 唔會改動或登記入 VirtualBox。想將映像下載去多啲位嘅碟就設定 `MVL_GOLDEN_DIR`。

一出事就停，或者虛擬機入面成個鐘冇動靜都會停。
公開 workflow 記錄會顯示經過時間、磁碟檔案大小同固定狀態訊息。虛擬機嘅串列埠記錄同最後可用嘅畫面，只會放入加密建置報告發佈。

### 只驗證建置，唔發佈

設定或者更新建置 repository 之後，執行 `mvl golden build test --verify-only`，亦可以將 `test` 換成 `configmgr` 或者 `exchange`。喺 GitHub Actions，就執行 **Golden image**，揀映像類型，再開啟 **Verify locally on the runner without publishing**。測試映像會逐個 byte 同預期資料比對。Windows 映像會用臨時嘅虛擬機設定密碼，檢查 VMDK，再用臨時密鑰喺 runner 加密同解密，比對大小同 SHA-256。結果摘要會顯示類型、做過嘅檢查、大小同 SHA-256。runner 會刪走工作檔，唔會發佈映像、報告、release 或者更新下載頁。

**Exchange 映像**係同一個 Windows Server，裝齊所有 Windows 更新、Exchange 要嘅 Windows 功能同 runtime，同埋 Exchange 安裝檔。撳 **Build the Exchange image** 建置，**Download the Exchange image** 下載，精靈就會有**由 Exchange 映像開始**。每個黃金映像只會幫返佢為咗而建嘅角色。

## 下載頁

每次建置都會更新建置 repository 嘅 GitHub Pages 公開下載頁（地址就係 repository 嘅網站連結）。每個映像都有日期、建置時間、大小、碟嘅 SHA-256、密鑰同所有檔案；上次建置失敗都會講明。頁面冇 log，亦冇個人用詞。成功嘅建置仲會出一個普通 GitHub release，入面有加密咗嘅份，可以自己下載：全部放喺同一個資料夾，喺媒體頁撳**開啟已下載嘅檔案**（`mvl golden open <kind> --from <folder>`），app 會好似自己下載咁逐份同埋成隻碟檢查。

## 建置報告

每次發佈模式建置，失敗嘅都計，可以留低一份用同一條密鑰加密嘅報告：細節、runner 同虛擬機入面嘅時間線、可搜尋嘅完整 log、log 入面嘅問題，同埋有擷取到嘅最後一張畫面。輸出報告前會喺 log 刪走臨時設定密碼同答案檔入面嘅編碼密碼。喺媒體頁嘅**建置報告**：

- **喺呢度寄存報告**：用本機 Docker Engine 喺唯讀容器提供新版報告，只綁定 `127.0.0.1`，檢查到網址先顯示。Docker Engine 要 28.3.3 或以上，先有[本機連接埠隔離](https://docs.docker.com/engine/network/port-publishing/#setting-the-default-bind-address-for-containers)同[防火牆重載修正](https://docs.docker.com/engine/release-notes/28/#2833)。呢個指令暫時冇經認證 HTTPS 嘅區網寄存。
- **開桌面版報告**：喺私人桌面檢視器開啟已解密嘅新舊報告。如果未有指定版本嘅桌面 runtime，第一次開啟可以下載。可能包含舊個人用詞嘅歷史報告亦可以用呢個檢視器開。
- **下載最新嘅報告**：淨係下載同解密。

指令：`mvl golden report <kind> get | host | stop | desktop | status`。

### 個人用詞

用 `mvl golden words --from <file>` 將驗證過嘅本機用詞檔留俾私人桌面檢視器。檔案要係 UTF-8 JSON，細過 2 MB，有 1 至 1,024 條用詞。儲存副本由本機 Windows 帳戶保護。檢視器會喺解密之後、開啟報告嗰陣套用用詞。下載嘅 HTML、容器報告、公開頁、log 同 workflow 輸入都用返原本字眼。執行 `mvl golden words --clear`，下次開私人桌面報告就會用返原本用詞。

## 加密點運作

- **你條密鑰。** 第一次要用嗰陣，app 喺呢部電腦整一對 RSA-3072 密鑰。私鑰用 Windows DPAPI（機器範圍）封死喺呢部機，只會經標準輸入交俾解密程式。淨係公鑰會去 GitHub。
- **每次建置。** runner 整一條全新 256 位元資料密鑰，用 RSA-OAEP（SHA-256）包落你嘅公鑰度，再用 AES-256-GCM 將映像分份加密（預設每份 1 GiB）。每份嘅驗證標籤仲包埋建置編號、份數編號、總份數同總大小，所以改過、調換、漏咗或者加多咗一份，解密都會拒絕。
- **公開咗啲咩。** repository、workflow 記錄、份數同每份大小同時間都係公開嘅。映像內容同資料密鑰唔係；連 runner 自己都解唔返佢公開咗嘅嘢。
- **唔見咗密鑰。** 密鑰綁住呢部電腦。新電腦或者重裝咗 Windows 開唔到舊映像，但冇嘢會真係唔見：映像由 Microsoft 公開下載重新砌，再加密俾新密鑰。

## 設定

- **檢查下載雜湊**（預設開）。開咗嘅話，每份下載都會對照 registry 公佈嘅 SHA-256，再對照映像清單入面嘅 SHA-256。閂咗就唔做呢兩樣檢查，app 會講明。解密仍然會驗證每一份，所以改過嘅部分照樣被拒。

## 下載同網絡

斷線或者卡住都會繼續，冇時限：佢會等 registry 再應，然後由已經落咗嘅位置繼續。兩分鐘冇資料先算卡住。淨係真正嘅回應，例如搵唔到映像或者請求被拒，先會停。

如果 registry 唔畀匿名存取（私人 package），下載會用 GitHub CLI 本身嘅登入，只限 `ghcr.io`。登入資料喺程序入面由 `gh` 讀出，永遠唔會放喺指令列或者記錄入面。佢需要 `read:packages` 權限；冇嘅話，訊息會叫你執行 `gh auth refresh -h github.com -s read:packages`。

## 安全考慮

- 公開 runner 永遠只拎到公鑰。workflow 記錄洩露、repository 俾人抄、或者有人下載咗某一份，都睇唔到映像內容。
- 私鑰用 DPAPI 封喺呢部機度；呢部電腦嘅本機管理員可以解開，同實驗室機本身嘅信任一樣。
- 用 Microsoft 評估軟件砌嘅映像會以加密形式上載去公開 registry。呢樣做法啱唔啱 Microsoft 對評估媒體嘅條款，由你自己決定。

## 已經證實嘅部分

| 部分 | 狀態 |
| --- | --- |
| 加密格式 | 自動測試證實：幾份來回、改一個 byte 被拒（閂咗雜湊檢查都係）、調換同漏咗嘅份被拒、第二條密鑰被拒；拎走保護嗰陣每個測試都會失敗 |
| 封喺呢部電腦嘅密鑰 | 自動測試證實：整好、用 DPAPI 封好、用嚟解密，磁碟上面冇可讀嘅私鑰 |
| GitHub 代管 runner | 2026-12-01 探測過：有硬件虛擬化（KVM），清理後有 38 GB 空位 |
| 喺 app 度設定、建置同下載 | 2026-12-01 喺 app 嘅黃金映像卡證實：設定沿用咗現有嘅公開 repository 兼設好 secret；測試建置喺 GitHub 代管 runner 過咗；300 MiB 測試映像分三份落返嚟，SHA-256 檢查過，用呢部電腦嘅密鑰解密，同種子逐個 byte 對得上。開全新 repository，同埋閂咗「檢查下載雜湊」嘅下載，仲未試 |
| Configuration Manager 映像 | 2026-12-01 喺 GitHub runner 用 1 小時 40 分鐘建好（第一次失敗，已修正）；喺呢部電腦下載同解密，每份都核對過，18.3 GB 嘅碟同建置時記低嘅 SHA-256 一樣 |
| 由映像開網域控制器 | 2026-12-01 喺 VMware Workstation 26 證實：建立、升級同自我檢查共 11.6 分鐘，用安裝碟就要 20.5 分鐘 |
| 喺嗰部機上面嘅 Configuration Manager 角色 | 2026-12-01 證實：經 app 第一次就裝好，用咗 32.5 分鐘；之後一部新子機自己加入兼裝好用戶端 |
| 託管 Configuration Manager 映像驗證 | 12 月 2 日嘅[執行紀錄 46842883701](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883701) 完成 Windows Server 準備、VMDK 檢查同加密往返核對。還原後磁碟有 20,023,279,616 位元組，SHA-256 係 `0799399d5d3bf0506db143244f9f6a740424b3e8d457d771fa1247d7f4acb5ed`。 |
| 託管 Exchange 映像驗證 | 12 月 2 日嘅[執行紀錄 46842883771](https://github.com/DingDingChae/mvl-golden-images/actions/runs/46842883771) 通過同一組檢查。還原後磁碟有 33,937,227,776 位元組，SHA-256 係 `4e60531e3da74f52d5bfa82766416f4712743e67c52f57048084f16b53212e44`。 |
| 下載頁、release 同報告 | 2026-12-01 用測試映像證實加密 release、下載頁上線、報告解密同桌面開啟。嗰次用嘅係舊寄存路線。現行本機 loopback 寄存同私人用詞檢視器仲等緊實地驗證。 |

12 月 2 日兩次驗證用咗[同一個建置版本](https://github.com/DingDingChae/mvl-golden-images/commit/e2dd5a8d32e86f9102196925de7ac7d26918c079)。兩次都略過發佈同網站工作，完結後移除暫存檔案。本機 VirtualBox 測試另外用咗較早發佈嘅 Configuration Manager 磁碟。15 份加密檔案通過驗證後還原出 19,723,845,632 位元組，同[該版本](https://github.com/DingDingChae/mvl-golden-images/releases/tag/golden-configmgr-46777622522)記低嘅摘要一致。已安裝角色同成員機嘅驗證詳見網域實驗室文章。

## 建議文章

- [起一個 Windows 網域實驗室](domain-lab.md)
- [實驗室機](lab-machines.md)
