# 客機 Setup app

喺 Windows 實驗機入面，Setup app 會一步步帶擁有者搞掂工具、登入、共用資料夾同最後檢查。

狀態：**已推出**。

## 佢做啲咩

一共六個步驟，有 Back（返轉頭）、Skip（跳過），重新啟動之後仲可以由上次嗰度繼續。安裝係喺一個排程工作入面行，永遠唔會喺 app 自己入面行，而且個 app 永遠唔會讀任何密碼或者 token。

- **老實嘅工具狀態。**每樣工具都有圖示同狀態：已安裝、安裝緊、等候中、等緊網絡、失敗或者受阻。失敗嘅工具會顯示完整記錄原因（每個安裝方法做咗乜、結束代碼同輸出最後幾行），啲字會換行，可以揀同複製。前置工具冇裝到嘅，會顯示*受阻：要先有*嗰樣工具。
- **安裝之前先等網絡**，唔會喺第一次開機仲未有 DNS 或 HTTPS 嗰陣令全部工具失敗。
- **後備方法。**Git、Node.js 同 GitHub CLI 會先試 Chocolatey，再試 winget，最後用原廠安裝程式；原廠安裝程式要 Authenticode 簽署係 Valid 先會行（Node.js 同 GitHub CLI 仲會對返公開嘅 SHA-256）。
- **重試未裝到嘅工具**會重新行工具工作，已經裝好嘅會略過。
- **你自己嘅字眼。**管理員 app 套用咗個人字詞檔嘅話，之後幫你開嘅 Windows 機會喺種子帶住佢，Setup 會用同 app 一樣嘅規則套用落每段可見文字（全字、保留大細楷、準確技術文字唔郁）。
- **柔和玻璃外觀**，Lagoon 青色，有得用就加 Windows 11 acrylic 背景，有鍵盤焦點框、螢幕閱讀器名稱，Windows 動畫閂咗就乜都唔郁。

[幫你開一部實驗機](../getting-started/set-up-for-you.md)有詳細資料。

## 點樣用

個 app 隨便攜版 zip 一齊附上（`guest-setup\out\MaterialVmLabsSetup.exe`），所以唔使 .NET SDK 都可以設定一部擁有者用嘅機。如果未建置好個 app，幫你建立機嗰陣會自動建置；冇 .NET 8 SDK 嘅話，會用 Microsoft 嘅 `dotnet-install.ps1` 自動裝去 `%LOCALAPPDATA%\MaterialVmLabs\deps\dotnet`（唔使管理員權限），行之前會先檢查佢嘅 Microsoft 簽署；唔得就試 winget，再唔得就試 Chocolatey，全部都失敗就講清楚原因。

## 點樣檢查過

`build.bat` 會將佢建置成一個自給自足嘅執行檔。`tests/guest-setup-tools.test.mjs` 用文字檢查安裝程式嘅原因、等網絡、後備方法同字詞傳遞；`tests/guest-setup-wording` 喺任何有 .NET SDK 嘅系統用 C# 行字詞規則；`tests/run-tests.ps1` 喺 Windows 檢查安裝程式嘅輔助函式。柔和玻璃新外觀、acrylic 背景同後備安裝程式，仲未有喺真正 Windows 客機行建置好嘅 release 嘅檢查紀錄；呢樣列咗喺 roadmap 嘅「Not yet verified」（未驗證）入面。

## 建議文章

- [幫你開一部實驗機](../getting-started/set-up-for-you.md)
- [一個指令開一部實驗機](lab-machines.md)
- [建置入口](build-entry-points.md)
