# 相依套件下載器

`download-dependencies.bat`（喺 Linux 同 macOS 就係 `download-dependencies.sh`）會攞齊鎖定咗版本嘅相依套件，再逐個對一次 SHA-256。

## 佢做啲咩

佢會讀 `dependencies.json`，按你嘅平台由每個相依套件嘅官方來源下載鎖定咗嘅版本，放入一個每個用戶獨立嘅資料夾（`%LOCALAPPDATA%\MaterialVmLabs\deps`，或者 `~/.cache/material-vm-labs/deps`），解壓之前先對 SHA-256，再用一個有鎖、有日誌嘅調換方式啟用佢，同時保留上一份好嘅版本。之後佢會跟 lock 檔安裝 npm 套件。已經有齊嘢嘅情況下再行，佢會重新對一次每個記錄咗嘅檔案 hash，然後跳過下載；有檔案改過就會重新下載。如果日誌中途斷咗或者讀唔到，就會由驗證過嘅副本救返。

## 點樣用

```bat
download-dependencies.bat /s
```

`/s`、`--silent` 或者 `SILENT=1` 永遠唔會問你嘢（其實佢喺任何模式都唔會問）。`build.bat` 同 `build-installer.bat` 第一步就會叫佢。喺 Linux 或者 macOS，行 `./download-dependencies.sh`，再用 `eval "$(./download-dependencies.sh --print-path)"` 將啲工具加入 PATH。

加 `--offline` 或者設定 `MVL_DEPENDENCIES_OFFLINE=1`，下載器只會接受已經驗證嘅本機工具，npm 亦會用本機快取。工具唔齊或者雜湊對唔上就會停低。呢個選項唔會令外部安裝指令或者之後嘅建置步驟可以離線完成。

## 出事嘅時候

第一個問題會印出 `problem:`，連埋個相依套件、版本、來源同原因，然後個 script 以非零 exit code 結束。

## 安全

唔使管理員權限、冇秘密資料、冇簽署證書，而且下載返嚟嘅嘢一樣都唔會入 repository。

## 鎖定版本嘅工具

Node.js 喺 Windows、Linux 同 macOS 都用 SHA-256 鎖定。Windows 建置亦用官方嘅免安裝 MinGit 同 .NET 8 SDK ZIP。SDK ZIP 先對過 Microsoft 發佈嘅 SHA-512，再計出清單用嘅 SHA-256。下載器唔會全機安裝工具，亦唔會改已儲存嘅 PATH。

- [Node.js 發佈版校驗碼](https://nodejs.org/dist/v22.23.5/SHASUMS256.txt)
- [Git for Windows 發佈版](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1)
- [Microsoft .NET 8 發佈資料](https://builds.dotnet.microsoft.com/dotnet/release-metadata/8.0/releases.json)

## 建議文章

- [一個指令全新建置兼執行](fresh-build-and-run.md)
- [建置入口](build-entry-points.md)
- [喺全新環境做建置](../building/fresh-build.md)
