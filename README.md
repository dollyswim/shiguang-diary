# 拾光日記

> 把平凡的日子，慢慢收藏。

輕量、療癒的個人圖文日記 App（PWA）。在手機上寫短文、放照片，再匯出成 A4 Word 文件，方便列印、裝訂和收藏。日記只存在你的手機上，不會上傳到任何伺服器。

- 規格書：[`docs/SPEC.md`](docs/SPEC.md)（V1.2）
- 階段報告：[一](docs/PHASE1_REPORT.md)、[二](docs/PHASE2_REPORT.md)、[三](docs/PHASE3_REPORT.md)、[四](docs/PHASE4_REPORT.md)

## 安裝到 Android 手機

1. 用 **Chrome** 開啟 App 網址（部署方式見下方，例如 `https://dollyswim.github.io/shiguang-diary/`）。
2. 第一次開啟後，等幾秒讓 App 下載完成。
3. 點右上角「⋮」→「**加到主畫面**」或「**安裝應用程式**」。
4. 之後從主畫面的「拾光日記」圖示開啟。安裝完成後，**沒有網路也能使用**（寫日記、匯出 Word、備份）。

有新版本時，畫面上方會出現「有新版本的拾光日記　點此更新」，點了才會更新，不會打斷正在寫的日記。

## 操作方式

| 想做的事 | 怎麼做 |
|---|---|
| 寫日記 | 首頁按「寫一篇日記」。日期自動帶入今天，可修改；標題可不填；內容會自動儲存 |
| 加照片 | 編輯頁按「新增照片」，每篇最多 2 張；可替換、刪除、交換順序 |
| 找日記 | 首頁搜尋框輸入關鍵字，多個關鍵字用空白分開 |
| 刪除日記 | 打開日記，按最下方「刪除這篇日記」，再確認一次 |
| 匯出一篇 | 打開日記，按「匯出 Word」 |
| 匯出多篇 | 首頁按「選取」，勾選日記（或「全選」），再按底部「匯出 Word」 |
| 做封面 | 匯出頁打開「加入封面」，填標題、作者等文字，選 0～5 張照片，版型會自動套用 |
| 存檔 | 匯出完成後按「下載到手機」，或「分享」直接傳到 Word、雲端硬碟、LINE |

正式列印請用電腦版 Microsoft Word 開啟，字型（微軟正黑體）和版面最準確；手機版 Word 沒有這個字型，版面會略有不同。

## 備份與還原（很重要）

日記只存在這台手機的瀏覽器裡。**清除瀏覽器資料、移除網站資料、換手機，都可能讓日記遺失。**

- **備份**：設定（首頁右上角齒輪）→「備份全部日記」→「下載備份檔」或「分享」存到雲端硬碟。檔名像 `拾光日記_備份_20261201_0930.zip`。
- **資料很多時**：用「依年份備份」，一年一個檔案，手機比較不會記憶體不足。
- **還原**：設定 →「選擇備份檔還原」→ 選 ZIP 檔 → 確認。已經在手機上的日記不會重複；同一篇日記保留比較新的版本。還原失敗時，現有資料不會改變。
- 建議每個月備份一次；超過 30 天沒備份，設定頁會提醒。

## 部署（GitHub Pages）

App 是純靜態檔案，不需要建置，任何 HTTPS 靜態網站都能放。用 GitHub Pages：

1. 程式庫需為公開（免費方案的 Pages 只支援公開程式庫）：GitHub 程式庫頁 → Settings → General → 最下方 Danger Zone → Change visibility → Make public。
2. Settings → Pages → Build and deployment → Source 選「Deploy from a branch」，Branch 選 `main`、資料夾 `/ (root)` → Save。
3. 等 1～2 分鐘，網址為 `https://<帳號>.github.io/shiguang-diary/`。

之後推送到 `main` 就會自動更新網站。

## 開發

```bash
npm install
npm test          # 單元測試（Word 排版、日記邏輯、備份、PWA 設定）
npm run test:e2e  # 手機尺寸 E2E 測試（Playwright，模擬 Pixel 7）
npm run samples   # 重新產生 samples/ 的範例 Word 檔
npx http-server . # 本機開啟 http://localhost:8080/
```

改動 JS／CSS／圖示時：升級 `js/version.js` 的 `APP_VERSION`，並同步 `sw.js` 的 `VERSION`；新檔案要加入 `sw.js` 的 `SHELL`（`npm test` 會檢查）。

## 目錄

```
index.html                 App 入口
manifest.webmanifest       安裝設定
sw.js                      Service Worker（離線快取、版本更新）
css/app.css                畫面樣式（森林系 × 日系手帳）
icons/                     App 圖示
js/app.js                  路由、離線與更新提示
js/db.js                   IndexedDB 資料層
js/diary.js                日記純邏輯（排序、搜尋、摘要）
js/image.js                照片壓縮與縮圖
js/backup.js               備份與還原（ZIP）
images/desk.svg            首頁書桌插圖
icons/mark.svg             小圖示（瀏覽器分頁、首頁標題）
js/views/                  首頁、編輯頁、匯出頁、設定頁
js/export/layout.js        Word 排版參數（A4、邊界、字級、顏色）
js/export/docx-builder.js  Word 產生器（內頁 A/B/C、封面 0～5 張、頁碼）
js/export/cover-layout.js  封面版型與高度預算
js/export/photo-fit.js     照片縮放與封面裁切
js/export/preview.js       A4 示意預覽（與 Word 共用排版參數）
js/export/export-file.js   產生 Word、下載與分享
js/export/naming.js        日期、排序、檔名
vendor/                    docx.js、JSZip 本機副本（離線用）
samples/                   範例 Word 檔
test/                      單元測試與 E2E 測試
```
