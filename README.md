# 拾光日記

> 把平凡的日子，慢慢收藏。

輕量、療癒的個人圖文日記 PWA：用手機記錄短文與照片，並匯出 A4 Word 文件，方便列印和收藏。

規格書：[`docs/SPEC.md`](docs/SPEC.md)

## 目前進度

| 階段 | 內容 | 狀態 |
|---|---|---|
| 一 | Word 匯出原型 | ✅ 完成（Windows Word 實測通過） |
| 二 | 日記核心功能 | ✅ 完成（`docs/PHASE2_REPORT.md`） |
| 三 | 完整匯出（多選、封面設定、預覽） | ✅ 完成（`docs/PHASE3_REPORT.md`） |
| 四 | 視覺、備份還原、PWA 離線 | 未開始 |

## 階段一：檢查範例 Word 檔

`samples/` 資料夾裡有範例檔，下載後用 Microsoft Word 開啟：

| 檔案 | 檢查重點 |
|---|---|
| `A_純文字.docx` | A4、邊界 2cm、微軟正黑體、1.5 倍行距 |
| `B_單張照片.docx` | 照片置中、不變形 |
| `C_雙張照片_無標題.docx` | 兩張高度一致、無標題時沒有空白 |
| `封面0張～5張_*.docx` | 各封面版型都在同一頁；封面沒有頁碼、內頁從 1 開始；長文跨頁；同一天兩篇的順序 |

`docs/phase1-preview/` 有轉成圖片的預覽（用 LibreOffice 轉出，字型和 Word 不同，只供參考）。

## 開發

```bash
npm install
npm test          # 單元測試
npm run test:e2e  # 手機尺寸 E2E 測試（Playwright）
npm run samples   # 重新產生 samples/ 的範例 Word 檔
npx http-server . # 或任何靜態伺服器，開啟 /index.html 使用 App
```

## 目錄

```
index.html                 App 入口
js/app.js                  路由
js/db.js                   IndexedDB 資料層
js/diary.js                日記純邏輯（排序、搜尋、摘要）
js/image.js                照片壓縮與縮圖
js/views/                  首頁、編輯頁、匯出頁、設定頁
js/export/preview.js       A4 示意預覽（與 Word 共用排版參數）
js/export/export-file.js   產生 Word、下載與分享
js/export/layout.js        排版參數（A4、邊界、字級、顏色）
js/export/docx-builder.js  Word 產生器（內頁 A/B/C、封面 0～5 張、頁碼）
js/export/cover-layout.js  封面版型（依照片張數）
js/export/photo-fit.js     照片縮放與封面裁切計算
js/export/naming.js        日期、排序、檔名
vendor/docx.mjs            docx.js 本機副本（離線用）
prototype.html             階段一瀏覽器原型
```

安裝、部署與備份說明會在階段四補齊。
