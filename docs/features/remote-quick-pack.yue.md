# 喺 GitHub 嘅雲端執行器做 Quick pack

Quick pack 可以唔喺呢部電腦打包，改喺 GitHub 嘅 Windows 雲端執行器度做，啱用喺呢部電腦唔可以或者
唔應該打包嘅時候：冇管理員權限、空位唔夠或者磁碟太慢。結果同喺度打包一樣：喺嗰啲嘢旁邊出一個新嘅
VHDX，大細自動計，每個檔案都用 SHA-256 檢查，乜都唔會被覆寫、搬走或者刪除。

狀態：**進行中**。仲未由 Material VM Labs 喺 GitHub 真正打包過一次。

## 點樣用

1. 開 **工具**、**虛擬磁碟**、**Quick pack**，加檔案或者資料夾。
2. 喺 **或者喺 GitHub 雲端執行器打包** 下面，需要嘅話登入 GitHub。面板會顯示一次性代碼俾你複製，
   同一條去 `https://github.com/login/device` 嘅連結；你只會喺 GitHub 自己嘅網頁批准。佢只要
   `repo`、`workflow` 同 `delete_repo`，仲會講每樣點解要。
3. 剔寫住你帳戶嘅格仔，睇吓限制表，揀 **喺 GitHub 打包…**。之後要兩條鎖匙確認，因為臨時儲存庫喺
   刪除之前係公開嘅。

## 會發生乜

檔案會喺呢部電腦壓縮同加密（AES-256-GCM，每塊 1 MiB，即係 HUISRC1 格式），密碼由一個存喺 Windows
受保護儲存嘅隨機種子整出嚟，再切成每段最多 1.5 GiB。一個隨機中性名嘅臨時公開儲存庫會收到打包
workflow、做 Actions secret 嘅密碼同埋各段。執行器檢查空位、解密、整 VHDX、用 SHA-256 讀返每個
檔案、加密 VHDX 再分段上載。呢部電腦檢查每一段、合併、解密、同喺度計嘅 hash 對每個檔案、用一個
冇人用嘅名放好 VHDX，再刪除儲存庫，讀返確認佢冇咗。

## 安全

- 密碼永遠唔會顯示、記錄、明文寫落或者放喺指令行；佢只會經標準輸入，做臨時儲存庫嘅 secret 去到
  GitHub。
- 公開執行器嘅 log 只印數量、大細、階段同時間。
- 只會刪除呢個 app 自己整同記低嘅儲存庫。冇 `delete_repo` 嘅話，佢會顯示儲存庫嘅設定頁俾你自己刪。
- 限制表會將工作需要同執行器工作磁碟、發行檔案限制同呢部電腦嘅空位比較，超出限制就開唔到。

## 取消、失敗同重新開始

**取消** 會停咗個 run、刪除儲存庫同移除工作嘅檔案。失敗會講係邊個階段，有 **由呢個階段再試** 同
**清理**。閂咗 app 而中斷嘅工作會等你揀再試。

## 由邊度嚟

引擎係 Material File Encryptor 嘅遠端 Quick pack，由 `scripts/sync-remote-pack.mjs` 用固定 commit
抄落 `companion/src/vendor/remote-pack`，連埋佢嘅 GPL-3.0 授權。Material File Encryptor 自己嘅測試
喺呢度對住呢份副本行。要裝咗 GitHub CLI（`gh`）；冇嘅話面板會講明，仲會寫出
`winget install --id GitHub.cli`。

## 做好咗同未做

- 做好咗：引擎、登入、連限制嘅計劃、兩條鎖匙開始、各階段、取消、再試同清理，三個桌面 app 都有；
  引擎嘅測試同橋接測試喺度都過。
- 未做：由 Material VM Labs 經公開執行器真正來回一次。
