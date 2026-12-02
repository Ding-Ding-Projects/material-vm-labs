# 命令列同鍵盤 TUI

`mvl` 會印出簡短嘅文字行或者 JSON 俾 script 同 agent 用，而 `mvl tui` 就係俾人用嘅鍵盤管理介面。

狀態：**已推出**。

## 佢做啲咩

每個指令都喺 Windows 原裝嘅 PowerShell 5.1 上面行得。`--json` 會印出一個精簡嘅 JSON object，錯誤就係 `{"ok":false,"error":"..."}`。Exit code 係 `0` 完成、`1` 有問題（包括建置失敗）同 `2` 用法唔啱。`mvl tui` 用單一個掣就可以行同樣嘅指令。

## 點樣用

用 Setup 安裝 Material VM Labs 就會自動將 `mvl` 放入你個 PATH，唔使管理員批准。開個新終端機打 `mvl` 就得。更新之後個指令會跟住用最新版本，解除安裝就會自動拎走。淨係改你自己嘅用戶 PATH：只會加一次一個項目，其他項目嘅次序同變數全部照舊。Portable 版唔會改 PATH。

如果其他程式已經有 `mvl` 指令，Setup 會保留原有指令。指令登記失敗都唔會阻礙安裝，原因可以喺 `%LOCALAPPDATA%\MaterialVmLabs\install.log` 睇到。下次開啟或者更新已安裝嘅管理程式時，程式會再試登記。解除安裝只會移除 Setup 自己新增嘅 PATH 項目。

如果係由 source checkout 行：

```bat
mvl.bat install-cli
```

```bat
mvl ls --json
mvl tui
```

`install-cli` 會喺 `%LOCALAPPDATA%\Microsoft\WindowsApps` 寫一個 `mvl.cmd` shim；佢唔會改 PATH。兩樣都有嘅話，PATH 入面排先嗰個會行。

## 點樣檢查過

改 PATH 嗰部分有測試，喺臨時 registry key 上面行（好長嘅 PATH、冇 PATH、保留變數、唔重複、原封不動咁移除），launcher 亦用 app 入面真嘅原始碼行過。未試過喺 Windows PC 用建置好嘅 Setup 檢查。

每次建置都會行 PowerShell 測試套件。佢仲未有喺真正 Windows 主機上面行建置好嘅 release 嘅檢查紀錄；呢樣列咗喺 roadmap 嘅「Not yet verified」（未驗證）入面。

## 建議文章

- [CLI](../reference/cli.md)
- [管理實驗機](../getting-started/manage.md)
- [一個指令開一部實驗機](lab-machines.md)
