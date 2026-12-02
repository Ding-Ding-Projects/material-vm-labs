# 使用本機 Ollama 模型

喺 Ollama 工具揀目標服務端點同模型。用安全提示詞開始，睇回應逐步輸出。

## 點樣試

試取消一次請求，確認輸出停止。端點或者模型用唔到時，先查服務同模型列表再重試。

## 限制同驗證

提示詞會送到所選端點。另一部機嘅端點睇得到請求，所以用私人資料前睇清楚端點喺邊度運行。

- [實作原始碼](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/ollama-ipc.js)
- [專門檢查或測試頁](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/ollama-stream-lifecycle.test.mjs)

## 相關文章

- [處理檔案同本機服務](README.md)
- [設定 Minecraft 伺服器工作區](minecraft-server-workspace.md)
