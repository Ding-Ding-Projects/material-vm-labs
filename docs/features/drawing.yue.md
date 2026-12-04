# 畫圖同標註

喺空白畫板或者你打開嘅圖片上面畫嘢，有七枝筆、橡皮擦、復原同重做，可以匯出 SVG 或 PNG。

狀態：**已推出**，三個桌面 app 都有。文件網站冇。未喺打包版本度檢查過。

## 佢做啲咩

七枝筆各有自己嘅粗幼變化：Pencil、Pen 同 Brush 畫得快會變幼；Fineliner 同 Highlighter 粗幼不變；Fountain Pen 跟方向變。範圍橡皮擦只會擦走掂到嘅部分。㩒住 Shift 會將筆劃鎖去最近嘅八個方向之一。有顏色、大細、重開之後仲喺度嘅復原同重做、有保護嘅清除，同最多十個儲起嘅版本。匯出 SVG 同 1x 至 3x 嘅 PNG，用同畫面一樣嘅程式畫。工具列可以轉做筆、調色盤、滑桿或者縮細嘅圓碟。筆劃只會留喺呢部機。呢個工具跟 Drawesome 嘅工具組，但係喺呢個 repository 寫嘅。

## 喺邊度

每個桌面 app 嘅 **Tools → Drawing and annotation**。打開 PNG、JPEG 或 WebP 圖片就可以喺上面畫。

## 未做嘅嘢

冇螢幕截圖功能：先用系統工具截圖，再打開佢。

## 點樣檢查過

睇過 `companion/renderer/shared/tools/guidance-draw.js` 嘅原始碼。呢個工具暫時冇自動測試，亦未做過打包版本測試。

## 建議文章

- [所有功能同佢哋嘅狀態](README.md)
