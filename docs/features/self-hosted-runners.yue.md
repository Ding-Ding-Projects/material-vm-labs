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

## 公開專案點揀建置執行器

建置、發佈同文件建置會喺排程前揀合資格而且空閒嘅執行器。拉取要求同其他唔屬於受信任主分支嘅事件，會用 GitHub 託管嘅 Windows 2025 x64 或 Ubuntu 24.04 x64。文件部署有自己嘅權限，只會喺託管 Ubuntu 上運行。一般化映像建置只會用即用即棄嘅託管 Ubuntu 24.04，並喺騰出磁碟空間前檢查執行環境。

專案擁有人可以啟用專用執行器群組。群組嘅名稱必須係 `mvl-public-build`，只限呢個儲存庫同受保護 `main` 上獲批嘅工作流程使用。`MVL_PUBLIC_RUNNER_GROUP_ID` 指定群組編號。GitHub CLI 會核對儲存庫同組織清單、群組存取權、執行者權限、作業系統、架構、隔離標籤同即時可用容量。實際工作同時指定群組同平台標籤。私人儲存庫專用嘅實驗室執行器唔會獲選。

如果權限不足、標籤含糊或者未能證實容量，工作會選用指定版本嘅託管執行器。清單係檢查嗰刻嘅狀態。執行器之後可能忙碌或者離線，工作會等返獲批嘅群組，唔會轉去其他群組。

正常 `main` 推送同手動執行可以用預設唯讀工作流程權杖查詢執行器總數，即使 `main` 未受保護亦可以嘗試。摘要會列出託管平台同已核實嘅數目，或者清單存取限制。拉取要求會略過清單查詢。

需要專用群組時，先將 `runner-inventory` 環境限制喺受保護嘅 `main`，再設定群組編號。如有需要，喺嗰個環境設定 `MVL_PROTECTED_RUNNER_INVENTORY_READ_TOKEN`，只授予讀取儲存庫管理資料同組織執行器清單所需嘅權限。唔好將呢個權杖放入儲存庫層級嘅祕密設定。只有託管 Ubuntu 上嘅專用選擇程序會使用佢，唔會更改執行器註冊、標籤或群組設定。

## 建議文章

- [登記自架 runner](../runners/register.md)
- [安全模型](../reference/security.md)
- [一個指令開一部實驗機](lab-machines.md)
