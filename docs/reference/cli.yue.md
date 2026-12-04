# CLI

`mvl.bat <command>`（行咗 `mvl.bat install-cli` 之後就可以直接打 `mvl`）。用 Windows 原裝嘅 PowerShell 5.1 就行到。

| 指令 | 用途 |
| --- | --- |
| `hv` / `hv install --approve` | 顯示揀咗邊個 hypervisor／得到你同意先安裝 VirtualBox |
| `media [--force]` | 下載或者重新檢查官方 ISO |
| `new <name> [opts]` | 無人值守咁建立到 `mvl-baseline`；`--net nat|bridged|hostonly`、`--user`、`--password-stdin`、`--random-password`（預設客機密碼係 `1234`） |
| `ip <name> [--wait s]` | 實驗機嘅 IP 地址 |
| `rdp <name> [--no-launch]` | 喺客機開 Remote Desktop，幫嗰個地址儲低客機憑證，再開 `mstsc` |
| `install <name> --file Setup.exe [--args "..."] [--wait 60] [--evidence dir]` | 由乾淨基線喺已登入嘅客機行一個安裝程式（或者 `.msi`）；安裝收據有 exit code 同新資料夾，再加一張客機截圖 |
| `passwd <name>` | 由標準輸入俾新嘅客機密碼；用佢重新影乾淨基線（登記咗自架 runner 嗰陣會拒絕） |
| `net <name> nat|bridged|hostonly` | 關機嗰陣轉網絡模式；還原之後都保留；bridged 攞唔到地址就退返去 NAT |
| `up <name> [--project p] [--no-reset]` | 未有就建立，有就還原再開機 |
| `ls`、`start`、`stop [--hard]`、`reset`、`rm --yes` | 生命週期 |
| `build <name> --repo o/n [--ref] [--entry] [--evidence] [--no-reset]` | 全新環境建置 |
| `runner add|rm <name> --repo o/n [--labels]` | 私人 repository 嘅自架 runner（token 由 stdin 入） |
| `shot <name> [file]` | 客機截圖 |
| `tui` | 鍵盤管理介面 |
| `install-cli` | 喺 `%LOCALAPPDATA%\Microsoft\WindowsApps` 放一個 `mvl.cmd` shim |

全域選項：`--json` 會印出一個精簡嘅 JSON 物件（錯誤會係 `{"ok":false,"error":"..."}`）；`--home <dir>` 設定狀態根目錄。

Exit code：`0` 做完，`1` 有問題（包括建置結果係失敗），`2` 用法唔啱。
