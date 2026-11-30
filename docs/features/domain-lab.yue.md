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
- Server 2025 上面嘅 Exchange 要 2025 年 11 月或者之後嘅更新，所以角色會先裝 Windows 更新。Microsoft 支援喺網域控制站裝 Exchange 同 Configuration Manager 做實驗，但唔建議用喺正式環境。
- 每個大約要兩至三個鐘。

## 出事點算

部機嘅狀態會變成 `failed`，錯誤寫喺 `vm.json`，仲會存一張 `failure.png`。安裝期間每五分鐘存一張畫面。如果裝完一個鐘 guest 工具都未開，就會講明原因停低，唔會再等落去。guest 記錄：子機嘅 `C:\MaterialVmLabs\join-domain.log`，網域控制站嘅 `C:\MaterialVmLabs\roles\<role>.log`、`C:\ProgramData\MaterialVmLabs\Server\server-exchange.log` 同 `C:\Windows\debug\dcpromo.log`。

## 已經證實嘅部分

| 部分 | 狀態 |
| --- | --- |
| 網域控制站 | 2026-11-30 喺 VMware Workstation 26 證實：建立、升級同自我驗證（DNS、SYSVOL、NETLOGON），用咗 20.5 分鐘 |
| 管理程式入面嘅機器樹 | 喺真 app 度用真網域控制站同已加入嘅機證實 |
| 子機 | 證實：Windows 11 安裝、加入網域同檢查安全通道，用咗 13 分鐘 |
| 用戶同密碼 | 命令列證實（列出、建立、重設、停用、啟用），app 證實列出 |
| Exchange Server 角色 | 未試 |
| Configuration Manager 角色 | 卡住：網絡、C++ 執行環境、ODBC 同 ADK 都真係裝到，但 SQL Server 2022 下載程式喺 guest 無人值守行嗰陣唔郁。而家 20 分鐘後會停低講明原因；將 `SQLServer2022-x64-ENU-Dev.iso` 放入網域控制站嘅 `C:\MaterialVmLabs\roles\configmgr\sql`，角色就可以繼續。 |
