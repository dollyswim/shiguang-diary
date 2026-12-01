# 拾光日記：給 Claude 的工作規則

## 溝通
- 一律用繁體中文回覆使用者；程式碼註解、提交訊息、文件也用繁體中文。只有使用者問英文學習問題時才用英文。
- 詳細回答前先釐清方向；需要使用者決定的事，用可點選的選擇題（附建議選項）。
- 每階段完成後回報：修改檔案、新增功能、測試結果、已知問題、下一步。

## 專案
- 規格：`docs/SPEC.md`（V1.2）。階段紀錄：`docs/PHASE*_REPORT.md`。
- 純 HTML／CSS／JS 的 PWA，不需建置。測試：`npm test`（單元）、`npm run test:e2e`（Playwright 手機尺寸）。範例 Word 檔：`npm run samples`（輸出到 `samples/`）。
- Word 排版參數集中在 `js/export/layout.js`，Word 產生器與預覽都從這裡取值，不要在別處寫死數字。
- `vendor/docx.mjs` 是 npm `docx` 的 `dist/index.mjs` 副本；升級時兩邊版本要一致。
- 保留既有存檔：IndexedDB 升級只新增欄位與 store，在遷移中補預設值，不刪除資料。
- 未經使用者確認，不擴充規格範圍。
- 改 JS／CSS／圖示時：升 `js/version.js` 的 `APP_VERSION`，同步 `sw.js` 的 `VERSION`；新檔案加入 `sw.js` 的 `SHELL`（`npm test` 會檢查）。
- 部署：GitHub Pages（`main` 分支根目錄），網址 `https://dollyswim.github.io/shiguang-diary/`。
