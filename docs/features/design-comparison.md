# Comparing a design board with a built screen

Run `python scripts/compare-design.py reference.json product.json output-folder` with Python 3.11+ and Pillow. Use a new output folder. The command checks both PNG hashes, both source hashes, the original board against the current commit, dimensions and matching capture settings. Exit 0 means byte-equivalent decoded pixels, 1 means visible or alpha-channel differences, and 2 means comparison unavailable.

Each capture producer writes a JSON receipt with the following fields. Paths resolve from the receipt. Retain both original PNGs and receipts. Use a checked-in board as the reference source and the exact built executable or bundle as the product source.

```json
{
  "kind": "reference",
  "route": "actual board or application route",
  "tuple": {"screen":"Main","state":"idle","theme":"light","width":1440,"height":960,"scale":100,"locale":"en","motionTimeMs":0},
  "source":"relative path to original board",
  "sourceSha256":"SHA-256 of those bytes",
  "png":"reference.png",
  "pngSha256":"SHA-256 of the captured PNG"
}
```

The other receipt sets `kind` to `product`. Width and height are CSS pixels and scale is an integer percentage. The output contains a labelled side-by-side sheet, a maximum channel-difference grayscale image, and a JSON report with the differing pixel count and bounding box. These checks establish file integrity and compare pixels. Source-to-screen provenance, route execution, capture isolation, fixture determinism, component registration and approval of intentional differences require independent inspection.

## 廣東話

用相同畫面、狀態、主題、語言、時間、尺寸同縮放比例，各自保存設計原稿同正式版本嘅 PNG 同 JSON 記錄。執行上面嘅指令後，打開並排圖同差異圖核對。有差異會傳回 1，資料不足會傳回 2。工具只比較提供嘅檔案，畫面來源要另外核實。
