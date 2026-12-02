// 階段四 E2E：備份、依年份備份、還原、無效備份、離線使用
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import { startServer } from './server.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const FIX = path.resolve(import.meta.dirname, '../fixtures');

let browser, srv, base;
before(async () => { srv = await startServer(); base = srv.url; browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.server.close(); });

async function newPage() {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], acceptDownloads: true, locale: 'zh-TW' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/index.html#/`);
  await page.waitForSelector('body[data-ready]');
  return { ctx, page, errors };
}
const waitSaved = (page) => page.waitForFunction(() => document.querySelector('.save-status')?.textContent.startsWith('已儲存'));
async function addEntry(page, date, title, files = []) {
  await page.click('text=寫一篇日記');
  await page.fill('input[type=date]', date); await page.dispatchEvent('input[type=date]', 'change');
  await page.fill('.title-input', title);
  await page.fill('.content-input', `${title}的內容`);
  if (files.length) { await page.setInputFiles('input[type=file]', files.map((f) => path.join(FIX, f))); await page.waitForSelector(`.polaroid:nth-of-type(${files.length})`); }
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
}
const dbState = (page) => page.evaluate(async () => {
  const db = await import('/js/db.js');
  const entries = (await db.getAllEntries()).sort((a, b) => a.diaryDate.localeCompare(b.diaryDate));
  return { entries: entries.map((e) => ({ id: e.id, title: e.title, n: e.imageIds.length, updatedAt: e.updatedAt })), stats: await db.stats() };
});

test('首頁顯示手繪書桌插圖', async () => {
  const { ctx, page } = await newPage();
  await page.waitForFunction(() => { const i = document.querySelector('.hero-art img'); return i && i.complete && i.naturalWidth > 0; });
  await ctx.close();
});

test('備份、依年份備份、還原（衝突保留較新）、無效備份不影響資料', async () => {
  const { ctx, page, errors } = await newPage();
  await addEntry(page, '2025-12-31', '跨年夜', ['portrait.jpg']);
  await addEntry(page, '2026-01-01', '新年第一天', ['landscape.jpg', 'square.jpg']);
  await addEntry(page, '2026-02-14', '情人節', []);

  await page.goto(`${base}/index.html#/settings`);
  await page.waitForSelector('text=備份全部日記');
  assert.match(await page.textContent('.card:nth-of-type(2)'), /尚未備份/);
  assert.ok(await page.isVisible('text=還沒有備份過'));
  // 依年份備份
  await page.selectOption('select[aria-label=備份年份]', '2026');
  assert.match(await page.textContent('.year-row + .hint'), /2 篇/);
  await page.click('text=依年份備份');
  await page.waitForFunction(() => window.__lastBackup);
  assert.deepEqual(await page.evaluate(() => [window.__lastBackup.entryCount, window.__lastBackup.imageCount]), [2, 2]);
  assert.match(await page.evaluate(() => window.__lastBackup.name), /^拾光日記_備份_2026年_\d{8}_\d{4}\.zip$/);
  // 全部備份並下載
  await page.evaluate(() => { window.__lastBackup = null; });
  await page.click('text=備份全部日記');
  await page.waitForSelector('text=下載備份檔');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載備份檔')]);
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'sg-'));
  const zipPath = path.join(tmp, 'backup.zip');
  writeFileSync(zipPath, readFileSync(await dl.path()));
  assert.deepEqual(await page.evaluate(() => [window.__lastBackup.entryCount, window.__lastBackup.imageCount]), [3, 3]);
  assert.doesNotMatch(await page.textContent('.card:nth-of-type(2)'), /尚未備份/);
  assert.ok(!(await page.isVisible('text=還沒有備份過')), '備份後提醒消失');
  const before = await dbState(page);

  // 手機上：刪掉一篇、修改一篇（手機版本較新）
  await page.goto(`${base}/index.html#/`);
  await page.click('.entry-card >> text=跨年夜');
  await page.click('text=刪除這篇日記');
  await page.click('dialog >> button[value=ok]');
  await page.waitForSelector('body[data-ready="#/"]');
  await page.click('.entry-card >> text=情人節');
  await page.fill('.title-input', '情人節（手機上改過）');
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');

  // 無效備份：資料不變
  const bad = path.join(tmp, 'bad.zip');
  writeFileSync(bad, 'not a zip');
  await page.goto(`${base}/index.html#/settings`);
  await page.waitForSelector('text=選擇備份檔還原');
  const mid = await dbState(page);
  await page.setInputFiles('input[aria-label=選擇備份檔]', bad);
  await page.waitForFunction(() => /無法還原/.test(document.querySelector('.restore-result').textContent));
  assert.match(await page.textContent('.restore-result'), /不是有效的 ZIP.*現有的日記沒有任何改變/s);
  assert.deepEqual(await dbState(page), mid);

  // 還原：新增被刪的「跨年夜」，「情人節」保留手機較新的版本
  await page.setInputFiles('input[aria-label=選擇備份檔]', zipPath);
  await page.waitForSelector('dialog[open]');
  const msg = await page.textContent('.dialog-message');
  assert.match(msg, /3 篇日記、3 張照片/);
  assert.match(msg, /新增 1 篇/);
  assert.match(msg, /手機上較新的 1 篇保留不動/);
  assert.match(msg, /相同的 1 篇略過/);
  await page.click('dialog >> button[value=ok]');
  await page.waitForFunction(() => /還原完成/.test(document.querySelector('.restore-result').textContent));
  assert.match(await page.textContent('.restore-result'), /匯入 1 篇日記、1 張照片/);
  const after = await dbState(page);
  assert.deepEqual(after.entries.map((e) => e.title), ['跨年夜', '新年第一天', '情人節（手機上改過）']);
  assert.equal(after.entries[0].n, 1);
  assert.equal(after.stats.imageCount, before.stats.imageCount, '照片數量回到備份時');

  // 同一份備份再還原一次：沒有需要還原的內容
  await page.setInputFiles('input[aria-label=選擇備份檔]', zipPath);
  await page.waitForFunction(() => /沒有需要還原/.test(document.querySelector('.restore-result').textContent));
  // 還原的照片可以正常顯示縮圖
  await page.goto(`${base}/index.html#/`);
  await page.waitForFunction(() => [...document.querySelectorAll('.entry-thumb img')].every((i) => i.src.startsWith('blob:')) && document.querySelectorAll('.entry-thumb img').length === 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('安裝後離線也能開啟、寫日記、匯出 Word', async () => {
  const { ctx, page, errors } = await newPage();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  assert.match(await page.textContent('.app-name'), /拾光日記/);
  await addEntry(page, '2026-12-01', '離線寫的日記', ['landscape.jpg']);
  await page.click('.export-start');
  await page.click('.entry-card >> text=離線寫的日記');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('.a4');
  await page.click('text=確認匯出');
  await page.waitForSelector('.result:not([hidden])');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載到手機')]);
  assert.ok(readFileSync(await dl.path()).length > 20000, '離線也能產生 Word');
  await page.goto(`${base}/index.html#/settings`);
  await page.click('text=備份全部日記');
  await page.waitForSelector('text=下載備份檔');
  assert.deepEqual(errors, []);
  await ctx.close();
});
