# 準備即棄實驗環境

要驗證 Windows 批次入口或者安裝程式，就揀 Windows 客體。如果驗收條件係 Linux，就揀 Ubuntu 或 Debian。開始前記低虛擬化平台同客體作業系統。

## 揀網絡同基準狀態

一般佈建同建置驗證保留 NAT。只有流程需要主機同客體之間嘅隔離連線，先揀 host-only。要另一部機連入客體，而且已檢查客體憑證同網絡暴露範圍，先用橋接網絡。

跟[建立實驗虛擬機](../../getting-started/create-a-lab-machine.md)或者 [Ubuntu 同 Debian 指南](../../getting-started/linux.md)做。Windows 建置如果需要全新安裝證據，開跑之前等虛擬機顯示 `ready`，再確認有 `mvl-baseline` 快照。佈建如果失敗，先睇報告嘅錯誤同已儲存嘅佈建證據，再決定重唔重試。

## 核對揀咗邊部虛擬機

喺管理器或者命令列核對虛擬機名稱同虛擬化平台，確認同要開跑嘅工作相符。檢查目標客體已就緒，網絡模式亦符合計劃。

![管理器列出實驗虛擬機](../../images/manager-machines.png)

呢張示例圖顯示冇連接虛擬化平台嘅樣本機。實際準備狀態以你自己嗰次執行為準。

虛擬機操作可以睇[管理實驗虛擬機](../../getting-started/manage.md)，建置完成後就睇[用收據核實建置](Verify-a-build.md)。
