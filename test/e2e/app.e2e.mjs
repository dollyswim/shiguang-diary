// 階段二 E2E：在模擬 Android 手機（Pixel 7）上操作日記功能
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const FIX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures');

let browser, srv, base;
before(async () => { srv = await startServer(); base = srv.url; browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.server.close(); });

async function newPage() {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'zh-TW' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}/index.html#/`);
  await page.waitForSelector('body[data-ready]');
  return { ctx, page, errors };
}
const waitSaved = (page) => page.waitForFunction(() => document.querySelector('.save-status')?.textContent.startsWith('已儲存'));
// 等資料庫裡第一篇日記的照片 id 符合條件（避免畫面還停在上一次的「已儲存」）
// 註：waitForFunction 不能用 async 判斷式（Promise 一律視為成立），所以在 Node 端輪詢
async function waitImageIds(page, check) {
  const fn = new Function('ids', `return ${check}`);
  for (let i = 0; i < 50; i++) {
    const ids = await page.evaluate(async () => (await (await import('/js/db.js')).getAllEntries())[0]?.imageIds || []);
    if (fn(ids)) return ids;
    await page.waitForTimeout(200);
  }
  throw new Error(`等候逾時：${check}`);
}

test('新增日記、自動儲存、重開後仍在', async () => {
  const { ctx, page, errors } = await newPage();
  assert.match(await page.textContent('.empty'), /還沒有日記/);
  await page.click('text=寫一篇日記');
  await page.waitForSelector('.title-input');
  // 日期自動帶入今天
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  assert.equal(await page.inputValue('input[type=date]'), today);
  await page.fill('.title-input', '第一篇日記');
  await page.fill('.content-input', '今天天氣很好。\n去公園散步。');
  await waitSaved(page);
  assert.match(page.url(), /#\/entry\//, '第一次儲存後網址換成這篇的 id');
  await page.reload();
  await page.waitForSelector('.title-input');
  assert.equal(await page.inputValue('.title-input'), '第一篇日記');
  assert.equal(await page.inputValue('.content-input'), '今天天氣很好。\n去公園散步。');
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.match(await page.textContent('.entry-card'), /第一篇日記/);
  assert.match(await page.textContent('.entry-card'), /今天天氣很好。 去公園散步。/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('空白新日記不建立；返回時未滿 0.8 秒的內容也會存', async () => {
  const { ctx, page } = await newPage();
  await page.click('text=寫一篇日記');
  await page.waitForSelector('.title-input');
  await page.click('[aria-label=返回]');
  await page.waitForSelector('body[data-ready="#/"]');
  assert.match(await page.textContent('.empty'), /還沒有日記/);
  // 快速輸入後立刻返回
  await page.click('text=寫一篇日記');
  await page.fill('.content-input', '很快就離開');
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.match(await page.textContent('.entry-card'), /很快就離開/);
  assert.match(await page.textContent('.entry-title'), /無標題/);
  await ctx.close();
});

test('照片：新增兩張、交換、替換、刪除，縮圖顯示在列表', async () => {
  const { ctx, page, errors } = await newPage();
  await page.click('text=寫一篇日記');
  await page.fill('.title-input', '有照片的一天');
  await page.setInputFiles('input[type=file]', [path.join(FIX, 'portrait.jpg'), path.join(FIX, 'landscape.jpg'), path.join(FIX, 'square.jpg')]);
  await page.waitForSelector('.polaroid:nth-of-type(2)');
  assert.equal(await page.locator('.polaroid').count(), 2, '最多 2 張');
  assert.match(await page.textContent('#toast'), /最多 2 張/);
  assert.equal(await page.locator('.add-photo').count(), 0);
  await waitSaved(page);

  const rec = await page.evaluate(async () => {
    const { getAllEntries, getImage } = await import('/js/db.js');
    const [e] = await getAllEntries();
    const imgs = await Promise.all(e.imageIds.map(getImage));
    return { ids: e.imageIds, dims: imgs.map((i) => [i.width, i.height, i.size, i.mimeType, !!i.thumbnail]) };
  });
  assert.equal(rec.ids.length, 2);
  assert.deepEqual(rec.dims[0].slice(0, 2), [1200, 1600], '直式照片長邊不超過 1600、不放大');
  assert.deepEqual(rec.dims[1].slice(0, 2), [1600, 1200]);
  assert.ok(rec.dims.every((d) => d[2] <= 350 * 1024 && d[3] === 'image/jpeg' && d[4]));

  // 交換順序
  await page.click('text=交換順序');
  await waitImageIds(page, `ids[0] === ${JSON.stringify(rec.ids[1])}`);
  const swapped = await page.evaluate(async () => (await (await import('/js/db.js')).getAllEntries())[0].imageIds);
  assert.deepEqual(swapped, [rec.ids[1], rec.ids[0]]);

  // 刪除第 1 張（需確認），舊照片從資料庫移除
  await page.locator('.polaroid').first().locator('text=刪除').click();
  await page.click('dialog >> text=刪除');
  await page.waitForFunction(() => document.querySelectorAll('.polaroid').length === 1);
  await waitImageIds(page, 'ids.length === 1');
  const after1 = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    return { ids: (await db.getAllEntries())[0].imageIds, stats: await db.stats() };
  });
  assert.equal(after1.ids.length, 1);
  assert.equal(after1.stats.imageCount, 1, '刪除的照片沒有殘留');

  // 替換剩下那張
  await page.locator('.polaroid').first().locator('text=替換').click();
  await page.setInputFiles('input[type=file]', path.join(FIX, 'wide.jpg'));
  await waitImageIds(page, `ids.length === 1 && ids[0] !== ${JSON.stringify(after1.ids[0])}`);
  const after2 = await page.evaluate(async () => {
    const db = await import('/js/db.js');
    const [e] = await db.getAllEntries();
    return { ids: e.imageIds, w: (await db.getImage(e.imageIds[0])).width, stats: await db.stats() };
  });
  assert.notEqual(after2.ids[0], after1.ids[0]);
  assert.equal(after2.w, 1600);
  assert.equal(after2.stats.imageCount, 1, '被替換的照片沒有殘留');

  await page.click('[aria-label=返回]');
  await page.waitForFunction(() => document.querySelector('.entry-thumb img')?.src.startsWith('blob:'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('無法讀取的圖片格式顯示提示', async () => {
  const { ctx, page } = await newPage();
  await page.click('text=寫一篇日記');
  await page.setInputFiles('input[type=file]', { name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: Buffer.from('not really an image') });
  await page.waitForFunction(() => /HEIC/.test(document.getElementById('toast').textContent));
  assert.equal(await page.locator('.polaroid').count(), 0);
  await ctx.close();
});

test('修改日期、搜尋、刪除日記', async () => {
  const { ctx, page } = await newPage();
  for (const [title, content] of [['銀杏', '公園的銀杏黃了'], ['紅茶', '早上的紅茶'], ['晚餐', '咖哩飯']]) {
    await page.click('text=寫一篇日記');
    await page.fill('.title-input', title);
    await page.fill('.content-input', content);
    if (title === '銀杏') { await page.fill('input[type=date]', '2026-01-01'); await page.dispatchEvent('input[type=date]', 'change'); }
    await waitSaved(page);
    await page.click('[aria-label=返回]');
    await page.waitForSelector('.entry-card');
  }
  // 日期 2026-01-01 那篇排最後，星期正確
  const cards = await page.locator('.entry-card').allTextContents();
  assert.match(cards.at(-1), /2026年1月1日　星期四.*銀杏/);
  await page.fill('.search input', '銀杏');
  assert.equal(await page.locator('.entry-card').count(), 1);
  assert.match(await page.textContent('.list-meta'), /找到 1 篇/);
  await page.fill('.search input', '紅茶 早上');
  assert.equal(await page.locator('.entry-card').count(), 1);
  await page.fill('.search input', '');
  assert.equal(await page.locator('.entry-card').count(), 3);

  // 刪除：先取消，再確認
  await page.click('.entry-card >> text=晚餐');
  await page.waitForSelector('.title-input');
  await page.click('text=刪除這篇日記');
  await page.click('dialog >> text=取消');
  assert.equal(await page.inputValue('.title-input'), '晚餐');
  await page.click('text=刪除這篇日記');
  await page.click('dialog >> button[value=ok]');
  await page.waitForSelector('body[data-ready="#/"]');
  await page.waitForSelector('.entry-card');
  assert.equal(await page.locator('.entry-card').count(), 2);
  await ctx.close();
});

test('單篇匯出：首頁「匯出 Word」勾一篇，預設不加封面；編輯頁沒有匯出按鈕', async () => {
  const { ctx, page, errors } = await newPage();
  assert.ok(await page.isDisabled('.export-start'), '沒有日記時不能匯出');
  await page.click('text=寫一篇日記');
  await page.fill('.title-input', '匯出測試');
  await page.fill('.content-input', '這篇要匯出。');
  await page.setInputFiles('input[type=file]', path.join(FIX, 'landscape.jpg'));
  await page.waitForSelector('.polaroid');
  assert.equal(await page.locator('.editor-actions >> text=匯出 Word').count(), 0, '編輯頁不放匯出');
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.ok(!(await page.isVisible('.select-hint')));
  await page.click('.export-start');
  assert.ok(await page.isVisible('.select-hint'), '顯示勾選提示');
  assert.match(await page.textContent('.export-start'), /取消匯出/);
  await page.click('.entry-card');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('body[data-ready="#/export"]');
  assert.match(await page.textContent('.card'), /1 篇/);
  assert.equal(await page.isChecked('.switch-row input'), false);
  await page.waitForSelector('.a4');
  assert.equal(await page.locator('.a4-cover').count(), 0);
  assert.equal(await page.locator('.a4').count(), 1);
  await page.click('text=確認匯出');
  await page.waitForSelector('.result:not([hidden])');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載到手機')]);
  const { statSync } = await import('node:fs');
  assert.ok(statSync(await dl.path()).size > 20000);
  assert.match(await page.textContent('.result .file-name'), /^\d{4}-\d{2}-\d{2}_匯出測試\.docx$/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('多篇選取、封面設定、預覽、匯出內容正確，封面文字會被記住', async () => {
  const { ctx, page, errors } = await newPage();
  // 準備 3 篇，前兩篇有照片
  const specs = [['2026-11-28', '安靜的早晨', ['portrait.jpg']], ['2026-11-29', '銀杏', ['landscape.jpg', 'square.jpg']], ['2026-11-30', '晚餐', []]];
  for (const [d, t, f] of specs) {
    await page.click('text=寫一篇日記');
    await page.fill('input[type=date]', d); await page.dispatchEvent('input[type=date]', 'change');
    await page.fill('.title-input', t);
    await page.fill('.content-input', `${t}的內容`);
    if (f.length) { await page.setInputFiles('input[type=file]', f.map((x) => path.join(FIX, x))); await page.waitForSelector(`.polaroid:nth-of-type(${f.length})`); }
    await waitSaved(page);
    await page.click('[aria-label=返回]');
    await page.waitForSelector('.entry-card');
  }
  // 多篇選取
  await page.click('.export-start');
  assert.ok(await page.isVisible('.select-bar'));
  assert.ok(await page.isDisabled('.select-bar >> text=下一步'));
  await page.click('.entry-card >> text=晚餐');
  await page.click('.entry-card >> text=安靜的早晨');
  assert.equal(await page.textContent('.select-count strong'), '2');
  assert.match(page.url(), /#\/$/, '選取模式點卡片不會打開日記');
  await page.click('.select-bar >> text=全選');
  assert.equal(await page.textContent('.select-count strong'), '3');
  await page.click('.select-bar >> text=清除');
  assert.equal(await page.textContent('.select-count strong'), '0');
  await page.click('.entry-card >> text=安靜的早晨');
  await page.click('.entry-card >> text=銀杏');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('body[data-ready="#/export"]');
  assert.match(await page.textContent('.card'), /2 篇.*2026\.11\.28 – 2026\.11\.29.*3 張/s);

  // 封面預設開啟、0 張 → 素雅
  assert.equal(await page.isChecked('.switch-row input'), true);
  assert.match(await page.textContent('.template-note'), /素雅（0 張/);
  assert.equal(await page.inputValue('input[aria-label=日期範圍]'), '2026.11.28 – 2026.11.29');
  await page.fill('input[aria-label=主標題]', '我們的秋天時光收藏冊超過十二字');
  assert.equal((await page.inputValue('input[aria-label=主標題]')).length, 12, '主標題限 12 字');
  await page.fill('input[aria-label=主標題]', '我們的秋天');
  await page.fill('input[aria-label="作者（選填）"]', '小拾');
  // 從日記選 3 張 → 歲月拼圖；再從相簿加 3 張 → 只能加到 5 張
  await page.click('text=從日記選照片');
  await page.waitForSelector('.picker button');
  const pick = page.locator('.picker button');
  assert.equal(await pick.count(), 3);
  for (let i = 0; i < 3; i++) await pick.nth(i).click();
  assert.match(await page.textContent('.template-note'), /歲月拼圖（3 張/);
  await page.setInputFiles('.card input[type=file]', [path.join(FIX, 'wide.jpg'), path.join(FIX, 'portrait.jpg'), path.join(FIX, 'square.jpg')]);
  await page.waitForFunction(() => document.querySelectorAll('.cover-photo').length === 5);
  assert.match(await page.textContent('.template-note'), /時光收藏（5 張/);
  assert.match(await page.textContent('#toast'), /最多 5 張/);
  // 調整順序、刪除一張 → 4 張
  await page.locator('.cover-photo').nth(0).locator('[aria-label=往後]').click();
  await page.locator('.cover-photo').nth(4).locator('[aria-label=刪除]').click();
  await page.waitForFunction(() => document.querySelectorAll('.cover-photo').length === 4);
  assert.match(await page.textContent('.template-note'), /歲月拼圖（4 張/);

  // 預覽：封面 + 2 篇，封面有 4 張照片、標題正確
  await page.waitForFunction(() => document.querySelectorAll('.a4-cover img').length === 4);
  assert.equal(await page.locator('.a4').count(), 3);
  assert.match(await page.textContent('.a4-cover'), /我們的秋天.*小拾/s);

  // 版面不可超出手機寬度（超出時手機會縮小整頁，按鈕位置跟著錯開）
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && innerWidth === 412), true, '沒有水平捲動');
  // 匯出並檢查 docx 內容
  await page.click('text=確認匯出');
  await page.waitForSelector('.result:not([hidden])');
  assert.match(await page.textContent('.result .file-name'), /^我們的秋天_\d{8}\.docx$/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載到手機')]);
  const { readFileSync } = await import('node:fs');
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(readFileSync(await dl.path())));
  const doc = strFromU8(files['word/document.xml']);
  assert.ok(doc.includes('我們的秋天') && doc.includes('小拾') && doc.includes('2026.11.28 – 2026.11.29'));
  assert.equal((doc.match(/<w:sectPr>/g) || []).length, 2, '封面與內頁兩節');
  assert.equal((doc.match(/<wp:inline/g) || []).length, 4 + 3, '封面 4 張＋內頁 3 張');
  assert.ok(doc.indexOf('安靜的早晨') < doc.indexOf('銀杏'), '由舊至新');
  assert.ok(!doc.includes('晚餐'), '沒選的日記不匯出');

  // 再次進入匯出頁：封面文字被記住
  await page.click('text=回到首頁');
  await page.waitForSelector('.select-bar');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('body[data-ready="#/export"]');
  assert.equal(await page.inputValue('input[aria-label=主標題]'), '我們的秋天');
  assert.equal(await page.inputValue('input[aria-label="作者（選填）"]'), '小拾');
  assert.equal(await page.locator('.cover-photo').count(), 0, '封面照片不保存');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('重新整理匯出頁時提示回到首頁', async () => {
  const { ctx, page } = await newPage();
  await page.goto(`${base}/index.html#/export`);
  await page.reload();
  await page.waitForSelector('body[data-ready="#/export"]');
  assert.match(await page.textContent('.empty'), /沒有要匯出的日記/);
  await ctx.close();
});

test('每個頁面在手機寬度都沒有水平捲動', async () => {
  const { ctx, page } = await newPage();
  const noOverflow = async (label) => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && innerWidth === 412), true, `${label} 超出手機寬度`);
  await noOverflow('空白首頁');
  await page.click('text=寫一篇日記');
  await page.fill('.title-input', '一個很長很長很長很長很長很長很長很長很長很長很長很長很長很長的標題');
  await page.setInputFiles('input[type=file]', [path.join(FIX, 'wide.jpg'), path.join(FIX, 'portrait.jpg')]);
  await page.waitForSelector('.polaroid:nth-of-type(2)');
  await noOverflow('編輯頁');
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  await page.click('.export-start');
  await page.click('.entry-card');
  await noOverflow('選取模式');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('.a4');
  await page.check('.switch-row input');
  await page.click('text=從日記選照片');
  await page.locator('.picker button').nth(0).click();
  await page.locator('.picker button').nth(1).click();
  await page.waitForFunction(() => document.querySelectorAll('.a4-cover img').length === 2);
  await noOverflow('匯出頁');
  await page.goto(`${base}/index.html#/settings`);
  await page.waitForSelector('.card');
  await noOverflow('設定頁');
  await ctx.close();
});

test('1000 篇模擬資料：列表分批顯示、捲動載入、搜尋流暢', async () => {
  const { ctx, page, errors } = await newPage();
  const seedMs = await page.evaluate(async () => {
    const { saveEntry } = await import('/js/db.js');
    const t0 = performance.now();
    const body = '早上醒來的時候，窗外的光剛好落在書桌上。泡了一杯熱紅茶，看著杯口的蒸氣慢慢散開。'.repeat(4);
    const base = new Date(2024, 0, 1).getTime();
    await Promise.all(Array.from({ length: 1000 }, (_, i) => {
      const d = new Date(base + i * 86400000);
      const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return saveEntry({ id: `seed-${i}`, diaryDate: ds, title: `第 ${i + 1} 篇`, content: `${body}編號${i + 1}`, imageIds: [], createdAt: i, updatedAt: i });
    }));
    return performance.now() - t0;
  });
  const t0 = Date.now();
  await page.reload();
  await page.waitForSelector('.entry-card');
  const loadMs = Date.now() - t0;
  assert.match(await page.textContent('.list-meta'), /共 1000 篇/);
  assert.equal(await page.locator('.entry-card').count(), 40, '一次只顯示 40 篇');
  assert.match(await page.textContent('.entry-card'), /第 1000 篇/, '最新的在最上面');
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 20000); await page.waitForTimeout(150); }
  assert.ok(await page.locator('.entry-card').count() > 40, '捲動後載入更多');
  const s0 = Date.now();
  await page.fill('.search input', '編號777');
  await page.waitForFunction(() => document.querySelectorAll('.entry-card').length === 1);
  const searchMs = Date.now() - s0;
  console.log(`  寫入 1000 篇 ${seedMs.toFixed(0)}ms、開啟列表 ${loadMs}ms、搜尋 ${searchMs}ms`);
  assert.ok(loadMs < 3000 && searchMs < 1000);
  assert.deepEqual(errors, []);
  await ctx.close();
});
