# 完整顏色選擇器

一個連續嘅顏色選擇器兼轉換器，仲可以設定 app 嘅強調色。

狀態：**進行中**。三個桌面 app 已經有；文件網站未有。

## 佢做啲咩

有飽和度同亮度嘅色板、色相同透明度滑桿，同埋可以用任何寫法自由輸入。佢可以喺顏色名、HEX、HEX8、RGB、HSL、HSV、HWB、CIELAB、LCH、OKLab、OKLCH 同 CMYK 之間轉換，講明而家用緊邊個色彩空間同顯示色域，喺會被裁剪之前提你但保留你輸入嘅值，同埋顯示對比度。平台有 EyeDropper 嘅話會俾你用。儲起嘅顏色可以匯出同匯入做檔案。會郁嘅彩虹係其中一個選擇；減少動畫嘅時候會停喺一個色相。揀咗嘅強調色會蓋過 app 嘅主色。

## 喺邊度

每個桌面 app 嘅 **Tools → Colour picker**，同 manager 嘅 Settings。

## 未做嘅嘢

- 外觀設定嘅固定主色色板仲喺旁邊。
- 文件網站冇顏色選擇器。
- 未喺打包版本度檢查過。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/personal-color.js` 嘅原始碼，同 `tests/personal.test.mjs` 入面嘅顏色測試。未做過打包版本測試。

## 建議文章

- [揀標誌](logo-choice.md)
- [所有功能同佢哋嘅狀態](README.md)
