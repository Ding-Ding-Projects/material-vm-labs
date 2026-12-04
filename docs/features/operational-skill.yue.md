# Repository 操作技能

一個技能檔，話俾人或者寫程式嘅 agent 知呢個 repository 實際點樣建置、測試、發佈、驗證同復原。

狀態：**進行中**。

## 佢做啲咩

`.claude/skills/material-vm-labs-operations/SKILL.md` 係呢個 repository 自己嘅操作技能。開頭嘅資料寫咗佢個名同幾時用；五個部分寫住真正嘅指令：

- **建置**：`download-dependencies.bat /s`、`build.bat /s`、`build-installer.bat /s`、`.\build.bat --run`，同埋喺 Linux 或者 macOS 上面嘅網站同 PDF 建置。
- **測試**：`node --test tests/*.test.mjs`、`tests\run-tests.ps1`、功能證據檢查同推送前嘅用字檢查。
- **發佈**：`release.yml` 做咩，同埋點解只係由 `main` 發佈。
- **驗證**：版面探測、系統工具截圖、喺實驗機上面行 `mvl build` 同 `mvl install`，同埋螢幕錄影腳本。
- **復原**：建置失敗、依賴有問題、實驗機壞咗、唔見咗嘢、推送前檢查拒絕，同埋發佈出錯。

佢係一份清理過嘅項目副本：冇機器名、帳戶或者私人路徑。有一個測試（`tests/repository-records.test.mjs`）會檢查佢開頭嘅資料、五個部分，同埋佢提到嘅每個腳本、測試同文件都存在。

## 狀態同仲有咩未做

呢個技能未做過完整嘅技能評估，維護者嘅私人技能目錄亦未有佢嘅來源副本。每次建置、發佈或者復原方法有變，都要更新佢。

## 建議文章

- [建置入口](build-entry-points.md)
- [貢獻者指南同交接筆記](handoff-and-contributor-guide.md)
- [功能同狀態](README.md)
