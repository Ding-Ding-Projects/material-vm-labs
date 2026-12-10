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

## 將你嘅 workflow 轉去喺佢上面行

加一個 runner 唔會改任何 workflow。`mvl runner convert` 幫你做，而且唔會掂原本嘅檔案：每個有 Windows job 嘅 workflow 旁邊，會寫一個叫 `<name>.lab-runner.yml` 嘅副本。

```bat
mvl runner convert proof-1 --repo owner/name            :: copy, commit and push the copies to the default branch
mvl runner convert proof-1 --repo owner/name --run      :: ...and start each copy on the lab machine runner
mvl runner convert proof-1 --repo owner/name --push branch   :: commit on mvl/lab-runner-workflows and open a pull request
mvl runner convert proof-1 --repo owner/name --install-deps --run   :: also install the guest tools inside proof-1 first
```

每個副本入面：

- Windows job 會轉去 `[self-hosted, windows, material-vm-labs, ...]`，加埋部機自己嘅標籤。如果係 matrix，例如 `os: [windows-latest, ubuntu-latest]` 配 `runs-on: ${{ matrix.os }}`，就淨係轉 Windows 嗰啲，加嘅 setup 步驟亦淨係喺 Windows 行。Linux 同 macOS job、其他表達式、runner group，同埋本身已經喺自架 runner 嘅 job，會保留原本嘅 runner，輸出會講原因。
- GitHub 託管嘅 Windows 映像本身有 Node.js、Python、.NET 同 Java，新嘅實驗機冇，所以一個轉咗嘅 job 如果用到佢哋但冇設定，就會喺第一步加官方嘅 setup action（`actions/setup-node`、`setup-python`、`setup-dotnet`、`setup-java`、`setup-go`）。
- 冇 setup action 嘅工具，例如 Visual Studio Build Tools、CMake、PowerShell 7、Git Bash、WiX、NSIS、Inno Setup、7-Zip、GitHub CLI、Rust、Ruby 或者 PHP，會列出嚟。加 `--install-deps` 就會喺實驗機入面裝，每樣先試 winget 再試 Chocolatey，裝完搵到先算；每樣工具嘅結果（用咗邊條路，或者每條路嘅結束碼）會由客機讀返出嚟。Docker（要巢狀虛擬化）、vcpkg（係一個 Git checkout）同 Chocolatey 本身，會講清楚原因。
- 副本淨係手動開始先會行（`workflow_dispatch`，保留原本有嘅 inputs），所以永遠唔會同原本嗰個一齊行兩次。`--triggers keep` 就會保留原本嘅觸發條件。

再行一次指令就會更新副本；冇變嘅副本唔會再 commit。push 永遠唔會強制：俾人拒絕就會停低講原因，push 咗嘅 commit 會由 GitHub 讀返出嚟核對。`--run` 要副本喺預設分支，因為 GitHub 淨係由嗰度開始手動 workflow。轉換用 Node.js 行；冇嘅話會先下載鎖定咗、驗證過嘅版本。同 `mvl runner add` 一樣，淨係接受私人 repository。


喺 manager，**Runners → Run a repository's workflows on a lab machine** 用選擇器做同一樣嘢：repository、
Windows 實驗機、副本嘅觸發條件，同埋點樣處理副本。**Preview the copies** 淨係喺一個私人 checkout
入面寫副本，逐個 workflow 列出轉咗嘅 job 同保留原本 runner 嘅 job，同埋實驗機需要嘅工具；乜都唔會
離開呢部電腦。**Convert and push** 同 **Convert and open a pull request** 會先要兩條鎖匙確認，即時顯示
指令嘅輸出，同埋顯示由 GitHub 讀返嘅 commit。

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
