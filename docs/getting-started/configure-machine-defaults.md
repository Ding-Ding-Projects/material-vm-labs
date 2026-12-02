# Configure lab machine defaults

Run this once from PowerShell to choose defaults for new lab machines.

```powershell
.\mvl.bat setup
```

Use Up and Down to choose a hypervisor and network mode. Enter accepts the highlighted choice.
For memory, processor count and disk size, type a whole number or press Enter to keep the displayed value.
Use **Back** to change an earlier answer. The review lists every choice and the destination before you save.
Choose **Cancel** or close input before saving to leave the file alone. Run the same command again to
reconfigure. You can also press **F** in `mvl tui` to open setup.

For hosts without console key input, use `.\mvl.bat setup --plain`. Press Enter to keep a value and type
`back` or `cancel` when needed. At review type `save` to apply. For an explicitly unattended setup run:

```powershell
.\mvl.bat setup --non-interactive --hv auto --mem 8192 --cpus 4 --disk 96 --net nat --json
```

Omitted options retain the saved values, or the displayed factory defaults on first run.
The command validates its inputs, writes `machine-defaults.json` under the same state root used by
`mvl`, and reads it back. Use the global `--home <directory>` option or `MVL_HOME` to use a separate
state root. The CLI returns a nonzero code for cancellation, invalid input or a failed write.
When a config is invalid, preserve it before correcting it. No account or credential is needed.

The defaults apply to `mvl new`, the creation path of `mvl up`, and **N** in `mvl tui`. Explicit
creation arguments still take precedence. Existing virtual machines and their settings stay as they
are. Setup prepares the defaults only. Create or start a lab machine from the manager or CLI when
you are ready.

## 設定虛擬機預設值

喺 PowerShell 執行 `.\mvl.bat setup`。用上下鍵揀平台同網絡，撳 Enter 確認。
輸入記憶體、處理器數量同磁碟大小，或者撳 Enter 保留畫面顯示嘅值。揀 **返回** 可以改返之前嘅答案，
去到覆核畫面先揀 **儲存**。想用逐行輸入就加 `--plain`，想自動設定就用上面嘅
`--non-interactive` 指令。取消會保留原本嘅設定。下次重新執行指令就可以更改設定。
呢啲預設值只會用喺新建虛擬機，現有虛擬機會保留原本設定。設定過程唔需要登入，亦唔會啟動虛擬機。
