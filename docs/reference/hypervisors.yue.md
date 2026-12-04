# Hypervisor

| | VMware Workstation（首選） | VirtualBox（後備） |
| --- | --- | --- |
| 幾時揀佢 | 裝咗、`vmrun list` 有回應，而且有 `windows.iso` 工具媒體 | 冇 VMware 或者用唔到 |
| 韌體 | UEFI 加 Secure Boot | UEFI 加 Secure Boot（已登記 Microsoft 金鑰） |
| TPM | **自動化加唔到 vTPM**（見下面） | 真正嘅虛擬 TPM 2.0 |
| 磁碟／匯流排 | NVMe，可以變大嘅 `.vmdk` | SATA，動態 `.vdi` |
| 客機通道 | VMware Tools、`vmrun` 客機操作、`guestinfo` 變數 | Guest Additions、`guestcontrol`、客機屬性 |
| 截圖／按鍵 | `vmcli MKS captureScreenshot` / `sendKeySequence` | `controlvm screenshotpng` / `keyboardputscancode` |

## VMware 虛擬 TPM 嘅發現（2026-11-17）

喺 VMware Workstation 26.0.1，一部設咗 `managedVM.autoAddVTPM = "software"`、經 `vmrun` 開機嘅測試機正常開到，但係冇加到 vTPM。嗰度要有 vTPM，就要用喺 Workstation 介面設密碼嘅 VM 加密，而自動化唔儲起一個秘密就做唔到。所以喺 VMware，`mvl` 會保留真正嘅 UEFI Secure Boot，再喺客機自己嘅 Windows Setup 入面加一個**安裝要求豁免**（`HKLM\SYSTEM\Setup\LabConfig` `BypassTPMCheck` 同 `BypassSecureBootCheck`）。佢淨係掂即用即棄嘅客機，而且每張收據都記低 `tpmMode`。如果建置真係要 TPM，就用 `--require-tpm` 或者 `--hv virtualbox`。

## VirtualBox 客機驗證

客機操作會經一條私人本機 named pipe，將客機登入密碼交俾 VBoxManage 嘅 `--passwordfile`。條 pipe 淨係俾目前嘅本機使用者用，啟動程式寫入之前會核實連過嚟嘅程序係佢啱啱開嘅 VBoxManage 程序。唔理主控台用咩編碼，佢都會送出一行冇 byte-order mark 嘅 UTF-8。有 ASCII 控制字元或者超過 510 個 UTF-8 位元組嘅密碼，會喺 VBoxManage 開始之前拒絕。客機登入密碼唔會出現喺命令列參數、環境變數或者臨時檔案入面。

## Hyper-V 底下嘅 VirtualBox（2026-11-17）

喺一部開咗 Hyper-V 嘅電腦（WSL、Windows Sandbox 或者 Default Switch 都會開佢），VirtualBox 會用較慢嘅 NEM 模式運行。嗰度嘅 VirtualBox 實驗機會開到安裝程式，行 Windows Setup 去到大約 77%，之後重新開機就卡住：`VBox.log` 一次又一次記住 "Giving up catch-up attempt at a 60 s lag"，磁碟亦唔再變大。`mvl hv` 會警告呢樣嘢。喺呢類電腦請用 VMware，或者熄咗 Hyper-V（呢個係要重新開機嘅主機改動，`mvl` 永遠唔會幫你做）。

喺 VirtualBox 做新嘅光碟安裝時，`mvl` 喺 `VBoxManage startvm` 仲行緊嗰陣已經開始檢查客機畫面。佢會喺一個新嘅 Windows DVD 提示度撳一個掣，然後喺 Setup 之前停止輸入。監察程式認得固定大小同縮放過嘅韌體文字。如果 EFI 報告冇可開機裝置，工作會提早停止，保留客機同最後一格開機畫面俾你檢查。用新嘅實驗機名再試之前，請先核實掛載咗嘅 Microsoft 安裝 DVD。咁做會保留 Secure Boot 同虛擬 TPM。

## 其他 VMware 備註

- NVMe 要喺 `.vmx` 入面有 `pciBridge4..7` 呢幾個 PCIe root port，否則開機會失敗，顯示 "No PCIe slot available for nvme0"。
- UEFI 嘅 "press any key to boot from CD" 提示會用六秒內撳六下掣回應。撳耐過呢個數會撳中 Setup 已聚焦嘅 Cancel 掣，打開佢嘅離開對話框。
