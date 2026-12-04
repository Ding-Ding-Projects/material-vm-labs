# 討論區、發佈公告同項目板

講吓 repository 嘅持續紀錄點樣放喺 GitHub Discussions 同一個連結咗嘅 GitHub Project，同埋點樣檢查。

狀態：**等緊擁有人**。

## 佢做啲咩

- **持續進度。** 每個進行緊嘅工作喺 General 分類度留一個討論，每個里程碑（開始、卡住、合併、推送、workflow 結果）都喺入面加一個留言。`.github/DISCUSSION_TEMPLATE/general.yml` 表格會問目標、分支同計劃。
- **發佈公告。** 每次建置或者發佈喺 Announcements 度有啱啱好一個討論，標題有 release tag。同一個發佈之後嘅推送、workflow 結果同檔案都係喺入面留言。`.github/DISCUSSION_TEMPLATE/announcements.yml` 表格會問 tag、commit、執行紀錄、改咗乜同未驗證嘅嘢。最新嗰個公告會置頂；擁有人自己置頂嘅舊公告唔會郁。
- **項目板。** 有一個 GitHub Project 連結到呢個 repository。每個工作得一個項目，開工嗰陣移去 In Progress，要合併咗同確認咗推送結果先至移去 Done。如果用唔到 Projects，就記低一次，唔會阻住其他工作。
- **檢查。** `node scripts/check-github-records.mjs` 經 GitHub CLI 讀取（永遠唔寫），報告以下每樣 PASS 定 FAIL：Discussions 有冇開、Announcements 同 General 分類、每個最近嘅發佈係咪啱啱好一個公告、最新公告有冇置頂，同埋有冇一個開住嘅連結 Project。冇 `gh` 或者未登入，佢會以 3 結束並講「Waiting」。

## 狀態同仲有咩未做

表格、做法同檢查都已經喺 repository 入面，檢查嘅規則亦喺離線測試過。GitHub 上面乜都未建立：開 Discussions、整分類、建立同連結 Project、為現有發佈貼公告，同埋用已登入嘅帳戶行檢查，全部都等緊擁有人。

## 建議文章

- [Roadmap、設計檔同 HTTP API 說明](repository-records.md)
- [貢獻者指南同交接筆記](handoff-and-contributor-guide.md)
- [功能同狀態](README.md)
