# 點樣睇收據

`receipt.json`（schema `material-vm-labs/fresh-build-receipt/1`）：

| 欄位 | 意思 |
| --- | --- |
| `verdict` | 淨係每個入口程式都以 0 結束先會係 `passed` |
| `repository`、`commit` | 全新 clone 嗰個準確 commit |
| `remoteHeadAtRun` | 運行嗰陣遠端預設分支嘅 head，咁過時嘅 `--ref` 就一眼睇得出 |
| `entrypoints[]` | 每個入口程式、exit code、分鐘數同日誌檔 |
| `guestElevated` | 客機建置有冇用管理員權限運行 |
| `machine` | 名、hypervisor 同版本、基線、還原標記、RAM、vCPU、網絡、TPM 模式、客機作業系統、`tpmPresent`、`secureBoot`，同埋基線預先裝咗啲咩 |
| `media` | ISO 檔、SHA-256、Microsoft 主機、簽名結果 |
| `dependenciesAcquired` | 新出現喺 PATH 上面嘅工具、裝咗嘅程式、加咗嘅 Chocolatey 套件、新嘅 PATH 項目 |
| `artifacts[]` | 每個產出嘅安裝程式、套件或者壓縮檔，連埋位元組數同 SHA-256 |

## 收據證明到同證明唔到嘅嘢

佢證明呢個準確嘅 commit 喺一部 Windows 11 機入面建置到，而部機係由一次冇任何開發相依套件嘅乾淨無人值守安裝開始。佢係全新環境嘅證明，同你自己主機上面嘅證明分開報告；兩樣都唔可以代替對方。Hypervisor 嘅客機工具會喺客機入面（檔案就係靠佢哋出入），亦都列咗喺 `ready.json`。
