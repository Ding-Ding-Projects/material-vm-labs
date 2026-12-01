# 加密黃金映像

用 GitHub 免費嘅公開 runner 砌實驗室映像，但除咗你之外冇人開得到。runner 會用一條永遠唔會離開你部電腦嘅密鑰將每個映像加密，所以公開出去嘅淨係密文；app 會下載、解密同檢查。

狀態：**進行緊**。睇下面「已經證實嘅部分」。

## 佢做啲咩

- **設定**（媒體頁 **設定黃金映像建置**，或者 `mvl golden setup`）。app 用 GitHub CLI 同佢登入咗嘅帳戶，開（或者沿用）一個叫 `material-vm-labs-golden` 嘅公開 repository，寫入建置 workflow 同加密腳本，再將呢部電腦嘅公鑰設做 `MVL_GOLDEN_PUBLIC_KEY` repository secret。密鑰經標準輸入交俾 GitHub CLI，從來唔會出現喺命令列、檔案或者記錄度。
- **建置**（**建置測試映像**，或者 `mvl golden build`）。app 開始 workflow，一步一步跟住，直到成功或者失敗，兩樣都照實顯示。
- **下載**（**下載並檢查測試映像**，或者 `mvl golden download`）。app 由 GitHub Container Registry 拎密文，用呢部電腦嘅密鑰解密再檢查。

第一種映像係測試映像：300 MiB 由種子產生、壓縮唔到嘅資料，分做 128 MiB 一份。佢用好少成本就證明成條路（repository、secret、runner、加密、registry、下載、解密）。解密之後 app 會用種子重新產生預期嘅資料，逐個 byte 比較，比完就刪走測試映像。預先裝好 Configuration Manager 先決條件嘅映像係下一種，仲未砌。

**Configuration Manager 映像**係一般化咗嘅 Windows Server 2025 評估版，入面已經有齊 runtime、Windows ADK、準備好嘅 SQL Server 2022 Developer 同 Configuration Manager 檔案。撳 **Build the Configuration Manager image**（GitHub runner 大約 100 分鐘），再撳 **Download the Configuration Manager image**。落到呢部電腦之後，網域控制器精靈就會有**由黃金映像開始**（或者 `mvl dc <name> --domain corp.lab.test --golden`），部機直接由嗰隻碟開始，唔使再裝 Windows。唔會插安裝碟，所以冇嘢可以洗走佢。之後 Configuration Manager 角色會跳過映像已經有嘅嘢。暫時淨係支援 VMware。想將映像放去多啲位嘅碟就設定 `MVL_GOLDEN_DIR`。

一出事就停，或者虛擬機入面成個鐘冇動靜都會停。

## 加密點運作

- **你條密鑰。** 第一次要用嗰陣，app 喺呢部電腦整一對 RSA-3072 密鑰。私鑰用 Windows DPAPI（機器範圍）封死喺呢部機，只會經標準輸入交俾解密程式。淨係公鑰會去 GitHub。
- **每次建置。** runner 整一條全新 256 位元資料密鑰，用 RSA-OAEP（SHA-256）包落你嘅公鑰度，再用 AES-256-GCM 將映像分份加密（預設每份 1 GiB）。每份嘅驗證標籤仲包埋建置編號、份數編號、總份數同總大小，所以改過、調換、漏咗或者加多咗一份，解密都會拒絕。
- **公開咗啲咩。** repository、workflow 記錄、份數同每份大小同時間都係公開嘅。映像內容同資料密鑰唔係；連 runner 自己都解唔返佢公開咗嘅嘢。
- **唔見咗密鑰。** 密鑰綁住呢部電腦。新電腦或者重裝咗 Windows 開唔到舊映像，但冇嘢會真係唔見：映像由 Microsoft 公開下載重新砌，再加密俾新密鑰。

## 設定

- **檢查下載雜湊**（預設開）。開咗嘅話，每份下載都會對照 registry 公佈嘅 SHA-256，再對照映像清單入面嘅 SHA-256。閂咗就唔做呢兩樣檢查，app 會講明。解密仍然會驗證每一份，所以改過嘅部分照樣被拒。

## 下載同網絡

斷線或者卡住都會繼續，冇時限：佢會等 registry 再應，然後由已經落咗嘅位置繼續。兩分鐘冇資料先算卡住。淨係真正嘅回應，例如搵唔到映像或者請求被拒，先會停。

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
| 喺嗰部機上面嘅 Configuration Manager 角色 | 寫好咗，未行過 |
| Configuration Manager 黃金映像 | 未砌 |

## 建議文章

- [起一個 Windows 網域實驗室](domain-lab.md)
- [實驗室機](lab-machines.md)
