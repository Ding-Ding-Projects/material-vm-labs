# 喺全新主機測試安裝程式

```bat
mvl install proof-1 --file dist\installer\Setup.exe --evidence evidence\installs
```

1. 實驗機會還原返 `mvl-baseline` 再開機；養緊自架 runner 嘅機會被拒絕，因為還原會移除個 runner。
2. 列出 LocalAppData、AppData、ProgramData 同 Program Files 底下嘅資料夾。
3. 安裝程式抄入去之後，喺**已登入嘅客機工作階段**入面運行（VMware `-interactive`），所以 Squirrel 安裝程式會好似真人見到咁安裝完再開個 app。`.msi` 會經 `msiexec /i` 運行。`--args` 可以加參數，例如 `--silent`。
4. 等 `--wait` 秒（預設 60）之後，會再列一次資料夾，同埋影一張客機截圖。
5. `receipt.json`（schema `material-vm-labs/installer-receipt/1`）會記低安裝程式嘅 SHA-256、參數、exit code、機器、基線同新增嘅資料夾；`--evidence` 會抄埋收據同截圖。

`mvl install` 嘅 exit code `0` 即係安裝程式以 0 結束。截圖先係佢有開到嘅證據；收據永遠唔會聲稱多過實際觀察到嘅嘢。
