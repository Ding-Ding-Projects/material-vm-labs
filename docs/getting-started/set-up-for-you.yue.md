# 幫你開一部實驗機

實驗機要麼係**幫你**開，要麼係**幫 Claude** 開。分別決定咗入面有啲咩。

| | 幫你 | 幫 Claude |
| --- | --- | --- |
| Git、Chocolatey、Node.js、GitHub CLI | 預先裝好 | 冇裝（一部乾淨嘅全新主機） |
| Codex 桌面版同 CLI | 預先裝好 | 冇裝 |
| 第一次登入時嘅 Setup app | 有，連埋官方登入 | 永遠冇 |
| 同呢部電腦共用嘅資料夾 | 有，準備好就喺呢度打開 | 冇 |

幫 Claude 開嘅機係刻意保持乾淨：佢存在嘅目的，係證明 `build.bat` 同安裝程式喺一部全新 Windows 主機上面會自己下載晒所有相依套件。佢永遠唔會有 Setup 或者登入。

## 開一部

喺 manager：撳 **+ Create a new one**（開新機），喺 *Who uses it*（邊個用）底下揀 **You**（你）。工具同共用資料夾嘅開關一開始係開住嘅；唔想要就熄咗佢。

喺主控台：

```bat
mvl new proof-4 --for you
```

`--for` 喺主控台預設係 `you`，用 `--json` 嗰陣預設係 `agent`（Claude 就係咁樣叫佢）。`--no-tools`、`--no-share`、`--tools` 同 `--share` 會蓋過預設值。`--no-open` 會喺部機準備好嗰陣，跳過喺呢部電腦打開共用資料夾。

## 客機入面會發生咩事

喺無人值守安裝期間、影乾淨基線之前，客機會行 `C:\MaterialVmLabs\guest-tools.ps1`：

1. 經 HTTPS 用 Chocolatey 官方安裝腳本裝 Chocolatey。
2. Git（`choco install git`）、Node.js LTS 同 GitHub CLI（`gh`）。
3. Codex CLI：`npm install -g @openai/codex`。
4. Codex 桌面 app：`winget install --id 9PLM9XGG6VKS -s msstore`，即係 OpenAI 為 Microsoft Store 套件寫明嘅方法。

每一步都會將結果記入 `C:\ProgramData\MaterialVmLabs\setup-state.json`；完整日誌係 `C:\ProgramData\MaterialVmLabs\guest-tools.log`。因為全部都喺基線之前發生，還原會保留啲工具，淨係唔記得登入。

## Setup 同登入

你第一次登入嗰陣，**Material VM Labs Setup** app 會打開（之後喺開始功能表嘅 *lab machine Setup* 可以再開）。佢會顯示每個工具嘅狀態，同埋有兩個登入：

- **Codex**：打開桌面 app，或者一個行緊 `codex login` 嘅主控台，佢會喺瀏覽器打開官方登入頁。
- **GitHub**：一個行緊 `gh auth login --web` 嘅主控台，佢會顯示一個一次性代碼再打開 GitHub 嘅裝置頁。

你喺官方頁面自己打密碼。Setup 永遠唔會睇到、儲存、複製或者傳送任何密碼或者 token；佢淨係讀 `codex login status` 同 `gh auth status` 嘅 exit code。

**唔覺意閂咗？**安裝係喺佢哋自己嘅工作（`\MaterialVmLabs\Guest Tools`）入面行，唔係喺 Setup 入面。安裝到一半閂咗 Setup，安裝會繼續；再開 Setup，佢會顯示 *Resumed*（已繼續）橫額，由同一步繼續。**Retry**（再試）會為失敗咗嘅嘢重新行嗰個工作。

## 共用資料夾

| 邊一邊 | 路徑 |
| --- | --- |
| 呢部電腦 | `<MVL_HOME>\shared\<name>` |
| VMware 客機 | `\\vmware-host\Shared Folders\<name>` |
| VirtualBox 客機 | `\\VBOXSVR\<name>` |

客機桌面會有一個 *Shared with host*（同主機共用）捷徑。`mvl share <name>`（或者 manager 入面嘅 **Shared folder**（共用資料夾）掣）會喺呢部電腦打開佢。報廢部機會保留個資料夾同入面嘅檔案。
