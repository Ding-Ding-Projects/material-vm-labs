# Release workflow timing

The release notes show the first job's recorded UTC start, the recorded completion of the
**Publish the release** step, and the interval formatted as `HH:mm:ss`. This includes both asset
uploads and the publication readback. The linked Actions run attempt identifies the calculation's
source. A later step records these measurements in the same release's notes.

While the measurement is pending, or if the workflow cannot verify the successful publication
step and its timestamps for the correct source commit and run attempt, the notes state that
timing is unavailable. To verify the measurement, compare the two UTC values with that attempt's
job and publication-step details and subtract the start from the end.

## 發行流程用時

發行說明列出第一個工作的 UTC 開始時間、**Publish the release** 步驟的完成時間，同埋
以 `HH:mm:ss` 顯示嘅總用時。當中包括上載檔案同讀返發行記錄。說明入面嘅連結指向
用嚟計算嘅嗰次 Actions 執行。之後嘅步驟會將核實咗嘅時間補寫入同一個發行說明。

等緊核實，或者無法核實對應提交同執行次數嘅發行步驟及時間時，說明會標示用時未能提供。
要核對數字，可以對照連結中嘅工作同發行步驟時間，再用完成時間減開始時間。
