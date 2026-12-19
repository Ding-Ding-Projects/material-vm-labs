# 功能同狀態

[設定執拾提醒](housekeeping-reminders.yue.md)

[排列工作區](docked-workspaces.yue.md)

[查閱建置同發佈紀錄](public-status.yue.md)

Material VM Labs 已經有或者計劃做嘅每個功能，按範疇分好組，連埋誠實嘅狀態。

| 狀態 | 意思 |
| --- | --- |
| **已推出** | 程式碼喺呢個 repository 入面，而且做得到段文字講嘅嘢。 |
| **進行中** | 有部分已經喺程式碼入面；其餘仲整緊或者檢查緊。 |
| **計劃中** | 程式碼入面仲未有。 |

已推出唔等於喺每部機上面都證明過。任何仲等緊喺真實硬件上面檢查嘅嘢，都列咗喺 [roadmap](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/ROADMAP.md) 嘅「Not yet verified」（未驗證）底下。

相關指南：

- [入門](../getting-started/README.md)：開你第一部實驗機。
- [全新建置](../building/README.md)：證明一個 repository 喺全新主機上面建置得到。
- [自架 runner](../runners/README.md)：俾一個私人 repository 有自己嘅 runner。
- [參考](../reference/README.md)：指令、安裝媒體檢查、hypervisor 同安全。


## 必需功能清單

呢份清單喺 2026 年 12 月 3 日，對照程式碼點算項目嘅必需功能。佢係睇原始碼得出嚟，唔係 release 證明：下面冇一個功能喺佢適用嘅每個介面度，用打包好嘅 release 由頭到尾驗證過。

- **已整**：有程式碼喺功能適用嘅每個介面（三個桌面 app、文件網站或者 repository）做到主要要求。
- **部分**：有部分喺程式碼入面，或者只係去到部分介面。
- **未整**：仲未有程式碼。

呢個項目適用 114 個功能：**16 個已整**、**98 個部分**、**0 個未整**。

| 組別 | 適用 | 已整 | 部分 | 未整 |
| --- | ---: | ---: | ---: | ---: |
| 語言、聲音同個人化 | 12 | 1 | 11 | 0 |
| Material 設計、外觀同版面 | 12 | 0 | 12 | 0 |
| 導覽、搜尋同指令 | 13 | 0 | 13 | 0 |
| 安全、鎖同驗證 | 8 | 1 | 7 | 0 |
| 紀錄、歷史同訊息 | 9 | 1 | 8 | 0 |
| 內置工具同交接 | 12 | 1 | 11 | 0 |
| 完整性同證據 | 8 | 2 | 6 | 0 |
| 文件網站同分享連結 | 9 | 2 | 7 | 0 |
| 狀態報告 | 1 | 0 | 1 | 0 |
| 建置同安裝 | 9 | 2 | 7 | 0 |
| Release 流程 | 7 | 0 | 7 | 0 |
| Repository 紀錄 | 14 | 6 | 8 | 0 |
| **總數** | **114** | **16** | **98** | **0** |

**已整：** 語言模式；冇付費牆；dockview 工作區；畫圖同標註；第一個畫面嘅版本同更新時間；`design/` 入面嘅設計檔；repository 連去網站；手機大細嘅 PDF 版；`build.bat` 同 `build-installer.bat`；冇簽署嘅 Squirrel.Windows 安裝程式；`AGENTS.md` 入面經過清理嘅指示副本同用字紀律部分；roadmap 清單；記錄咗冇 HTTP API；`HANDOFF.md`；同 `CLOSEOUT_PROMPT.md`。

**12 月 3 日由未整變成部分：** 版面探測矩陣（喺無畫面 Chromium 度行，收據已 commit；未對住打包好嘅 Windows app 行）、repository 操作技能（寫好同檢查咗；未做評估，亦未放入私人技能目錄）、Minecraft 白名單自助批准流程（模組、頁面同測試；要有伺服器插件先可以將個碼俾訪客睇，所以 app 會顯示用唔到）、螢幕錄影（腳本寫好；未喺 Windows 桌面行過，未 commit 錄影），同埋討論紀錄同連結嘅項目看板（表格、做法同唯讀檢查；GitHub 嗰邊等緊擁有人）。

**部分**包括其他所有適用嘅功能。好多部分功能喺三個桌面 app 都整好咗，但文件網站冇（例如玩味程度、學校模式、旁述、專注模式、點心驚喜、顏色選擇器、元件鎖同驗證器）。引導表格同資訊掣、擴充功能、外部編輯器同更新檢查而家去到三個桌面 app；即時圖表仲係只有 manager。下面每部分都有講功能去到邊啲 app，同埋有咩未做。

清單入面有十二項唔適用：一條求職文件用字規則、瀏覽器擴充功能嘅下載交接、三個狀態服務整合、私人 repository 用嘅加密建置器、一條只喺登入之後先顯示嘅用字規則（網站冇登入區）、三項屬於共用指示來源本身嘅交付物，同兩項遊戲專用嘅項目。

## 實驗機

### 一個指令開一部實驗機

`mvl up` 會開一部 Windows 11、Ubuntu 24.04 或者 Debian 13 機，用官方評估版安裝媒體無人值守咁安裝，裝好客機工具，再影一個乾淨嘅基線快照。再行一次就會將部機還原返嗰個基線再開機。Windows Server 2025 網域控制站有自己一篇文章，喺下面。

狀態：**已推出**。[完整文章](lab-machines.md)。

### 起一個 Windows 網域實驗室

引導精靈（或者 `mvl dc`）打個網域名就整到一部 Windows Server 2025 網域控制站。「機器」頁會將佢顯示成一棵樹，下面吊住已經加入網域嘅 Windows 11 機（`mvl member`），網域用戶同密碼喺 app 度管理（`mvl users`），Exchange Server 或者 Configuration Manager 一鍵安裝（`mvl role`）。

狀態：**進行緊**。[完整文章](domain-lab.md)。

### 加密黃金映像

喺你 GitHub 帳戶嘅 repository 用 GitHub 免費公開 runner 砌實驗室映像，用一條永遠唔離開你部電腦嘅密鑰加密，公開出去嘅淨係密文，由 app 打開（`mvl golden`）。「檢查下載雜湊」預設開。

狀態：**進行緊**。[完整文章](golden-images.md)。

### 揀 Hypervisor：VMware Workstation 優先，VirtualBox 後備

每次執行，用得到 VMware Workstation 就揀佢，唔得就退返去 VirtualBox，而 `mvl hv` 會話你知會用邊個同點解。

狀態：**已推出**。[完整文章](hypervisor-choice.md)。

### 官方安裝媒體下載同驗證

`mvl media` 會下載官方評估版映像，喺任何機用之前先檢查佢嘅 hash。

狀態：**已推出**。[完整文章](media-verification.md)。

### 全新主機建置收據

`mvl build` 會喺一部乾淨嘅機入面，用一個指定 commit clone 一個 repository，用 `/s` 行佢嘅 `build.bat` 同 `build-installer.bat`，再寫一張收據，入面有 log、產出，同埋建置需要下載嘅每一個相依套件，全部綁定嗰個 commit。

狀態：**已推出**。[完整文章](fresh-build-receipts.md)。

### 安裝程式測試

`mvl install` 會將部機還原返乾淨嘅基線，喺已登入嘅客機 session 入面行你嘅安裝程式，再記低一張連埋客機截圖嘅安裝程式收據。

狀態：**已推出**。[完整文章](installer-tests.md)。

### 私人 repository 用嘅自架 runner

一部實驗機可以幫一個私人 repository 養一個自架 GitHub Actions runner。登記 token 經標準輸入傳入，永遠唔會儲存；如果讀唔到 repository 嘅可見度，就會拒絕開 runner。

`mvl runner convert` 會幫每個 workflow 寫一個 `.lab-runner.yml` 副本，將佢嘅 Windows job 轉去嗰個 runner，補上欠缺嘅 setup action，然後 push，仲可以即刻開始行；原本嘅 workflow 永遠唔會改。

狀態：**已推出**。[完整文章](self-hosted-runners.md)。

### Remote Desktop、SSH、共用資料夾同網絡模式

Remote Desktop 一打開就已經登入好，Linux 機用得 SSH，可以共用主機上面嘅資料夾，而每部機都可以用 NAT、bridged 或者 host-only 網絡行；如果 bridged 地址一直都冇嚟，就會自動退返去 NAT。

狀態：**已推出**。[完整文章](remote-access-and-networking.md)。

### 命令列同鍵盤 TUI

`mvl` 會印出簡短嘅文字行（或者 `--json`）俾 script 同 agent 用，而 `mvl tui` 就係俾人用嘅鍵盤管理介面。

狀態：**已推出**。[完整文章](cli-and-tui.md)。

### 客機 Setup app

喺 Windows 實驗機入面，Setup app 會分六步帶擁有者搞掂工具、登入、共用資料夾同最後檢查，有 Back（返轉頭）、Skip（跳過），重新啟動之後仲可以繼續。安裝係喺排程工作入面行，永遠唔會喺 app 入面行，而且永遠唔會讀任何密碼或者 token。安裝程式會先等網絡，由 Chocolatey 退到 winget 再退到原廠已簽署安裝程式，並記低每樣工具嘅真正原因；Setup 會完整顯示原因、將要靠其他工具嘅標做受阻、淨係重試未裝到嘅嘢、用種子入面擁有者套用咗嘅個人字詞，同埋用柔和玻璃外觀。

狀態：**已推出**。柔和玻璃新外觀同後備安裝程式仲未喺真正 Windows 客機檢查過。[完整文章](guest-setup-app.md)。

## App 同視窗

### Manager、文件閱讀器同建置 GUI

三個桌面 app：管理機器、runner、收據同安裝媒體嘅 manager；一個睇隨附文件嘅閱讀器；同一個會行 repository 嘅建置入口、即時顯示進度嘅建置 GUI。

狀態：**進行中**。三個 app 都開得到；剩低嘅工作喺下面各部分。

### 每個 app 都有首次使用設定精靈

管理器、文件閱讀器同建置工具喺有需要時都會開自己嘅設定流程。客機入面嘅 Setup 有另一個精靈。三個已封裝工具仲要逐個用全新設定試一次，核實設定動作、儲存進度同返回工作區。

狀態：**進行中**。

### 睇下導覽

逐個帶你睇每個 app 真正嘅控制項：提示卡擺喺控制項旁邊，加一個高亮圈，有「第 N 步，共 M 步」、上一步、跳過呢步、下一步同閂。Manager 有一個工作區導覽同每頁一個；建置 app 同文件 app 各有一個。第一次開機設定做完會問你，之後喺設定同 `Ctrl+Shift+F` 隨時都開到。未喺打包版本檢查。

狀態：**進行中**。[完整文章](take-a-tour.md)。

### 自訂視窗外框

冇系統外框嘅視窗，配 Material 3 標題列，最小化、最大化同關閉掣都用得。客機 Setup 而家已經自己畫控制項；Electron app 仍然用緊系統嘅視窗控制覆蓋層。

狀態：**進行中**。

### 分開唔同目的地，唔再係一頁長長

每個 app 將佢嘅工作分做唔同目的地（Machines、Runners、Receipts、Media、Build、Docs、Settings），而每個導覽控制項都做到佢個標籤講嘅嘢。

狀態：**進行中**。

### 誠實嘅空白狀態同真正嘅動作

每個掣都會行真正嘅指令，冇嘢會扮成功，而空白嘅清單會話你知點樣開第一項。唔係即時嘅插圖會標明係示範。

狀態：**進行中**。

### App 入面嘅離線文件

`docs/` 入面每篇英文 Markdown 文章喺建置嗰陣都會打包，喺文件閱讀器同 manager 嘅 Docs 頁冇網都睇得，仲搜尋得。仲欠：一個喺文章或者連結目標冇打包到嗰陣令建置失敗嘅檢查，同埋離線廣東話文章（`.yue.md` 版本只喺網站有）。

狀態：**進行中**。[完整文章](offline-documentation.md)。

### 檢查更新同更新橫額

管理器、建置 app 同文件 app 啟動時都會登記更新處理程式，其後每四個鐘檢查一次；只有已安裝嘅管理器可以套用更新，可攜版嘅建置同文件 app 會照直講唔可以自己更新，並連去發佈頁。管理器會核對更新來源同套件雜湊值，用橫額顯示版本、發佈說明、未簽署提示，以及重新啟動安裝或押後嘅選項。每次發佈都有獨立套件版本。建置期間可以睇到[實際建置階段](update-coming-soon.md)。套用已暫存嘅更新同重新開啟已安裝嘅管理器，仲要做一次完整驗證。

狀態：**進行中**。[完整文章](automatic-updates.md)。

### 第一個畫面顯示版本同建置時間

每個 app 同網站都會顯示行緊嘅版本同嗰個建置幾時整，精確到秒，有時區，資料嚟自建置本身。App 嗰行經共用工具主機喺三個桌面 app 都會載入；建置有記錄 commit 時間就顯示 commit 時間，冇就顯示建置時間。未喺打包好嘅 Windows 版本度檢查過。

狀態：**已推出**。[完整文章](version-on-first-screen.md)。

### 改 app 名

改 app 顯示俾你睇嘅名（視窗標題、側欄、About、通知），撳一下就可以重設。資料夾、安裝程式 id 同更新來源永遠唔會變。三個桌面 app 都有（Tools → App name）；未喺打包版本度檢查過。

狀態：**進行中**。[完整文章](rename-the-app.md)。

## 語言同用字

### 個人用詞檔

載入或者拖放你自己嘅 JSON 用詞檔（`{"schemaVersion": 1, "entries": {...}}`），改 app 同網站上面嘅字眼。佢會完整驗證，淨係留喺你部裝置，永遠唔會傳去任何地方，撳 Clear（清除）就會還原返原本嘅字眼。拖放成功會有個小小嘅慶祝。重複嘅詞語會被拒。管理員 app 幫你開 Windows 機嗰陣，已套用嘅字詞會放入嗰部機嘅種子，客機 Setup app 都會用。同一個詞語用幾種大細楷寫（例如 "Refused" 同 "REFUSED"），唔會再將細楷字變成全大楷。app 入面嘅大細同深度限制同 TUI 仲未做。

狀態：**進行中**。

### 英文、廣東話同雙語模式

一個會記住嘅語言選擇，有英文、香港廣東話同埋喺窄視窗都睇得清楚嘅雙語模式。三個桌面 app 同文件網站都有（Settings 同指令面板）。只有詞句表入面嘅文字先會翻譯；其他文字保持英文。

狀態：**已推出**。[完整文章](language-modes.md)。

### 玩味程度同對話框 emoji

兩條滑桿，每種語言一條，由 1（完全正經）到 5（最搞笑），只改語氣唔改事實，仲有一個開關會喺對話框加一個裝飾 emoji。三個桌面 app 都有；文件網站兩樣都冇。

狀態：**進行中**。[完整文章](playfulness-and-emoji.md)。

### 學校模式

一個共用開關，令每個桌面 app 只用簡單英文，同埋拎走啲玩味嘢，直至用本機 PIN 或密碼再熄返。佢係舒適設定，唔係安全界線。三個桌面 app 都有。未用得 passkey 解鎖（app 冇 WebAuthn relying party），文件網站亦冇學校模式。

狀態：**進行中**。[完整文章](school-mode.md)。

### 語音旁述

一個可以揀用嘅 app 訊息旁述，每種語言有聲音選擇，可以調速度同音調。三個桌面 app 都有。佢仲未會偵測螢幕閱讀器，所以唔會自己收聲；文件網站冇旁述。

狀態：**進行中**。[完整文章](spoken-narration.md)。

### 動作音效

有意義嘅動作同結果會有短短嘅音效，Settings（設定）入面有個掣可以關咗佢哋，亦會尊重靜音同音量。音效引擎已經有咗；將佢接駁去每個 app 同 Settings 仲做緊。

狀態：**進行中**。

### 排程設定

一啲規則，按星期幾同時間轉語言、主題、主色、動畫、顯示名稱同專注模式，三個桌面 app 都有。規則亦可以跟住一份 HTTPS JSON 文件或者一個 Home Assistant 實體，由主程序讀，token 由作業系統密封。文件網站上用瀏覽器自己時鐘嘅規則用得；HTTPS 同 Home Assistant 來源會講明要用桌面 app。

狀態：**已推出**。[完整文章](scheduled-settings.md)。

### 專注同低刺激模式

Focus、Low stimulation、Time awareness、One thing at a time 同 Momentum 各自有開關，預設全部熄，用簡單、唔係醫療嘅字眼形容。三個桌面 app 都有（Tools → ADHD modes）；文件網站一個都冇。

狀態：**進行中**。[完整文章](focus-modes.md)。

### 點心驚喜

啟動嘅時候，桌面 app 間中會顯示一款點心，有英文同廣東話名，同一張嚟自公開點心目錄嘅相。佢永遠唔會搶焦點，首次使用設定期間或者有對話框開住嘅時候唔會出現。三個桌面 app 都有。顯示之前唔會檢查錯誤、更新或者執行緊嘅工作，文件網站亦冇點心驚喜。

狀態：**進行中**。[完整文章](dim-sum-surprise.md)。

## 外觀同手感

### 重要按鈕嘅閃光

每個畫面、表單或者精靈步驟最重要嗰個按鈕會發光，仲有一道慢慢掃過嘅亮光，等你一眼搵到下一步。佢喺動畫編輯器
係獨立一類，減少動畫、低刺激同閂咗動畫嘅時候會停，只留一圈靜止外框。三個桌面 app 已經做好。

狀態：**進行緊**。[完整文章](button-shine.md)。

### Material 3 設計

所有 app 同網站都用 Material 3 嘅顏色 token、字體同形狀，有淺色、深色同跟系統三種主題，同任何主色：七隻預設色（預設係湖水青）、動態彩虹，或者喺共用選擇器揀嘅任何顏色，成套淺色同深色配色喺部機度整。一份逐個畫面記錄每個控制項用咗邊個 Material 3 元件嘅紀錄，仲未做。

狀態：**進行中**。

### 柔和玻璃外觀

每個 app 都係玻璃面板浮喺飄動嘅色彩背景上面，文字、選單同輸入欄後面用加厚玻璃，按鈕有彈性形狀，進度條會流動。共用嗰層同管理工具嘅畫面已經做好；建置 app 同說明 app 嘅畫面跟住做。所有圖示都係一齊附帶嘅 Material Symbols Rounded，工具視窗係一格格工具方塊，指令面板同右鍵選單有圖示快速動作同即時開關。「進行緊嘅操作」每個操作係一張卡，有真實步驟同輸出尾段；安裝媒體頁係一格格有真實狀態嘅卡。詳情睇 [柔和玻璃外觀](soft-glass-look.yue.md)。

狀態：**進行中**。

### 動畫，兼有完整嘅減少動畫路線

周圍都有 Material 動畫，有 Reduce motion（減少動畫）掣，亦會尊重系統設定。每個 app 都有動畫編輯器，可以按種類調時間、緩動同設定檔。安裝用嘅全螢幕成功同失敗動畫已經整好，接駁緊。

狀態：**進行中**。

### 外觀編輯器

主題、種子顏色、動畫同動畫時間而家已經調得。一個逐個元件嘅「Edit appearance」（編輯外觀）編輯器，有字體、密度、字型、預設組合同復原，計劃緊。

狀態：**進行中**。

### 完整顏色選擇器

一個共用嘅連續顏色選擇器，所有揀顏色嘅地方都用佢：成個 app 嘅主色（任何顏色，成套 Material 3 淺色同深色配色喺部機度整，文字保持 4.5:1）、畫筆、排程主色規則、強調色、元素背景同標誌。有 HEX、RGB、HSL、OKLCH 同所有其他寫法、轉換器、對比度檢查、貼上、系統有嘅話仲有滴管、預設色、最近 8 隻色、有名嘅收藏、求其嚟一隻，同埋每個選擇器都有嘅動態彩虹（包括主色，成套配色會轉）。三個桌面 app 同文件網站都有。

狀態：**進行中**。[完整文章](colour-picker.md)。

### 揀標誌

五個內置標誌，加你自己嘅圖片，喺本機解碼同檢查，可以揀填法、縮放同焦點。三個桌面 app 都有。佢只會改 app 頁面入面嘅標誌，唔會改視窗、工作列或者安裝程式圖示，文件網站冇揀標誌功能。

狀態：**進行中**。[完整文章](logo-choice.md)。

### 啱尺寸兼可以調大細嘅面板

選單、彈出框同面板會留喺視窗入面，需要時可以捲動，仲可以用滑鼠或者鍵盤調大細同移位，會記住佢哋嘅大細。

狀態：**進行中**。

### 可以收合嘅搜尋、篩選同統計列

搜尋、篩選同統計列可以摺埋，會記住佢哋嘅狀態，如果有收埋咗嘅篩選仲生效緊，會話你知。收據、執行器、文件閱讀器、更新紀錄同設定歷史嘅搜尋，會摺埋做一個圓形嘅「顯示搜尋」掣；摺埋咗嘅時候，如果搜尋仲喺度收窄個清單，會有一粒 chip 寫住 `Search on: "..."`，撳 `/` 就會返嚟。機器頁嘅篩選 chip 係特登一直顯示。

狀態：**已推出**。

### 無障礙工具選單

每個 app 同網站都有一個選單，有文字大細、對比度、減少動畫、清楚嘅焦點、大啲嘅目標、鍵盤說明同朗讀。網站已經有文字大細同動畫設定。

狀態：**進行中**。

### 網站嘅手機同平板版面

網站由大約 320 px 闊開始已經用得，頁面唔會左右捲動，目標有觸控嘅大細，分頁列會收埋。

狀態：**進行中**。

### 即時圖表

一個共用即時線圖，可以用鍵盤逐點睇，用箭嘴同文字講趨勢，唔會作任何數據點。得一個工具用到，就係 manager 嘅 **Live activity**（每 30 秒讀機器數量，同由收據讀建置時間）。文件閱讀器、建置 GUI 同網站都冇即時圖表。

狀態：**進行中**。[完整文章](live-charts.md)。

## 導覽、搜尋同指令

### 🐤 頁

管理器入面一頁，標籤只係 🐤，顯示每個運行緊嘅工作同佢嘅步驟同時間、排隊、最近失敗咗嘅工作同快速幫助。管理器已經做好。

狀態：**進行緊**。[完整文章](now-page.md)。

### 排隊代替等待

忙緊嘅機器嘅開機、關機同重設會變成排隊按鈕，講明等緊邊個工作，排隊時已經確認，之後自己開始；前置工作失敗就會暫停，有再試一次、即刻運行同取消。管理器機器已經做好。

狀態：**進行緊**。[完整文章](queue-instead-of-wait.md)。

### 分頁

網站第一次瀏覽嗰陣會將每一頁開做分頁，關咗嘅分頁會保持關住，仲有「Open every tab」（打開所有分頁）。Manager 有一條直身分頁列，每部機一個可以關嘅分頁。停泊去任何一邊、New tab（新分頁）目錄、分頁搜尋同大量關閉，仲未做。

狀態：**進行中**。

### 有 regex 建構器嘅搜尋

文件搜尋同指令面板各自有正規表達式工作枱。開啟工作枱可以編輯表達式、睇解說同用示例文字測試，再套用到原本嘅搜尋欄。配對由有時限嘅 JavaScript 背景執行緒處理。比較頁可以用內置嘅 PCRE2 10.49 同獨立旗標，喺同一段測試文字執行原來或轉換後嘅表達式。兩個引擎分別顯示第一個配對或拒絕原因。其他引擎嘅說明只供參考。喺建構頁揀解說詳盡程度，再撳節點隔籬嘅「編輯」可取代嗰段文字。修改無效會保留原來嘅表達式。測試頁可以逐行配對，亦可以用十六進位編輯器查看同修改 UTF-8、UTF-16LE 或 UTF-16BE 位元組。程式碼頁可以按語言同動作編輯原始碼範本，即時預覽。撳「儲存範本」會儲存喺呢部裝置，亦可以還原預設範本。

喺原始碼目錄執行 `node scripts/regex-cli.cjs`，由標準輸入傳入一個 UTF-8 JSON 物件。例如 `{"op":"match","pattern":"^[a-z]+","flags":"i","subject":"Hello"}` 會傳回第一個配對同原文嘅 UTF-16 位置。亦支援 `replace`（加 `replacement`）、`split` 同 `explain`（唔需要 `subject`）。用 `--help` 睇完整上限。成功包括零配對，結束碼係 0；輸入無效係 2，超出資源上限係 3，執行緒無法使用係 4。最多輸入 16 KiB，最多 128 個配對，背景執行時限係一秒。

狀態：**進行中**。

### 指令面板（Ctrl+Shift+F）

`Ctrl+Shift+F` 會打開一個面板，搵頁面、設定同指令，再直接跳過去。網站已經有；app 版本整緊。

狀態：**進行中**。

### 有快速鍵嘅右鍵選單

撳右鍵、Menu 鍵、Shift+F10 或者長按，會為下面嘅元件打開一個選單，每個項目都顯示佢嘅鍵盤快速鍵。三個桌面 app 都有，每個選單最頂都有篩選欄同 regex 建構器。未喺每個介面檢查過唔開選單快速鍵係咪都用得，文件網站冇自訂選單。

狀態：**進行中**。[完整文章](context-menus.md)。

### 清單同結果入面嘅即時控制項

清單、結果同詳細資料面板會顯示真正嘅控制項（一個掣、一個選擇器），而唔係純文字，所以喺顯示嘅地方就可以改數值。機器卡已經帶住佢哋真正嘅動作。

狀態：**進行中**。

### 有引導嘅表格同資訊掣

表格由有效嘅預設值開始，一路打字一路驗證，每個控制項都有一個資訊掣，有簡短解釋同可選嘅引導步驟。開機表格已經有預設組合、驗證同網絡說明。共用嘅引導表格同資訊掣工具（`guidance-registry.js`、`guidance-forms.js`）喺三個桌面 app 都會載入：建置 app 嘅開始、取消、dist 資料夾、即時記錄同記錄編輯器控制項，文件閱讀器嘅搜尋同文章動作，同埋建置同文件 app 設定對話框嘅每個控制項，都有資訊掣、步驟、示範例子同練習區。文件網站冇。

狀態：**進行中**。

### 有解釋嘅設定同快速輸入

每個設定都會解釋佢做啲咩，同埋佢嘅數值係嚟自檔案定係內置預設；任何叫你設定某樣嘢嘅訊息，都會喺原地俾你輸入。三個桌面 app 都有：manager 嘅設定頁，同建置同文件 app 嘅設定對話框，每個設定都講係儲存喺呢部機定係用緊內置預設。建置同文件 app 有一個語言指示，經設定對話框自己嘅掣儲存。嗰兩個 app 其他設定嘅指示同文件網站仲未整。

狀態：**進行中**。

## 安全同確認

### GitHub Actions 停用揭曉

GitHub 回覆話某個用戶、機構或者 repository 停用咗 Actions 嘅時候，每個桌面 app 都會播鼓聲同鑔，然後喺一張等你收埋先消失嘅卡上面顯示帳戶、範圍、GitHub 嘅訊息同點樣修正。Token 永遠唔會去到張卡；閂咗動畫就會跳過鼓聲。

狀態：**進行緊**。[完整文章](actions-disabled-reveal.md)。

### 破壞性動作嘅安全確認

每個會令你冇咗嘢嘅動作都要兩條鎖匙。喺 app 入面，刪除、重設、停機、會先重設嘅 fresh build、改客機密碼（會換咗個 baseline），同埋工具入面每個刪除或者清除，都會開兩步確認：扭兩條鎖匙，再滑到盡；Emergency exit（緊急出口）、Escape 或者撳出面就取消，全程鍵盤都用得。喺鍵盤 TUI，重設、up、停機、fresh build 同刪除會要你撳兩個掣：先撳 1，再撳 2，然後撳 Enter；撳其他掣就取消。唔使打字。喺指令行，`mvl rm` 同 `mvl reset` 要加 `--yes`。

狀態：**已推出**。

### 有真實進度嘅長時間操作

長時間操作會將佢真正嘅輸出串流入一張活動卡，有已用時間同 Cancel（取消），而行緊嘅動作唔可以開兩次。喺失敗旁邊嘅修復說明同即場登入計劃緊。

狀態：**進行中**。

### 元件鎖、解鎖階梯同支援票

純粹玩嘅鎖，可以用 PIN、密碼或者驗證碼鎖任何元件，解鎖階梯喺主程序評分，仲有一個指向資料夾嘅本機 Support Tickets 支援台。明確唔係安全功能。三個桌面 app 都有；文件網站全部冇。

狀態：**進行中**。[完整文章](element-locks.md)。

### 內置驗證器

一個本機 TOTP 同 HOTP 驗證器，用你嘅密語密封，作業系統憑證庫用得嘅話會儲喺嗰度，仲有用 app 內置 QR 編碼器嘅 QR 配對。三個桌面 app 都有（Tools）。匯入 QR 圖片要靠平台嘅條碼偵測器；文件網站冇驗證器。

狀態：**進行中**。[完整文章](authenticator.md)。

### 冇付費牆，冇煩人提示

Material VM Labs 係免費嘅。冇任何購買、捐款提示、叫你評分或者叫你升級嘅煩人嘢。

狀態：**已推出**。[完整文章](no-paywalls.md)。

## 紀錄、歷史同訊息

### 私人問題記錄 repository

自己揀先開嘅管理器失敗分組記錄，清走路徑、地址、token 同密碼，每個鐘最多一次送去你建立或者檢查過嘅私人 GitHub repository，每次都先檢查帳戶、repository 身分、私人可見度同寫入權限。管理器已經做好。

狀態：**進行緊**。[完整文章](private-problem-log.md)。

### 通知同通知中心

訊息會以細細嘅 toast 出現，唔會阻住你做嘢。一個會將已關閉訊息保留落嚟俾你搜尋、而錯誤會一直留到你關咗佢嘅通知中心，已經整好，接駁緊去啲 app。

狀態：**進行中**。

### 可以復原嘅本地歷史

一份只會加嘅本機設定同偏好歷史，可以瀏覽、篩選、復原、重做、還原同匯出。三個桌面 app 都有（Tools → Settings history）。佢只記設定，唔記機器或者收據嘅改動，喺 app 嘅本機儲存保留最新 300 個版本；文件網站上亦有，淨係記嗰個瀏覽器嘅設定。

狀態：**進行中**。[完整文章](settings-history.md)。

### 匯出所有嘢

CLI 加 `--json` 會將每個清單印做 JSON，而收據本身就係 JSON 檔。喺 app 入面用每種合適格式匯出每個清單、log 同紀錄，再加 ZIP 同 7z 壓縮檔，計劃緊。

狀態：**進行中**。

### 大量操作

用點擊、Shift 同鍵盤揀好多項目，睇清楚會發生乜嘢之後一次過處理。Manager 有機器同收據；三個桌面 app 都有通知同大量關閉分頁。安裝媒體、runner 同文件網站仲未可以大量揀選。

狀態：**進行中**。[完整文章](bulk-actions.md)。

### 更新紀錄檢視器

隨附 `CHANGELOG.md` 入面每個版本，連日期、改動同 commit，可以用文字同日期搜尋，三個桌面 app 都有（Tools → Changelog）。更新紀錄暫時得一個未發佈嘅部分，網站只會當普通頁面顯示。

狀態：**進行中**。[完整文章](changelog-viewer.md)。

### 排好版嘅 release notes

供應商文字喺一個安全、隔離嘅檢視入面顯示做排好版嘅 Markdown，冇內容會誠實咁講。共用渲染器已經整好，三個桌面 app 都會載入，但淨係 manager 嘅擴充功能報告有用到。Release notes 仍然喺 app 外面嘅 release 頁打開。

狀態：**進行中**。[完整文章](rendered-provider-text.md)。

### 用你嘅編輯器打開

用你揀嘅編輯器打開 state root、runs 資料夾同收據，或者撳一下用 Visual Studio Code 打開；冇 VS Code 就提供下載頁。三個桌面 app 都有（Tools → External editor）：建置 app 打開儲存咗嘅建置記錄，文件閱讀器打開文章嘅 Markdown 原始檔。網站冇。

狀態：**進行中**。[完整文章](external-editor.md)。

## 內置工具

除非段落另有講明，下面每個工具都可以喺三個桌面 app 嘅 **Tools**（或者指令面板）打開。文件網站一個都冇。

### 虛擬磁碟管理

喺 Windows 上面建立、掛接、調整大細、壓縮、轉換同合併 VHD、VHDX 同 VHD Set 檔，仲有一個快速打包功能，將拖入嚟嘅檔案變成一個驗證過嘅 VHDX。

狀態：**計劃中**。

### 檔案轉換器

一個有可搜尋目錄嘅本機轉換器。圖片（內置解碼器）、文字同結構化資料、Base64、十六進位同二進位文字、ZIP 同 gzip 用得。PDF、Office 文件、音訊、影片、HEIC、TIFF、RAR、7z 同其他列出嘅格式會顯示做唔用得，同埋講明缺少邊個隨附轉換器。

狀態：**進行中**。[完整文章](data-tools.md)。

### Base64 工具

用標準、URL 安全同 MIME 格式編碼同解碼文字、檔案同 `data:` URL，有 SHA-256 來回檢查、儲去同一個資料夾，同可以復原嘅本機歷史。

狀態：**進行中**。未喺打包版本度檢查過。[完整文章](data-tools.md)。

### quicktype studio

一個型別產生器，將 JSON 範例、JSON Schema、TypeScript 宣告或者 GraphQL schema 變成 TypeScript、C#、Python、Go、Rust、Java、Kotlin、Swift 或 JSON Schema（喺呢個 repository 寫，唔係 quicktype 函式庫），加一個有樹狀、程式碼、分割同表格檢視嘅 JSON 編輯器。

狀態：**已推出**。[完整文章](type-generator.md)。

### API 運行機

同 Postman 相容嘅 collection、environment、常用嘅所有認證類型、喺受權限限制嘅 process 入面行嘅
`pm` script、配 data file 嘅 collection runner、用 Newman 選項同報告嘅 `mvl api run`、由 Postman、
OpenAPI、HAR、Insomnia 同 cURL import、十二種語言嘅 code snippet、app 自己嘅唯讀示範 collection、整個 folder 都得嘅 code snippet 產生器、要用先整用完即清並寫 log 檔嘅 container 或 SSH 主機運行、
本機 mock server、WebSocket 同 server-sent events。三個桌面 app 嘅工具同文件網站入面都有（網站會講明瀏覽器嘅限制）；HTTP/2、由 .proto 檔嚟嘅 gRPC 同 MQTT 3.1.1 用得；gRPC reflection 同 MQTT QoS 2 仲未做。

狀態：**進行中**。[全文](api-running-machine.yue.md)。

### 無障礙工具

每個畫面、對話框入面同網站每一頁都有 ♿ 按鈕：字體大細、對比度、減少動畫、粗啲嘅焦點框、大啲嘅按鈕、永遠
唔讀秘密嘅讀出嚟、鍵盤說明同重設；收埋佢要確認，設定可以攞返佢出嚟。未喺打包版本檢查過。

狀態：**進行中**。[全文](accessibility-tools.yue.md)。

### 動作聲效

八個短短嘅合成聲，用喺完成、失敗、確認、拒絕、複製、儲存同復原嘅動作，經一條遵守動作聲效開關、音量滑桿
同專注模式嘅路徑，三個桌面 app 都有。未喺打包版本親耳聽過。

狀態：**進行中**。[全文](action-sounds.yue.md)。

### 喺 GitHub 嘅雲端執行器做 Quick pack

唔喺呢部電腦，改喺公開嘅 Windows 雲端執行器做 Quick pack：兩邊都加密、每段 1.5 GiB、用完即刪嘅臨時
公開儲存庫、裝置代碼登入、事先檢查限制、取消、再試同清理。引擎係 Material File Encryptor 嘅，用固定
commit。仲未由呢度經真嘅執行器行過。

狀態：**進行中**。[全文](remote-quick-pack.yue.md)。

### 路徑拖放幫手

每個資料夾同檔案路徑格仔旁邊都有拖放幫手：主程序確認咗路徑之後，一個啱種類嘅資料夾或者檔案就會
填好格仔；其他嘢會講明原因拒絕，格仔保持原本嘅值。未喺 Windows 由檔案總管真拖過。

狀態：**進行中**。[全文](path-drop-helper.yue.md)。

### 網頁 app 砌建器

拖放工作室，有六十幾個元素、九組嘅檢查器、斷點覆寫、狀態、頁面、主題值、資料集、動作、復原同
重做，產生出嚟嘅專案有自己嘅 Dockerfile、Compose 檔同會存表格嘅 server。三個桌面 app 嘅工具同
文件網站都有。桌面 app 可以一鍵部署去呢部電腦嘅 Docker，有版本、健康檢查同退版；版本比較同還原、Git repository 同專案管理用得；其他目標同 HTML 匯入仲未做。

狀態：**進行中**。[全文](web-app-builder.yue.md)。

### 安裝程式工作室

用一個專案砌 Inno Setup、NSIS、WiX MSI、Squirrel.Windows、自解壓檔同 zip 安裝程式，轉換現有嘅
安裝程式，再用安裝測試證明每個輸出。佢係參考版安裝程式工作室，用固定版本嵌入，三個桌面 app 都喺
工具度喺自己個 sandbox 視窗開。砌要 Windows；仲未喺 Windows 由 Material VM Labs 入面行過。

狀態：**進行中**。[全文](installer-studio.yue.md)。

### 公開建置器

喺工具度用公開儲存庫嘅免費 GitHub runner 建置私人儲存庫：登入、揀儲存庫、轉換佢嘅工作流程、加
密碼值，再建置同下載成品。建置步驟、記錄同成品保持私人；成品以隱藏草稿 release 返嚟。仲未喺
Windows 用打包好嘅 app 真正建置過。

狀態：**進行中**。[全文](public-builder.yue.md)。

### Ollama 管理

一個經 Ollama 本機 API 運作嘅本機模型管理工具：安裝狀態、有進度嘅下載、對話、卸載同刪除，經一個固定嘅本機迴環端點，仲有喺 Windows 一步步安裝嘅程式：Ollama 官方安裝程式要 SHA-256 同 GitHub 公佈嘅摘要一樣、而且簽署係 Ollama 嘅先會行；有齊每個官方模型同 tag、準確大小同每個 tag 有證據嘅適合判斷嘅 Model Store，顯示記憶體偵測，同埋本機 harness 設定檔（只限允許嘅程式、啟動前檢查、快照同還原）。

狀態：**進行中**。[完整文章](ollama-models.md)。

### Minecraft 伺服器管理同世界生成器

喺本機、Docker 或者經 SSH 建立同管理 Java（Vanilla、Paper）同 Bedrock 伺服器，生成世界，同埋匯出或者託管一個可以開機嘅 appliance 映像（Tools → Minecraft servers，三個桌面 app 都有）。未喺每個目標同版本度驗證；Raspberry Pi 映像唔係已驗證、可以開機嘅發行版；訪客白名單自助批准已經有流程、頁面同測試，但要有伺服器插件先可以將個碼俾訪客睇，所以玩家分頁標明咗用唔到。

狀態：**進行中**。[Studio 文章](minecraft-server-studio.md) · [Appliance 文章](minecraft-appliance.md) · [白名單自助批准](minecraft-whitelist-approval.md)。

### 喺截圖上面畫嘢

喺空白畫板或者你打開嘅圖片上面畫嘢，有七枝筆、範圍橡皮擦、重開之後仲喺度嘅復原同重做、儲起嘅版本，同 SVG 或 PNG 匯出。冇內置螢幕截圖；請打開你自己截嘅圖。暫時冇自動測試，亦未做過打包版本測試。

狀態：**已推出**。[完整文章](drawing.md)。

### 擴充功能

一個有版本嘅擴充功能格式（`extension.json`），程式喺獨立程序運行，一行 JSON 入、一行 JSON 出；宣告權限，有新或者改咗嘅權限要你同意；有時間同大細限制；唔會交出任何秘密；有可搜尋嘅管理工具、兩個內置擴充功能，同附範例嘅作者指南。三個桌面 app 都有（Tools → Extensions），每個 app 有自己嘅資料夾同同意紀錄。而家所有 hook 都讀收據或者機器，所以動作只喺 manager 執行；建置同文件 app 可以管理擴充功能，但仲未有自己嘅 hook。

狀態：**進行中**。[作者指南](../extensions/README.md)。

### 狀態頁

三個桌面 app 嘅 **Status** 工具同文件網站嘅 Status 頁，會顯示公開嘅建置同 release 紀錄，連埋佢哋嘅原始碼版本同觀察時間。重新整理只會重新載入打包或者已發佈嘅快照；永遠唔會開始建置。

狀態：**進行中**。[完整文章](public-status.md)。

## 文件網站

### 文件網站

[文件網站](https://ding-ding-projects.github.io/material-vm-labs/) 有首頁、有互動導覽嘅引導任務、每一篇文章、一個設計畫布頁、一個設定頁，而且冇任何網絡資源。佢用 `design/canvases/10-soft-glass` 嘅柔和玻璃風格：Lagoon cyan 主色、喺慢慢飄動嘅色塊上面嘅玻璃面板、浮動嘅首頁卡片，同埋手機版面。首頁有下載區、八篇功能文章同版本嗰行；文章會將截圖放喺框入面，仲會建議跟住睇邊篇。設計畫布頁列出每塊畫布、佢嘅頁同設計板，淨係 repository 入面有嗰塊設計板嘅渲染圖先會顯示圖片，每塊設計板都連去 GitHub 上面嘅檔案。網站嘅動畫設定或者系統嘅減少動畫設定會停晒所有動畫。每個 app 入面嘅功能仲需要喺網站上面有對應嘅版本，而柔和玻璃版網站仲未喺真手機上面檢查過。

狀態：**進行中**。

### 手機大細嘅 PDF 版

成套文件嘅 PDF，每頁係手機大細，有可以撳嘅目錄，同網站一齊建置，附喺 release 上面。

狀態：**已推出**。[完整文章](pdf-edition.md)。

### 每個功能一篇文章

每個已推出或者進行中嘅功能都有自己一篇文章，講行為、設定、錯誤、安全同驗證，最後有建議嘅下一篇文章。佢哋喺呢頁每個狀態旁邊以「完整文章」連住。計劃中嘅功能整好嗰陣先會有文章。

狀態：**進行中**。

### 安裝程式下載掣

淨係當 `site/release-manifest.json` 寫明一個已發佈嘅 release，而佢嘅 Windows 安裝程式下載咗之後同 GitHub 自己公佈嘅 SHA-256 摘要一樣（`node scripts/write-release-manifest.mjs <tag>` 會檢查同寫出嚟），首頁先會有一個直接嘅 **Download <版本> for Windows** 掣。個掣用嗰個檔案自己嘅 release 網址，頁面會顯示檔名、大小、版本、日期同 SHA-256。冇驗證過嘅安裝程式就冇下載掣：頁面會直講，並連去 releases 頁。冇 code signing，頁面亦會講。

狀態：**進行中**。

### 連結預覽

一張真正 app 嘅大圖，同網站每一頁都有完整嘅連結預覽標籤。將 `social-preview.png` 上載做 repository 自己嘅預覽圖，係一個要手動做嘅 GitHub 設定，仲未做。

狀態：**進行中**。[完整文章](link-previews.md)。

### 隨附字型

Roboto Flex 同 Roboto Mono 連埋佢哋嘅授權，同啲 app 同網站一齊附上。一個有 checksum manifest 嘅下載 script 計劃緊。

狀態：**進行中**。

## 建置、安裝同更新

### 建置入口

`build.bat` 同 `build-installer.bat` 由一份 Windows checkout 一路整到出啲 app 同安裝程式，用 `/s`、`--silent` 或者 `SILENT=1` 可以靜默咁行，而且會將真正嘅 exit code 照樣傳返出嚟。

狀態：**已推出**。[完整文章](build-entry-points.md)。

### 一個指令全新建置兼執行

`.\build.bat --run` 會先建置，成功後先交畀啟動腳本。腳本會核對產出同已提交嘅原始碼係咪一致，再開啟管理器。喺全新 Windows 上攞齊相依套件並啟動建置好嘅管理器，仍然需要驗證。

狀態：**進行中**。[完整文章](fresh-build-and-run.md)。

### 相依套件下載器

`download-dependencies.bat` 同 `download-dependencies.sh` 會將鎖定咗嘅相依套件下載去一個每個用戶獨立嘅資料夾，逐個對 SHA-256 digest，兩個建置 script 都會叫佢。Git 同 .NET SDK 喺記錄到佢哋嘅 digest 之前，淨係會偵測。

狀態：**進行中**。[完整文章](dependency-fetcher.md)。

### Squirrel 安裝程式，冇簽署

啲 app 用 Squirrel.Windows 安裝（`Setup.exe`、`RELEASES` 同完整套件）。乜都冇 code signing，release notes 亦都會講明。

狀態：**已推出**。[完整文章](squirrel-installer.md)。

### 所有嘢都隨附

啲 app 自己帶齊需要嘅嘢，冇網都用得。Hypervisor 係外部產品，亦會清楚講明係外部產品。

狀態：**進行中**。

### App 圖示

每個 app 同安裝程式都有一個真正嘅圖示，全部由同一個來源檔產生。

狀態：**進行中**。

## Release

### Release workflow

GitHub Actions 每次 push 都會建置，再發佈有 tag 嘅 release，入面有啲 app、安裝程式、zip、checksum 同 PDF 文件。

狀態：**進行中**。

### Release 時間、行數同代號

Release notes 會記錄準確嘅開始、完成時間同用咗幾耐、個項目嘅行數、一個由同一個數字計出嚟、標明係估算嘅人手所需時間，同埋版本旁邊一個點心代號。

狀態：**進行中**。[完整文章](human-time-estimate.md)。

### 截圖同螢幕錄影

README 同網站會顯示由一個已知 commit 建置出嚟嘅 app 嘅每個畫面真實截圖，同一段真正由頭行到尾嘅短錄影。

狀態：**進行中**。已經有三張截圖，用範例資料整出嚟。錄影腳本（`scripts/record-app.mjs`）寫好咗，但未喺 Windows 桌面行過，所以未 commit 任何錄影。[錄影文章](screen-recording.md)。

### 版面探測矩陣

每個 app 畫面同三頁網站，喺正常同最窄闊度、四個縮放、三種語言同兩個主題之下，量度頁面超出、跑出視窗嘅元素、被切走嘅文字同重疊嘅目標，收據放喺 `verification/layout/`。

狀態：**進行中**。用替身橋接喺無畫面 Chromium 度行；仲有問題要修，亦未探測打包好嘅 Windows app。[完整文章](layout-probe.md)。

## Repository 紀錄

### Repository 操作技能

`.claude/skills/material-vm-labs-operations/SKILL.md` 記低真正嘅建置、測試、發佈、驗證同復原方法。

狀態：**進行中**。[完整文章](operational-skill.md)。

### 討論區同連結嘅項目板

每個工作一個持續進度討論、每個發佈一個公告、最新嗰個置頂，同埋一個連結到 repository 嘅 GitHub Project，附表格同唯讀檢查腳本。

狀態：**等緊擁有人**：GitHub 上面乜都未建立。[完整文章](github-records.md)。

### Roadmap 清單

[ROADMAP.md](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/ROADMAP.md) 係一張清單，同呢頁上面嘅狀態一一對應。

狀態：**已推出**。[完整文章](repository-records.md)。

### Repository 入面嘅設計檔

Material 3 設計畫布放喺 `design/canvases/`。

狀態：**已推出**。[完整文章](repository-records.md)。

### 冇 HTTP API

Material VM Labs 冇 HTTP API，所以冇 Postman collection。

狀態：**已推出**。[完整文章](repository-records.md)。

### README 版面同社群檔案

一份簡短嘅 README，有可以收合嘅參考部分，再加 CONTRIBUTING、SECURITY 同 CODE_OF_CONDUCT 檔案。LICENSE 檔要等擁有者揀好授權先有。

狀態：**進行中**。[完整文章](readme-and-community-files.md)。

### 貢獻者指南同交接筆記

一份 `AGENTS.md` 指南，同一份講事實嘅 `HANDOFF.md`，寫明改咗啲咩、點樣檢查過同仲有咩未做，再加 `CLOSEOUT_PROMPT.md` 俾下一個人接手未完成嘅工作。

狀態：**已推出**。[完整文章](handoff-and-contributor-guide.md)。
