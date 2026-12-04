# 登記自架 runner

```bat
gh api -X POST repos/owner/name/actions/runners/registration-token --jq .token | mvl runner add proof-1 --repo owner/name --labels extra-label
```

- **只限私人。** `mvl` 會經 `gh` 讀 repository 嘅可見度，唔係 `PRIVATE` 嘅一律拒絕。公開 repository 上面嘅自架 runner 會幫陌生人行佢哋嘅 pull request。
- **Token 由標準輸入傳入**，經 hypervisor 嘅記憶體內客機變數（VMware 用 `guestinfo.mvl.runnertoken`，VirtualBox 用臨時嘅 `/MVL/RunnerToken` 屬性）交俾客機，客機一用完就即刻清走。佢永遠唔會寫入受追蹤嘅檔案、`vm.json` 或者日誌。
- 喺客機入面，會下載最新嘅 `actions/runner` release，用 release notes 入面嘅值對過佢嘅 SHA-256，再登記做一個以 `mvlbuilder` 身份運行嘅服務。
- 標籤：`self-hosted`、`Windows`、`X64`（由 runner 自己加），再加 `material-vm-labs`、`mvl-<project>` 同任何 `--labels`。
- `mvl runner rm proof-1 --repo owner/name` 會由 repository 移除佢。`mvl rm` 會喺刪除部機之前移除所有登記。
- 養緊自架 runner 嘅機唔會俾 `mvl build` 或者 `mvl up` 還原，所以自架 runner 永遠唔會變成孤兒。

喺 workflow 入面用 `runs-on: [self-hosted, windows, material-vm-labs]` 就用得。
