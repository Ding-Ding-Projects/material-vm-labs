# 私人 repository 用嘅自架 runner

一部實驗機可以幫你其中一個私人 repository 養一個 GitHub Actions runner。

狀態：**已推出**。

## 佢做啲咩

喺客機入面，會下載最新嘅 `actions/runner` release，用 release notes 對一次佢嘅 SHA-256，再登記做一個服務。標籤係 `self-hosted`、`Windows`、`X64`、`material-vm-labs`、`mvl-<project>`，同埋你自己加嘅任何標籤。養緊 runner 嘅機永遠唔會俾 `mvl build` 或者 `mvl up` 還原，所以個 runner 永遠唔會變成孤兒。

## 點樣用

```bat
gh api -X POST repos/owner/name/actions/runners/registration-token --jq .token | mvl runner add proof-1 --repo owner/name
mvl runner rm proof-1 --repo owner/name
```

喺 workflow 用 `runs-on: [self-hosted, windows, material-vm-labs]`。

## 安全

淨係接受私人 repository：`mvl` 會用 `gh` 讀 repository 嘅可見度，其他一律拒絕，包括讀唔到可見度嘅 repository。登記 token 由標準輸入傳入，淨係經 hypervisor 嘅記憶體內客機變數去到客機，用完就清除，永遠唔會寫入檔案或者 log。

## 點樣檢查過

佢仲未有喺真正 Windows 主機上面行建置好嘅 release 嘅檢查紀錄；呢樣列咗喺 roadmap 嘅「Not yet verified」（未驗證）入面。

## 呢個公開 repository 點揀 runner

建置同發佈用 GitHub 託管嘅 x64 映像 `windows-2025`。建置同部署文件就用
`ubuntu-24.04`。GitHub 直接將四個工作排入呢啲受支援嘅映像，唔使等實驗機上線。
映像系列用名稱鎖定，入面預裝嘅軟件仍然由 GitHub 更新。

改動或者手動啟動呢啲 workflow 之前，先查 Actions 有冇開，同埋有冇自架 runner
或者 runner 群組可以服務呢個 repository。如果清單係空嘅或者睇唔到，就繼續用
指定嘅 GitHub 託管映像。即使私人實驗室嘅 runner 在線，呢個公開 repository 都會用
託管映像。Pull request 建置只有讀取 repository 嘅權限。工作開始之後，可以喺
Actions 工作紀錄核對實際用咗邊個映像。

## 建議文章

- [登記自架 runner](../runners/register.md)
- [安全模型](../reference/security.md)
- [一個指令開一部實驗機](lab-machines.md)
