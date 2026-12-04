# 喺全新環境做建置

```bat
mvl build proof-1 --repo owner/name --ref <sha> --entry build,build-installer --evidence evidence\receipts
```

1. 喺主機上面為個 repository 做一個**全新 clone**（用 HTTPS，你自己嘅 `git` 憑證留喺主機），checkout 去 `--ref` 或者預設分支嘅 head，再壓縮做 zip。
2. 實驗機會**還原返 `mvl-baseline`**（用 `--no-reset` 可以跳過）再開機。
3. 個 zip 同 `run-build.ps1` 經 hypervisor 嘅客機通道抄入去。
4. 喺客機入面，`run-build.ps1` 會記低已安裝嘅程式、PATH 項目、PATH 上面嘅工具同 Chocolatey 套件；逐個入口程式用 `<entry>.bat /s` 加 `SILENT=1` 去行，一失敗就停；再記錄多次所有嘢；然後收集建置期間寫出嚟嘅安裝程式、套件同壓縮檔（最多抄 1.5 GB，每個都計 hash）。
5. 日誌、`result.json` 同產出物會返去 `%LOCALAPPDATA%\MaterialVmLabs\runs\<run-id>\`，然後寫低 `receipt.json`。`--evidence <dir>` 仲會將收據同日誌抄去嗰度。

淨係每個入口程式都過晒，exit code 先會係 0。

## 客機入面嘅權限提升

客機程式經 hypervisor 嘅客機操作，用產生出嚟嘅 `mvlbuilder` 帳戶運行。收據嘅 `guestElevated` 欄位會記低嗰個 token 有冇提升權限。冇任何嘢會喺客機調低 User Account Control；一個要管理員權限但冇提升權限咁行嘅建置，會照實報返當時發生咗咩。
