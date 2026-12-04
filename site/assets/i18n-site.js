'use strict';
// Hong Kong Cantonese for wording that only the documentation site shows (the soft glass header,
// home page and Design canvas page). It extends the shared phrase table before i18n.js reads it,
// in the same way as shared/tools/regex-zh-hk.js. Wording built from counts or records is
// written in both languages by the site builder instead.
(function () {
  if (!window.MVLI18nZhHK || !window.MVLI18nZhHK.phrases) return;
  Object.assign(window.MVLI18nZhHK.phrases, {
    // header
    'Download': '下載',
    'Canvas': '設計畫布',
    'Changelog': '更新紀錄',
    'Domain lab': '網域實驗室',
    'English and Cantonese': '英文同廣東話',
    'Skip to content': '跳去內容',
    // home
    'Free · open source · for Windows': '免費 · 開源 · Windows 用',
    'Throwaway lab machines for honest proof': '用完即棄嘅實驗機，攞真憑實據',
    'Clean Windows 11, Ubuntu and Debian machines on your PC: prove a repository builds on a fresh host, test installers, and host runners for private repositories.': '喺你部電腦度開乾淨嘅 Windows 11、Ubuntu 同 Debian 機：證明一個 repository 喺全新主機都建置到、測試安裝程式，仲可以幫私人 repository 行 runner。',
    'Download for Windows': '下載 Windows 版',
    'Setup.exe from the newest release on GitHub · runs on Windows only · not code-signed, so Windows asks before running it.': 'Setup.exe 嚟自 GitHub 上面最新嘅發佈 · 淨係喺 Windows 行到 · 冇程式碼簽署，所以 Windows 執行之前會問你。',
    'Check the download before you run it': '執行之前先檢查下載咗嘅檔案',
    'The release page lists the SHA-256 of every file. In a console on your PC, compare it with:': '發佈頁面列出咗每個檔案嘅 SHA-256。喺你部電腦嘅命令視窗入面，同呢個結果比較：',
    'Lab machine creation on a real Windows host is not yet verified for this public edition: see the': '喺真正 Windows 主機上面開實驗機，呢個公開版仲未驗證：睇吓',
    'roadmap': 'roadmap',
    'Free, no paywalls, nothing locked.': '免費，冇付費牆，乜都冇鎖住。',
    'Pause animation': '暫停動畫',
    'Play animation': '播放動畫',
    'One article per feature': '每個功能一篇文章',
    'PDF edition for phones': '手機用嘅 PDF 版',
    'Build status': '建置狀態',
    // articles
    'Read next': '跟住睇',
    'Previous': '上一篇',
    // design canvas page
    'Design': '設計',
    'The design canvas': '設計畫布',
    'Browse the boards on GitHub': '去 GitHub 睇設計板',
    'Read the soft glass handoff': '睇柔和玻璃嘅交接筆記',
    'Show one canvas': '淨係顯示一塊畫布',
    'These are design boards, not screenshots of the built apps. A picture appears only where the repository has a checked-in rendering of that board; the built screens have not yet been compared with these boards.': '呢啲係設計板，唔係整好咗嘅 app 嘅截圖。淨係 repository 入面有嗰塊設計板嘅渲染圖，先會顯示圖片；整好咗嘅畫面仲未同呢啲設計板比較過。',
    'No checked-in rendering for this board. Open the board file to see it.': '呢塊設計板未有渲染圖。打開設計板檔案就睇到。'
  });
  // Wording the Design canvas filter writes as it changes.
  if (Array.isArray(window.MVLI18nZhHK.rules)) {
    window.MVLI18nZhHK.rules.push(
      [/^Showing all (\d+) canvases, (\d+) boards\.$/, (m) => `顯示緊全部 ${m[1]} 塊畫布，${m[2]} 塊設計板。`],
      [/^Showing one canvas, (\d+) boards?\.$/, (m) => `顯示緊一塊畫布，${m[1]} 塊設計板。`]
    );
  }
})();
