# 匯出同主持 Minecraft appliance

Manager 會匯出已分割嘅 raw 磁碟映像，俾 EFI x86-64 電腦或者 Ubuntu 映像支援嘅 64 位元 Raspberry Pi 用。每個映像都係一個全新嘅伺服器範本。現有嘅世界、伺服器 JAR、憑證同 EULA 決定都唔會包括喺入面。映像校驗碼證明位元組一模一樣。遊戲狀態請求成功先證明伺服器準備好。

## 準備一個版本

**Build Minecraft appliance disks** workflow 接受一個同 Java 21 相容嘅版本，例如 `1.21.1`。佢會喺相配嘅 Linux 架構上面，由釘選咗嘅 [Ubuntu 24.04.5 預裝伺服器映像](https://cdimage.ubuntu.com/ubuntu/releases/24.04/release/) 建置每隻磁碟，喺客機入面裝 Docker 同 Compose，加一個長駐服務，再產出 `server.img.xz` 同 `image.json`。Raspberry Pi 建置會保留佢嘅韌體分割區。PC workflow 會用 QEMU 開一個隔離咗嘅副本，等 Docker 同 Compose 準備好。Pi 冒煙測試會喺模擬 Pi 板上面開映像嘅 kernel、板 DTB、initramfs 同 root 分割區。真正 Pi 韌體開機仲要另外核實。

由你信任嘅建置下載目標架構嘅壓縮檔再解壓。用 Python 3.11 或者更新嘅版本，將入面兩個檔案匯入目前嘅 manager 設定檔：

```text
python appliance/import.py <extracted-build-directory> <manager-user-data-directory>
```

匯入工具會限制解壓大小、檢查分割表、為 raw 位元組計 hash，同埋保留現有映像。佢嘅收據同映像出自同一次建置。兩樣都要由預定、已驗證嘅 workflow 或者 release 攞。想喺一部有 libguestfs、Python 3.11+、curl 同可用客機 kernel 嘅原生 Linux 機建置，就行 `python3 appliance/build.py amd64 1.21.1 <new-directory>`，或者喺 arm64 主機用 `arm64`。

## 匯出磁碟

喺 Server Studio 揀相配嘅伺服器版本同架構，再揀一個未用過嘅本機 `.img` 檔名。Manager 發佈檔案之前會核實同讀返轉移咗嘅位元組。目的地檔案系統一定要支援 hard link，同埋夠位放未壓縮嘅磁碟。匯出永遠唔會寫入實體磁碟。Raspberry Pi 部署要將映像放喺另外揀嘅開機媒體，再加一隻每個實例專用嘅設定磁碟，先開到伺服器。

## 主持一個私人測試實例

揀一個官方資料寫明用 Java 21 嘅受管理 vanilla 伺服器。睇清楚 [Mojang's EULA](https://aka.ms/MinecraftEULA)，再為嗰部伺服器記低你嘅決定。有 VirtualBox 同 PC 映像嘅話，主持會開一部新嘅 EFI VM，有兩個虛擬 CPU、4 GiB 記憶體、佢自己可寫嘅磁碟同佢自己嘅設定磁碟。設定磁碟上面淨係帶揀咗嘅版本同現有嘅 EULA 決定。第一次開機要上網，喺 VM 入面拉釘選咗嘅伺服器容器同攞揀咗嘅官方伺服器版本。伺服器 volume 喺客機重新開機之後都會保留。

Manager 一開始會揀 loopback。想俾本地網絡嘅玩家入嚟，就喺實體網絡介面揀一個明確嘅私人 IPv4 地址。喺 Windows，個介面一定要係 Private 網絡設定檔。VM 會喺準確嗰個地址轉發一個隨機揀嘅 port。揀咗嘅伺服器版本回應 Minecraft 狀態請求之後，就可以喺同一部電腦用顯示嘅主機同 port 連入去。結果係待定即係第一次開機可能仲做緊。再試會檢查同一個實例。建立到一半或者停咗嘅 VM 會留喺 VirtualBox 俾你檢查。佢嘅擁有權收據喺 manager 設定檔底下嘅 `minecraft-appliance-instances/<server-id>/instance.json`。主持嗰部電腦嘅健康檢查唔證明第二部 LAN 裝置連得到。請另外由嗰部裝置核實顯示嘅地址。Raspberry Pi 開機亦要有自己嘅證據。
