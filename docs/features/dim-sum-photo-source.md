# Startup dish photos · 啟動點心圖片

The startup greeting reads English and Traditional Chinese dish names from the [public catalogue](https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json). It uses only uploaded image assets in the [catalogue releases](https://github.com/Ding-Ding-Projects/dim-sum-photos/releases) whose tags begin with `catalog-v1`. Material VM Labs does not bundle or republish those images. The source project does not currently declare a reusable photo license.

啟動問候會由[公開目錄](https://raw.githubusercontent.com/Ding-Ding-Projects/dim-sum-photos/main/catalog/index.json)讀取點心嘅英文同繁體中文名稱。圖片只會用[目錄版本](https://github.com/Ding-Ding-Projects/dim-sum-photos/releases)入面已上載、而標籤以 `catalog-v1` 開頭嘅資產。Material VM Labs 唔會將圖片打包或者重新發佈。來源項目目前冇列明可重用圖片嘅授權條款。

The desktop process verifies each photo against the catalogue release's SHA-256 digest before displaying it. It stores verified bytes in the app data folder with a catalogue revision and a count of omitted records. If a dish has no eligible asset, the greeting leaves it out. If the chosen download fails verification or the service is unavailable and no verified photo is cached, the greeting is skipped and startup continues.

桌面程式顯示圖片之前，會用目錄版本提供嘅 SHA-256 摘要核對。通過核對嘅圖片會存入應用程式資料夾，並記錄目錄修訂版本同略過嘅記錄數目。如果某款點心冇合資格嘅圖片，就唔會選用。如果下載嘅圖片核對失敗，或者服務暫時用唔到而又冇已核實嘅快取，程式會略過問候，照常啟動。

Run `node --test tests/dim-sum-photo-source.test.mjs` to check the source selection, digest validation, and cache recovery with isolated fixtures.

執行 `node --test tests/dim-sum-photo-source.test.mjs`，可以用獨立測試資料核對圖片來源、摘要驗證同快取復原。
