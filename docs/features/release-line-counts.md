# Release line counts

The release workflow runs the tracked line counter with the full Git history available. To reproduce a release, check out its tag with full history and run:

```sh
node scripts/count-lines.mjs --revision <release-tag>
node scripts/count-lines.mjs --json --revision <release-tag> > lines.json
node scripts/count-lines.mjs --from-json lines.json
```

The counter resolves the tag to a full commit ID before reading filenames, blob contents or line attribution. Files in the index and working directory do not affect the result. The Markdown output is the release table. The JSON output supplies the companion estimate from the same source revision.

The project total includes source, tests, styles and markup, documentation, and other project text. The grand total also includes design references and generated files. Both totals report file, line, non-blank line, agent and people counts. Dependency and vendored trees, build output, lockfiles, media, archives, binary blobs, symbolic links and submodules are excluded. The table reports the number of excluded entries.

The attribution rule uses the surviving lines from Git blame with no ignored revisions. Recognized Claude and GitHub Actions identities count as agents when Git records them as the commit author or in a `Co-Authored-By` trailer. The other lines count toward people. The counter stops if history is shallow or the attribution and line totals disagree.

The release notes are the record for a specific tag. Any figure copied into the README must identify the published release and match its figures.

## 發布版本行數

發布流程用完整 Git 歷史同已追蹤嘅點算程式。要重現某個版本嘅數字，請用完整歷史切換到發布標籤，再執行上面嘅指令。程式會先將標籤解析成完整提交編號，跟住讀取嗰次提交嘅檔案同逐行歸屬，暫存區同工作目錄嘅改動唔會影響結果。

項目小計包括原始碼、測試、樣式同標記、文件同其他項目文字。總計亦包括設計參考同自動產生嘅檔案。兩個總數都列出檔案數目、行數、非空行數，同埋自動化及人手嘅歸屬行數。第三方依賴、建置輸出、鎖定檔、多媒體、壓縮檔、二進制檔、符號連結同子模組唔會計入行數，表格會列出排除咗幾多項。

歸屬以 Git blame 嘅現存行為準。提交作者或者共同作者欄位係已識別嘅 Claude 或 GitHub Actions 身份，就計作自動化，其餘計作人手。歷史唔完整，或者歸屬加埋同總行數唔一致，程式會停止。README 引用數字時，要標明來源發布版本，並同發布說明一致。
