# 管理實驗機

| 指令 | 效果 |
| --- | --- |
| `mvl ls` | 每部實驗機，連埋項目、hypervisor、狀態、電源同自架 runner 數目 |
| `mvl up <name>` | 最快嘅方法：未有就建立，有就還原返基線再開機 |
| `mvl start <name>` | 開機，等埋客機工具 |
| `mvl stop <name> [--hard]` | 正常關機（五分鐘後強制斷電），或者直接拔插頭 |
| `mvl reset <name> --yes` | 返去 `mvl-baseline`，之後喺入面做過嘅嘢全部唔要；要加 `--yes` |
| `mvl rm <name> --yes` | 移除自架 runner 登記、部機、磁碟、快照、憑證同資料夾 |
| `mvl shot <name> [file]` | 客機畫面截圖 |
| `mvl ip <name>` | 佢嘅 IP 地址（`mvl ls` 都有顯示） |
| `mvl rdp <name>` | 已經登入咗嘅 Remote Desktop：客機憑證會為嗰個地址儲喺你嘅 Credential Manager，`mvl rm` 會移除佢 |
| `mvl net <name> bridged` | 喺你個 LAN 上面有自己嘅地址，唔用 NAT；3 分鐘內攞唔到地址就自己退返去 NAT |
| `mvl tui` | 鍵盤管理介面：`n u s t r b d i w g h x l ? q` |

## 喺 manager 入面

機器頁顯示嘅清單同 `mvl ls` 一樣，每部機一張卡。

- **頂部列：**頁面標題連即時數目（行緊、得閒、養緊 runner），然後係搜尋同佢嘅 `.*` 正規表達式建立器、**Commands**（指令，`Ctrl+Shift+F`）同 **Export**（匯出）。
- **篩選晶片：**All（全部）、Running（行緊）同 Runners，每個都有數目，永遠都睇得到。上一次全新建置嘅結果放喺同一行最尾。
- **每張卡：**部機嘅名，底下係佢嘅狀態同項目，佢嘅地址（有地址就有個複製掣）同網絡模式，跟住係上一次建置、hypervisor 同大小、幫邊個開同佢嘅共用資料夾。
- **動作：**Open（打開）、Stop（停機）、Reset（還原）、Shared folder（共用資料夾）同 Fresh build（全新建置）係同一行嘅純文字掣。最尾嗰個填滿嘅掣係主要動作：行緊嗰陣係 **Remote Desktop**（Linux 機就係 **SSH**），熄咗嗰陣係 **Start**（開機）。⋮ 掣同右撳會打開有齊所有動作同快捷鍵嘅選單。

## 網絡模式

| 模式 | 意思 |
| --- | --- |
| `nat`（預設） | 喺你部電腦後面嘅私人地址；上到網；淨係呢部電腦去到佢 |
| `bridged` | 喺你個 LAN 上面有自己嘅地址，好似另一部電腦咁；攞唔到地址就退返去 NAT |
| `hostonly` | 淨係呢部電腦同其他實驗機；冇上網，所以建置下載唔到相依套件 |

## 客機登入

客機帳戶預設係 `mvlbuilder`，密碼 `1234`（你嘅預設）。用 `--user` 同 `--password-stdin` 揀你自己嘅，或者用 `--random-password`。用預設密碼加 `bridged` 嘅話，你 LAN 上面任何人都可以經 Remote Desktop 登入嗰部客機，`mvl` 會講明。

可以同時有幾部實驗機，例如每個項目一部。每部都喺 `%LOCALAPPDATA%\MaterialVmLabs\vms\<name>` 底下有自己嘅資料夾。

任何指令加 `--json` 就會得到一行精簡嘅 JSON，agent 應該用呢個。
### 做緊工作嗰陣閂 manager

有操作進行緊嗰陣閂 manager，操作會喺背景繼續行。雙擊通知區域嘅圖示、用佢嘅 Open（打開）指令，或者再開一次 manager，就會返去同一個視窗同佢嘅進度。操作完咗之後，離開就會正常閂 manager。

有嘢做緊但想離開，可以用通知區域嘅 Quit（離開），或者執行 `"Lab machine.exe" --quit`。兩樣都會先問你：Keep running（繼續行），定係 Cancel jobs and quit（取消工作再離開）。取消咗嘅工作會記做未完成。

閂去背景撐唔過作業系統關機或者強制終止程序。中斷之後再試之前，先睇吓部 VM 記低咗嘅狀態。
