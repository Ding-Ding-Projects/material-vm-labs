'use strict';
// Attach complete phrases to the shared dictionary so language switches also
// restore the English originals through the normal renderer.
(function () {
  const phrases = window.MVLI18nZhHK?.phrases;
  if (!phrases) return;
  const explanations = {
    'settings.state-root': '管理員同 mvl 會將機器放喺 vms、建置記錄放喺 runs、安裝媒體放喺 media、畫面擷取放喺 screenshots。更改呢個路徑只會改為讀取另一個資料夾，唔會搬走檔案。',
    'settings.default-network': '每次開啟建立機器表格，都會先用呢個網絡模式。你可以喺表格為個別機器改用其他模式。',
    'settings.theme': '揀淺色、深色或者跟隨 Windows。介面會按種子顏色同所選模式重新配色。',
    'settings.seed': '按鈕、標籤、導覽列同重點顏色，都會按你揀嘅種子顏色產生。',
    'settings.reduce-motion': '開啟後，頁面、表格、清單同繪圖工具列會直接切換，所有操作仍然用到。',
    'settings.language': '介面可以顯示英文、香港廣東話，或者並列兩種語言。指令、檔名同路徑會保留原文，方便輸入。',
    'settings.vocabulary': '載入 JSON 詞彙表就可以更換介面同網站用字。檔案只留喺呢部裝置，清除後會恢復原本用字。',
    'settings.motion-editor': '選用動畫設定組合，再調整頁面、清單、對話框等元件嘅時間、速度曲線、距離同縮放。減少動畫設定優先。',
    'settings.notifications': '設定安裝完成後顯示全畫面提示定普通通知，亦可以開關操作聲效。通知中心會保留訊息。',
    'settings.funny': '英文同廣東話可以分開設定，由 1（平實）至 5（輕鬆）。錯誤訊息一律用清楚直接嘅字眼。',
    'settings.dimsum': '啟動時偶爾會顯示公開點心圖庫嘅相片。主程序負責下載同快取，頁面本身唔會連線。',
    'settings.narrator': '使用呢部電腦上嘅英文或廣東話語音讀出狀態，可以調整語速同音調。預設關閉。',
    'create.name': '機器卡片、mvl 指令同狀態根目錄入面嘅機器資料夾，都會用呢個名。',
    'create.project': '用同一個標籤將機器同建置記錄歸為一組，通常用準備驗證嘅專案名。',
    'create.system': 'Windows 11 使用 Microsoft 評估媒體自動安裝，大約需時十三分鐘。Ubuntu 同 Debian 使用官方雲端映像，附有 Docker 同 Codex CLI，只支援 VMware。',
    'create.who': '自用機器可以預裝工具同設定共用資料夾。供自動化使用嘅空白機器，可以驗證建置有冇依賴預裝工具。',
    'create.tools': '安裝 Windows 客機後，再安裝 Git、Chocolatey、GitHub CLI 同 Codex。要測試空白環境，就關閉呢個選項。',
    'create.share': '喺呢部電腦建立客機都睇到嘅資料夾，機器就緒後會喺主機打開。',
    'create.hypervisor': '自動模式優先使用 VMware Workstation，未安裝就使用 VirtualBox。每次執行都會顯示實際選擇。',
    'create.size': '分配記憶體同虛擬處理器畀客機。分配得多，主機剩低嘅資源就會少。',
    'create.network': '選擇客機點樣連接網絡。初始值取自設定入面嘅預設網絡。',
    'create.user': '設定喺客機建立嘅帳戶名稱。Linux 客機會用小寫。',
    'create.password': '客機登入密碼會透過 DPAPI 喺呢部主機加密儲存，之後唔會再顯示。留空就使用預設密碼。',
    'create.random': '為客機產生隨機強密碼，加密儲存喺呢部主機。手動輸入嘅密碼會被略過。',
    'create.tpm': '為 Windows 客機加上虛擬 TPM，供需要 TPM 嘅安裝程式使用。如果加唔到，就唔會繼續。',
    'create.go': '按表格設定開始真正嘅背景安裝。可以喺執行中操作睇進度，完成後會建立基準快照。',
    'machine.repo': '客機會重新複製指定嘅 GitHub 專案，再用專案本身嘅 build.bat 同 build-installer.bat 建置。',
    'machine.ref': '指定要建置嘅提交、分支或者標籤。留空會使用預設分支最新嘅提交。',
    'machine.new-password': '先將客機還原到基準快照，再更改登入密碼，同埋重新建立快照。',
    'machine.gh-repo': '指定呢部自託管執行器服務嘅私人專案。唔接受公開專案。',
    'machine.gh-labels': '除咗 self-hosted、windows 同 x64，工作流程亦可以用呢啲額外標籤喺 runs-on 選擇執行器。',
    'machine.gh-token': '喺 GitHub 嘅 Settings、Actions、Runners、New self-hosted runner 取得短期登記憑證。憑證只經記憶體同標準輸入傳畀 CLI，用完即棄。',
    'runner.labels': '工作流程會按 runs-on 指定嘅標籤選擇執行器。下方嘅示例會隨輸入更新。'
  };
  for (const spec of window.MVLGuidanceRegistry.CONTROLS) {
    const title = phrases[spec.title] || spec.title;
    if (explanations[spec.id]) phrases[spec.explain] = explanations[spec.id];
    phrases[`About ${spec.title}: explanation, steps and practice`] = `了解「${title}」嘅用途、步驟同練習`;
    phrases[`Close the guide for ${spec.title}`] = `關閉「${title}」指南`;
    phrases[`Practice area for ${spec.title}`] = `「${title}」練習區`;
  }
})();
