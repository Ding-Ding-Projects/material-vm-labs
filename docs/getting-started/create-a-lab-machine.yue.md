# 開一部實驗機

```bat
mvl new proof-1 --project my-repo
```

選項：`--hv auto|vmware|virtualbox`、`--mem 8192`、`--cpus 4`、`--disk 96`、`--net nat|bridged|hostonly`、`--user`、`--password-stdin`、`--random-password`、`--require-tpm`（強制用 VirtualBox，佢有真正嘅虛擬 TPM）。

## 會發生咩事

1. **Hypervisor**：如果裝咗 VMware Workstation 而 `vmrun` 有回應，就用佢；否則用 VirtualBox。兩個都冇裝嘅話：`mvl hv install --approve` 會經 Chocolatey 安裝 VirtualBox，原生嘅 UAC 提示由你回應。冇 `--approve` 乜都唔會裝。
2. **安裝媒體**：由 Microsoft 下載官方嘅 Windows 11 Enterprise 試用版 ISO 再核實（見[安裝媒體同核實](../reference/media-and-verification.md)）。
3. **應答檔**：用受追蹤嘅範本產生 `autounattend.xml`，入面有客機帳戶（`--user`，預設 `mvlbuilder`）同密碼（`--password-stdin`、`--random-password`，預設 `1234`）。密碼淨係以 DPAPI blob（`guest-credential.dpapi`）儲喺部機嘅資料夾，得你嘅 Windows 使用者讀到。第一次登入嗰陣會開 Remote Desktop。
4. **Seed image**：應答檔加 `mvl\firstlogon.ps1` 會放入一個用 Windows IMAPI2 API 整嘅細 ISO，咁兩個 hypervisor 都讀到。
5. **安裝**：部機會由安裝程式開機；`mvl` 會用六秒內撳六下掣回應 "press any key" 提示，之後就唔再理個客機。
6. **第一次登入**：裝好客機工具，客機入面嘅睡眠會熄咗，準備狀態寫入 `C:\MaterialVmLabs\ready.json`，通知主機，然後客機關機。
7. **基線**：卸除安裝媒體，刪除 seed image（入面有編碼過嘅密碼），再影 `mvl-baseline` 快照。狀態變成 `ready`。

一般要 25 至 50 分鐘。每五分鐘會儲一張客機截圖去部機嘅 `provisioning\` 資料夾，`mvl shot <name>` 可以隨時影一張。

## 如果失敗

狀態會變成 `failed`，錯誤會儲喺 `vm.json`，仲會儲一張 `failure.png` 截圖。`mvl rm <name> --yes` 會清理得乾乾淨淨。
