# Ubuntu 同 Debian 實驗機

除咗 Windows 11，實驗機亦可以係一部即用即棄嘅 **Ubuntu 24.04 LTS** 或者 **Debian 13** 機，入面已經有 **Docker** 同 **Codex CLI**。

```bat
mvl new ubu-1 --os ubuntu
mvl new deb-1 --os debian
```

喺 manager：撳 **+ Create a new one**（開新機），再揀系統。

## 點樣整出嚟

| 步驟 | Ubuntu 24.04 LTS | Debian 13 |
| --- | --- | --- |
| 官方映像 | cloud-images.ubuntu.com 嘅 `noble-server-cloudimg-amd64.vmdk` | cloud.debian.org 嘅 `debian-13-genericcloud-amd64.raw` |
| 核對嘅來源 | 公佈咗嘅 `SHA256SUMS` | 公佈咗嘅 `SHA512SUMS` |
| 磁碟 | 抄入一隻可以變大嘅 VMware 磁碟，擴大到 40 GB | 用 `VBoxManage convertfromraw` 轉做 VMDK，之後一樣 |

之後 cloud-init 會由一個 `CIDATA` seed image 運行：佢會建立使用者（預設密碼 `1234`，再加一條專為呢部機整嘅 SSH 金鑰），安裝 open-vm-tools、Git、Node.js 同 npm，用 Docker 官方腳本（`get.docker.com`）安裝 Docker 再將使用者加入 `docker` 群組，用 `npm install -g @openai/codex` 安裝 Codex CLI，通知準備好，然後關機。乾淨基線就喺呢個時候影，同 Windows 實驗機一模一樣，所以 `mvl reset` 會返去一部已經裝咗 Docker 同 CLI、冇人登入嘅機。

## 點樣用

- `mvl ssh <name>` 會用部機自己嘅金鑰（放喺佢嘅 VM 資料夾）開一個 SSH 工作階段。
- `mvl ip`、`start`、`stop`、`reset`、`rm` 同 `shot` 同 Windows 一樣用法。
- `mvl build`、`install`、`rdp`、`passwd` 同 `runner` 只限 Windows，會拒絕 Linux 機。
- 幫你開嘅機仲會有共用資料夾，經 VMware 嘅共用資料夾掛載喺 `/mnt/shared`（同埋 `~/shared`）。
- 喺部機入面自己用 `codex login`（經 SSH 就用 `codex login --device-auth`）登入 Codex。Claude 永遠唔會喺任何實驗機登入。

## 限制

- 首選 VMware Workstation。`--hv virtualbox` 會改為喺 VirtualBox 開機：映像會變成 VDI，客機喺 cloud-init 尾段自己關機就當準備好，SSH 經 `127.0.0.1` 嘅 NAT 轉發（`mvl ssh` 會揀 port），serial console 會記喺部機嘅 `serial.log`，而且冇共用資料夾（要 Guest Additions 先有；請用 `scp`）。
- 喺開咗 Hyper-V 嘅電腦，VirtualBox 會用佢慢嘅 NEM 模式運行。喺維護者呢部電腦，一部 Ubuntu 機 40 分鐘內都做唔完 cloud-init（2026-11-19），第二次用 240 分鐘上限再行（2026-11-20）一樣超時：入面裝到 Docker，但客機不停卡住（kernel soft lockup 最長 508 秒），一直去唔到最後關機。喺呢類電腦要用 VMware；VirtualBox 呢條路要喺一部熄咗 Hyper-V 嘅電腦先可以由頭到尾證明。
- 映像係每個版本嘅「current」建置，所以喺唔同日子開嘅兩部機可能唔同；映像 hash 會記喺部機嘅 `vm.json`。

## 開一部 Ubuntu Desktop 客機

喺 manager 揀 **Ubuntu Desktop 24.04**，或者行 `mvl new desk-1 --os ubuntu-desktop --random-password`。第一次開機會下載桌面套件，要上網。準備好之後，開部機再打開佢嘅 hypervisor 主控台，用客機帳戶登入。SSH 照樣用得。
