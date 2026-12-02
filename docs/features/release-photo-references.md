# Release photo references / 發行版本相片連結

Each automated release may include the exact English and Traditional Chinese dish names from the public catalogue, a link to the published photo, and the SHA-256 supplied by the hosting service. The release notes record the dish identifier so later releases can skip it. The script checks the public download with a HEAD request. Photo bytes stay with the publisher.

每個自動發行版本可以列出公開目錄入面嘅英文同繁體中文菜名、已發佈嘅相片連結，同埋寄存服務提供嘅 SHA-256。發行說明記低菜式識別碼，之後就可以跳過已用過嘅菜式。程式用 HEAD 請求確認公開下載連結，相片由原本嘅發佈者保管。

If the public photo, catalogue, or release history cannot be verified in time, the normal release uses its version alone and records the reason. Photo lookup never changes the package version or tag.

如果未能及時核實公開相片、目錄或者發行記錄，正常發行照常用版本號，並註明原因。查相片唔會改套件版本或者標籤。
