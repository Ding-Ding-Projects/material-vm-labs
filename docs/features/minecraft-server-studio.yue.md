# 喺桌面工作室管理 Minecraft 伺服器

喺桌面 manager 打開 **Tools → Minecraft servers**（工具 → Minecraft 伺服器）。用官方目錄入面嘅版本開一個 Vanilla Java 或者 Paper 實例。下載會先核實，個實例先會出現喺伺服器清單。開機之前，喺 **Overview**（概覽）睇清楚授權條款，再為嗰個實例記低你自己嘅同意。

## 開一個原生 Bedrock 實例

揀 **New server → Bedrock**（新伺服器 → Bedrock），睇清楚連結咗嘅供應商條款，揀穩定版或者預覽版，再為嗰個實例記低同意。工作室建立嗰陣會重新讀官方目錄，經 HTTPS 下載準確嘅平台 ZIP，解壓去一個新資料夾之前先檢查入面嘅項目，再記低壓縮檔嘅 SHA-256。供應商連結目錄冇另外提供壓縮檔校驗碼。舊連結、ARM 執行檔同非官方鏡像都唔會估出嚟。原生目標支援官方 x86-64 Windows 版同 Ubuntu 22.04 或者之後嘅版本。工作室會為每個實例保留自己嘅條款紀錄，唔會為 Bedrock 寫 Java EULA 檔。

打開 **Settings**（設定）檢查 UDP port 同 LAN 可見度，然後撳 **Overview → Start Bedrock**（概覽 → 開 Bedrock）。睇住 **Console**（主控台），好好咁停個實例，停咗之後先備份佢個世界。Java 世界產生器同 Java appliance 要用 Java 伺服器。Paper 插件控制只適用於 Paper。

供應商參考資料：[Bedrock server download](https://www.minecraft.net/en-us/download/server/bedrock)、[dedicated server properties](https://learn.microsoft.com/en-us/minecraft/creator/documents/bedrockserver/server-properties)。

## 運行揀咗嘅實例

| 目標 | 去邊度 | 佢操作啲咩 |
| --- | --- | --- |
| 本機 Java 程序 | **Overview → Start locally**（概覽 → 喺本機開） | 揀咗嘅已偵測 Java runtime，同實例自己嘅伺服器資料夾。 |
| 本機 Docker 引擎 | **Overview → Start in Docker**（概覽 → 喺 Docker 開） | 一個附加嘅容器，實例資料夾掛載喺 `/server`。先喺本機引擎裝好官方 `eclipse-temurin:<major>-jre` 映像。工作室會解析佢不可變嘅本機映像 ID，再喺 loopback 公開設定好嘅 TCP port。用 **Stop**（停）好好咁關機。 |
| SSH 程序或者 SSH Docker | **Remote services**（遠端服務） | 喺一部已釘選主機上面、明確登記咗、使用者擁有嘅 systemd 服務。揀主機同目標，然後讀狀態、開或者停。服務狀態唔代表玩家入得到。 |
| 可開機 appliance | **Host and export**（主持同匯出） | 揀 x86-64 或者 ARM64。**Host appliance**（主持 appliance）會要求一個本機受管理嘅 appliance。存取預設限呢部電腦。想俾其他裝置加入，就揀一個 appliance 後端俾出嘅私人網絡介面。工作室開機之前會再檢查一次你揀嘅嘢，淨係喺主機操作俾返地址嗰陣先顯示地址。**Export disk image**（匯出磁碟映像）會經原生儲存對話框儲存一個已分割嘅 raw 映像。兩個動作都要本機伺服器停咗，同埋有記低嘅授權同意。用唔用得到視乎 appliance 後端、建置資源同 hypervisor。 |

## 準備 SSH 服務

SSH 動作操作嘅係預先準備好嘅服務。佢哋唔會登記機器、上載世界、改 SSH 設定或者接受遠端授權。主機操作員要另外核實服務嘅工作資料夾、版本、授權、port、資料擁有權同 runtime。

管理員要將附帶嘅 `companion/src/shared/minecraft-ssh-subsystem.py` 裝做 OpenSSH subsystem `material-minecraft-v1`，俾一個冇特權嘅服務帳戶用。將個帳戶限制喺分配俾佢嘅實例，並按個帳戶需要熄咗互動存取。佢喺 `~/.config/material-vm-labs/minecraft-servers.json` 嘅登記表會將準確嘅桌面實例 ID 對應去準備好嘅目標，例如 `{"example-abc123":["ssh","ssh-docker"]}`。對應嘅使用者 unit 係 `mvl-minecraft-ssh-example-abc123.service` 同 `mvl-minecraft-ssh-docker-example-abc123.service`。每個都一定要已經存在同載入咗。淨係寫低操作員想工作室管理嘅服務。

喺桌面 manager 嘅使用者資料夾底下，`minecraft/ssh/hosts.json` 有一個已批准紀錄嘅 JSON 陣列，例如 `[{"id":"lab","host":"lab.example.test","user":"games","port":22}]`。佢隔籬嘅 `lab.known_hosts` 有獨立核實過嘅主機公鑰，別名係 `mvl-minecraft-lab`。SSH 用戶端經使用者現有嘅驗證 agent 用公鑰驗證。工作室唔會收集密碼，亦唔會將個 agent 轉發去伺服器。

## 安裝 Paper 插件

打開一個停咗嘅 Paper 實例，揀 **Plugins → Import plugin JAR**（插件 → 匯入插件 JAR），再揀一個可信任發行者嘅 JAR。安裝之前先睇清楚上游支援嘅版本同授權。匯入工具會檢查有冇插件描述檔，唔會覆蓋現有同名檔案咁發佈完整檔案，再報告佢嘅 SHA-256。有描述檔唔等於相容或者安全。伺服器下次開機會載入裝咗嘅插件。

## 目前嘅界線

原生 Bedrock runtime 核實、自動安裝遠端服務、插件升級同還原，同埋遠端玩家連線量度都仲未做。Appliance 匯出同主持嘅結果係獨立嘅。映像匯出完成唔代表客機成功開到機。
