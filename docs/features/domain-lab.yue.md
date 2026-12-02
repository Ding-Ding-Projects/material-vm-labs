# 起一個 Windows 網域實驗室：網域控制站、加入咗網域嘅機、用戶同角色

打一個網域名，就整到一部 Windows Server 2025 網域控制站；喺佢下面吊住已經加入咗網域嘅 Windows 11 機；喺介面度管理網域用戶同密碼；再一鍵加 Exchange Server 或者 Configuration Manager。

狀態：**進行緊**。邊啲真係由頭行到尾試過，睇下面「已經證實嘅部分」。

## 佢做啲咩

- **網域控制站。** 引導精靈（或者 `mvl dc`）會由 Microsoft 下載一次免費 180 日 Windows Server 2025 試用版，無人值守咁安裝，喺 hypervisor 嘅「只限主機」網絡度俾佢一個固定地址，再升級做新樹系嘅第一部網域控制站，連埋 DNS 伺服器。重開機之後，guest 會自己檢查 DNS 服務記錄、SYSVOL 同 NETLOGON 共用，全部過咗先影乾淨基準快照。
- **機器樹。** 喺「機器」頁，網域控制站會顯示成一棵樹：加入咗網域嘅機用連接線吊喺佢下面，最尾有個虛線嘅「加子機」。
- **子機。** 「加子機」（或者 `mvl member`）會喺同一個只限主機網絡裝 Windows 11，將 DNS 指向網域控制站，加入網域，重開機，檢查同網域控制站嘅安全通道，再將加入咗網域嘅狀態存做基準。如果網域控制站有 Configuration Manager 站台，會順便裝埋用戶端。
- **用戶同密碼。** 「用戶」（或者 `mvl users`、`user-add`、`user-reset`、`user-disable`、`user-enable`）列出網域用戶，可以開新用戶、重設密碼、停用同啟用。
- **一鍵角色。** 「角色」（或者 `mvl role`）會裝 Exchange Server Subscription Edition（信箱角色，每個用戶都有信箱），或者 Configuration Manager 主要站台（SQL Server 2022 Developer、Windows ADK、WSUS、探索同實驗網絡嘅邊界）。

## 點用

喺管理程式揀「建立機器」，再喺系統揀「網域控制站」，或者喺「安裝媒體」頁揀「建立網域控制站」，跟住五個步驟做就得。命令列：

```bat
echo YourPassw0rd! | mvl dc dc-1 --domain corp.lab.test --password-stdin
mvl member dc-1 ws-01 --user alice
echo Alice-Pass-2026 | mvl user-add dc-1 --sam alice --first Alice --last Ng --must-change
mvl users dc-1
mvl role dc-1 exchange --org "Corp Lab"
```

`mvl dc-plan --domain corp.lab.test` 會話你知 `mvl dc` 會用咩名同地址，但乜都唔會建立。

## 名同網絡

- 網域名最少要有兩部分，只可以用英文字母、數字同連字號，最後一部分要有英文字母。用 `.test` 結尾最安全；`.local` 用得，但會有警告。
- 短名（NetBIOS）由第一部分整出嚟（`corp.lab.test` 就係 `CORP`），一定要同電腦名（預設 `DC01`）唔同。
- 地址喺只限主機網絡度揀：主機部分係 10，如果呢部電腦用緊 .10 就揀 11。網域控制站同佢啲機淨係呢部電腦同佢哋之間先去到。

## 密碼

- 管理員密碼會變成 `網域\Administrator`。要 8 個字或以上，大楷、細楷、數字、符號四樣要有三樣，喺裝一個鐘之前就先檢查。佢會用 DPAPI 加密儲喺呢部電腦你嘅 Windows 帳戶度，遠端桌面掣會用佢。
- 目錄服務還原模式密碼會自動整，封喺一條只有 guest 自己有嘅一次性 RSA 鎖匙入面，經 hypervisor 記憶體通道交出去，再用 DPAPI 加密儲喺部機旁邊。
- 加入網域同用戶密碼淨係經 hypervisor 記憶體入面嘅 guest 變數傳送，用完即刻清走，唔會出現喺參數、檔案或者記錄度。

## 角色：要預咗啲咩

- 每個角色都會將網域控制站加到 16 GB 記憶體，呢部電腦要有大約 60 GB 空位。
- 安裝期間網域控制站會加一張臨時 NAT 網卡，淨係由驗證過嘅 Microsoft 地址下載，再檢查每個安裝程式嘅 Microsoft 簽名。呢張網卡唔會登記入網域 DNS，裝完就拆走。呢部電腦乜都唔使裝。
- Exchange 唔收寄去 `.test`、`.example`、`.invalid` 或者 `.localhost` 網域嘅信。呢類網域嘅信箱會用返同一個名加 `.internal`（`corp.lab.test` 變 `corp.lab.internal`），舊地址照樣收到信。
- Server 2025 上面嘅 Exchange 要 2025 年 11 月或者之後嘅更新，所以角色會先裝 Windows 更新。Microsoft 支援喺網域控制站裝 Exchange 同 Configuration Manager 做實驗，但唔建議用喺正式環境。
- 每個大約要兩至三個鐘。
- 呢部電腦嘅 Wi-Fi 斷咗都唔怕。下載斷線或者卡住會一直等，冇時限，等返上網就由已經落咗嘅位置繼續；guest 記錄會寫住佢等緊。淨係真正嘅錯誤（搵唔到檔案、請求被拒、雜湊對唔上）先會停低。Windows 安裝媒體同 Linux 映像一樣咁做。
- 第一步之前，角色會確保網域 Administrator 有個真嘅 Windows profile。冇嘅話每次登入都係臨時 profile，SQL Server 安裝會喺入面失敗。

## Software Center 軟件目錄

裝好 Configuration Manager 之後，「角色」頁會多咗 **填滿 Software Center**（`mvl role <dc> catalog`）。佢會由公開嘅 Ding Ding Projects App Store 讀程式清單（`data/catalog.v1.json`）同審過嘅安裝規則（`data/install-adapters.v1.json`），然後每個可以安裝嘅程式：

- 攞最新嘅公開發佈版，同埋唯一一個對得上審過安裝程式格式嘅檔案；
- 喺網域控制站下載，要對得上 GitHub 公佈嘅 SHA-256 先會留低（呢啲程式冇程式碼簽名，所以就靠呢個驗證）；
- 用審過嘅靜默參數，同用審過嘅登錄檔顯示名稱做嘅偵測規則，建立 Configuration Manager 應用程式，派發內容，再以 **可用** 部署俾 All Users，每個網域用戶都喺 Software Center 見到。Squirrel 程式裝喺用戶自己度，其他裝喺成部機。

可攜式 ZIP 程式同 App Store 標明唔可以裝嘅程式會略過，並寫低原因。再撳一次就會攞新版本，冇變嘅唔會郁。呢部電腦要有大約 30 GB 空位，同角色一樣用臨時上網網卡，結果（提供咗幾多、略過、失敗，同用咗 App Store 邊個 commit）記喺部機嘅記錄度。暫時 Software Center 可以裝但未可以解除安裝；而且淨係搵唔到顯示名稱先當未裝，所以 Squirrel 程式靠佢哋自己嘅更新程式攞新版。

![Windows 11 子機嘅 Software Center，用網域用戶登入，顯示 39 個應用程式](../images/software-center.png)

## 幫已有嘅機加用戶端

Configuration Manager 之後先整嘅子機會自己裝埋用戶端。之前已經加入咗網域嘅機，喺張卡撳**安裝用戶端**，或者行 `mvl client <sub-machine>`。用 VirtualBox 嗰陣，主機會透過已驗證嘅客體檔案通道，由記錄咗嘅網域控制器抄 Microsoft 簽署嘅 `ccmsetup.exe`。其餘安裝檔由實驗室嘅 management point 提供，控制器密碼唔會傳去子機。VMware 繼續由原有嘅 site 分享複製安裝檔。子機同記錄咗嘅控制器要有正常嘅安全通道，派咗去指定 site、註冊咗、收到 policy 同有 Software Center 先算成功。客體日誌喺 `C:\MaterialVmLabs\configmgr-client.log`。

## 驗證運行中嘅網域實驗室

用 `mvl verify-domain <controller> <member> --json` 檢查同一個 host-only 網絡入面已登記嘅 VirtualBox 網域控制站同成員機。每項結果會列明 `passed`、`failed` 或 `unavailable`。檢查包括兩部機嘅身分、控制站嘅私人地址、成員機嘅 DNS 同 AD 安全通道、Configuration Manager 站台同用戶端狀態，以及 Exchange 服務同 OWA 嘅 HTTPS 憑證。指令會讀取現時已套用嘅機器原則，唔會觸發重新整理。

全部檢查通過會傳回結束代碼 0。有檢查失敗或者攞唔到證據就傳回 1。指令格式有誤就傳回 2。如果 Guest Additions 通道未就緒、客機已關機，或者 VMware 未有支援嘅安全驗證通道，相關結果會列為 `unavailable`。指令會保留客機嘅電源狀態、設定同用戶信箱，並喺檢查結束後嘗試移除臨時腳本。

需要測試本機郵件傳遞時，加上 `--mailflow`，Exchange 就會用 `Test-Mailflow` 測試控制站自己嘅系統信箱。預設指令唔會寄測試郵件。OWA 憑證不受信任或者名稱唔啱，HTTPS 檢查就會列為 `failed`。

## 實驗室入面嘅網絡

Host-only 網絡冇 router，冇 gateway 嘅話 Windows 會話完全冇網絡，BITS（Configuration Manager 用戶端同 Software Center 用嚟下載）就唔會開工。所以加入咗網域嘅機會用網域控制器做最後嘅 gateway；有真嘅 gateway（例如臨時上網介面）就一定用嗰個先。

Host-only 嘅機亦都去唔到 Microsoft 啟動 Windows 評估版，所以可能會顯示過期，大約每個鐘重開一次。轉去 NAT 幾分鐘就啟動到。

## 呢部電腦或者部機重開

- **裝緊角色嗰陣呢部電腦重開。** VMware 會將部機暫停，安裝就停低。再開個 app，佢會用返同樣設定自己繼續。失敗咗或者你自己取消嘅角色唔會自動繼續。暫停咗嘅機會顯示 **Suspended**，改設定之前會先叫醒、正經熄機。
- **行緊某一步嗰陣部機自己重開。** Windows 裝完更新有時會咁。部機返嚟之後大約兩分鐘內就會發現，再行過嗰一步。

兩樣都係 2026-12-01 真係發生過先加。要開住個 app 先會繼續；Windows 開機嗰陣 app 唔會自己開。

## 出事點算

新機嘅唯讀設定光碟會喺根目錄放置 `Autounattend.xml`。使用一般化磁碟時，檔案只包含首次啟動要套用嘅設定，唔會執行磁碟安裝階段。舊版一般化映像嘅設定光碟用咗 `Unattend.xml` 呢個名。如果 Setup 冇套用設定，建立新控制站時請用新產生嘅設定光碟。[Windows Setup 回應檔搜尋次序](https://learn.microsoft.com/en-us/windows-hardware/manufacture/desktop/windows-setup-automation-overview?view=windows-11#implicit-answer-file-search-order)

VirtualBox 安裝期間，主機會檢查今次啟動嘅記錄。如果依次見到客機停止、重新啟動同韌體搵唔到可開機磁碟，就會報告 Windows 停止代碼。DVD 提示有時會喺安裝開始之後再次出現，揀光碟之前先睇返較早嘅進度畫面。

部機嘅狀態會變成 `failed`，錯誤寫喺 `vm.json`，仲會存一張 `failure.png`。安裝期間每五分鐘存一張畫面。如果裝完一個鐘 guest 工具都未開，就會講明原因停低，唔會再等落去。guest 記錄：子機嘅 `C:\MaterialVmLabs\join-domain.log`，網域控制站嘅 `C:\MaterialVmLabs\roles\<role>.log`、`C:\ProgramData\MaterialVmLabs\Server\server-exchange.log` 同 `C:\Windows\debug\dcpromo.log`。

## 已經證實嘅部分

| 部分 | 狀態 |
| --- | --- |
| 網域控制站 | 2026-11-30 喺 VMware Workstation 26 證實：建立、升級同自我驗證（DNS、SYSVOL、NETLOGON），用咗 20.5 分鐘 |
| 管理程式入面嘅機器樹 | 喺真 app 度用真網域控制站同已加入嘅機證實 |
| 子機 | 證實：Windows 11 安裝、加入網域同檢查安全通道，用咗 13 分鐘 |
| 用戶同密碼 | 命令列證實（列出、建立、重設、停用、啟用），app 證實列出 |
| Exchange Server 角色 | 2026-12-01 經 app 裝好，中間試咗幾次，搵到嘅問題都修正咗：所有角色都設定好，Exchange 自己嘅健康檢查過關，網頁信箱有反應，亦都真係送到一封信。每個修正咗嘅步驟都喺真機行過，但由頭到尾一次過未行過 |
| Configuration Manager 角色 | 進行緊，2026-12-01：經 app 嘅一鍵角色，所有先決條件（C++ 執行環境、ODBC、ADK、WinPE、由 ISO 裝嘅 SQL Server 2022 Developer、WSUS）、schema 擴展同主站台安裝本身都真係裝好咗；最後一步（探索同實驗室邊界）都完成咗，部機記錄咗呢個角色同新嘅乾淨基準。中間重試同修正咗好多次；所有修正齊晒之後由頭行一次，仲未證實 |
| Software Center 軟件目錄 | 2026-12-01 經 app 證實：39 個 app 上架、10 個略過（有寫原因）、0 個失敗，用咗 16 分鐘；登入咗嘅網域用戶喺 Software Center 見到晒 39 個，site 仲喺子機度真係裝咗一個（Material Sandbox）並顯示 Installed |
| 子機嘅 Configuration Manager 用戶端同 Software Center | 2026-12-01 證實：喺早前已加入網域嘅機用**安裝用戶端**，有派 site、註冊、批准、收到 policy，並由 site 控制。全新子機自己裝用戶端就未證實。第一次用咗 40 分鐘，因為 host-only 冇 gateway；已經修正，修正咗嘅步驟暫時只喺客體機入面行過 |
