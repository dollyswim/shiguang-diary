// 密碼鎖與心情 E2E（模擬 Pixel 7）
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { startServer } from './server.mjs';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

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
// 用畫面上的數字鍵輸入密碼
async function tapPin(page, scope, pin) {
  for (const d of pin) await page.locator(`${scope} .pin-key`).filter({ hasText: new RegExp(`^${d}$`) }).click();
}
async function setVisibility(page, state) {
  await page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}

test('心情：選擇、取消、自訂，顯示在卡片並匯出到 Word', async () => {
  const { ctx, page, errors } = await newPage();
  await page.click('text=寫一篇日記');
  await page.fill('.title-input', '有心情的一天');
  assert.equal(await page.locator('.mood-chip').count(), 6);
  assert.ok(!(await page.isVisible('.mood-text')), '沒選自訂時不顯示輸入框');
  await page.click('.mood-chip[data-mood=sad]');
  assert.equal(await page.getAttribute('.mood-chip[data-mood=sad]', 'aria-pressed'), 'true');
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.match(await page.textContent('.entry-mood'), /😢 難過/);

  // 改成自訂
  await page.click('.entry-card');
  await page.waitForSelector('.mood-chip');
  assert.equal(await page.getAttribute('.mood-chip[data-mood=sad]', 'aria-pressed'), 'true', '重新打開仍是難過');
  await page.click('.mood-chip[data-mood=custom]');
  assert.ok(await page.isVisible('.mood-text'));
  await page.fill('.mood-text', '期待又怕受傷害超過十個字');
  assert.equal((await page.inputValue('.mood-text')).length, 10, '自訂心情最多 10 字');
  await page.fill('.mood-text', '期待');
  await page.waitForTimeout(1000);
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.match(await page.textContent('.entry-mood'), /💭 期待/);

  // 匯出 Word 含心情
  await page.click('.export-start');
  await page.click('.entry-card');
  await page.click('.select-bar >> text=下一步');
  await page.waitForSelector('.a4');
  assert.match(await page.textContent('.a4'), /心情：期待/, '預覽也顯示心情');
  await page.click('text=確認匯出');
  await page.waitForSelector('.result:not([hidden])');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('text=下載到手機')]);
  const xml = strFromU8(unzipSync(new Uint8Array(readFileSync(await dl.path())))['word/document.xml']);
  assert.ok(xml.includes('心情：期待'));

  // 再點一次取消心情
  await page.goto(`${base}/index.html#/`);
  await page.click('text=取消');
  await page.click('.entry-card');
  await page.click('.mood-chip[data-mood=custom]');
  assert.equal(await page.locator('.mood-chip[aria-pressed=true]').count(), 0);
  await page.waitForTimeout(1000);
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');
  assert.equal(await page.locator('.entry-mood').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('密碼鎖：開啟、重開只見鎖定畫面、輸錯與解鎖、離開後重新上鎖、忘記密碼、關閉', async () => {
  const { ctx, page, errors } = await newPage();
  // 先寫一篇日記
  await page.click('text=寫一篇日記');
  await page.fill('.title-input', '秘密日記');
  await page.fill('.content-input', '不能給別人看的內容');
  await waitSaved(page);
  await page.click('[aria-label=返回]');
  await page.waitForSelector('.entry-card');

  // 開啟密碼鎖
  await page.goto(`${base}/index.html#/settings`);
  await page.waitForSelector('text=開啟密碼鎖');
  assert.match(await page.textContent('.lock-status'), /未開啟/);
  await page.click('text=開啟密碼鎖');
  await tapPin(page, '.sheet', '135790');
  await page.waitForFunction(() => /再輸入一次/.test(document.querySelector('.sheet .pin-title')?.textContent));
  await tapPin(page, '.sheet', '135799');
  await page.waitForFunction(() => /兩次輸入不一樣/.test(document.querySelector('.sheet .pin-msg')?.textContent));
  await tapPin(page, '.sheet', '135790');
  await tapPin(page, '.sheet', '135790');
  await page.waitForSelector('.sheet select[aria-label=提示問題]');
  await page.selectOption('.sheet select', '__custom');
  await page.fill('.sheet input[aria-label=自訂提示問題]', '最喜歡的水果？');
  await page.fill('.sheet input[aria-label=提示答案]', 'Mango 芒果');
  await page.click('.sheet >> text=儲存');
  await page.waitForFunction(() => /已開啟/.test(document.querySelector('.lock-status')?.textContent));
  const stored = await page.evaluate(async () => JSON.stringify(await (await import('/js/db.js')).getSetting('lock')));
  assert.ok(!stored.includes('135790') && !stored.includes('Mango'), '資料庫裡沒有密碼與答案原文');

  // 重新開啟：只看到鎖定畫面，日記內容不在畫面上
  await page.goto(`${base}/index.html#/`);
  await page.waitForSelector('.entry-card');
  await page.reload();
  await page.waitForSelector('#lock-screen');
  assert.equal(await page.locator('#app *').count(), 0, '鎖定時 App 內容是空白');
  assert.ok(!(await page.content()).includes('不能給別人看的內容'));
  await tapPin(page, '#lock-screen', '000000');
  await page.waitForFunction(() => /密碼錯誤/.test(document.querySelector('#lock-screen .pin-msg')?.textContent));
  assert.equal(await page.locator('#app .entry-card').count(), 0);
  await tapPin(page, '#lock-screen', '135790');
  await page.waitForSelector('.entry-card');
  assert.equal(await page.locator('#lock-screen').count(), 0);

  // 離開不到時限：不上鎖；超過時限：上鎖並清空畫面
  await setVisibility(page, 'hidden');
  assert.ok(await page.evaluate(() => document.body.classList.contains('privacy')), '離開時先隱藏畫面');
  await setVisibility(page, 'visible');
  await page.waitForFunction(() => !document.body.classList.contains('privacy'));
  assert.equal(await page.locator('#lock-screen').count(), 0, '短暫離開不需重新輸入');
  await page.evaluate(() => { window.__SG_RELOCK_MS = 0; });
  await setVisibility(page, 'hidden');
  await setVisibility(page, 'visible');
  await page.waitForSelector('#lock-screen');
  assert.equal(await page.locator('#app *').count(), 0);

  // 忘記密碼：答錯 → 答對 → 設新密碼
  await page.click('#lock-screen >> text=忘記密碼？');
  assert.match(await page.textContent('.lock-question'), /最喜歡的水果？/);
  await page.fill('.lock-answer', '香蕉');
  await page.click('#lock-screen >> text=確認');
  await page.waitForFunction(() => /答案不正確/.test(document.querySelector('#lock-screen .pin-msg')?.textContent));
  await page.fill('.lock-answer', ' mango芒果 ');
  await page.click('#lock-screen >> text=確認');
  await page.waitForSelector('#lock-screen >> text=設定新密碼');
  await tapPin(page, '#lock-screen', '246802');
  await tapPin(page, '#lock-screen', '246802');
  await page.waitForSelector('.entry-card');
  await page.reload();
  await page.waitForSelector('#lock-screen');
  await tapPin(page, '#lock-screen', '135790');
  await page.waitForFunction(() => /密碼錯誤/.test(document.querySelector('#lock-screen .pin-msg')?.textContent), null, { timeout: 5000 });
  await tapPin(page, '#lock-screen', '246802');
  await page.waitForSelector('.entry-card');

  // 關閉密碼鎖：要先輸入目前密碼
  await page.goto(`${base}/index.html#/settings`);
  await page.waitForSelector('text=關閉密碼鎖');
  await page.click('text=關閉密碼鎖');
  await tapPin(page, '.sheet', '246802');
  await page.waitForSelector('dialog[open]');
  await page.click('dialog >> button[value=ok]');
  await page.waitForFunction(() => /未開啟/.test(document.querySelector('.lock-status')?.textContent));
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  assert.equal(await page.locator('#lock-screen').count(), 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('密碼連續輸錯 5 次後要等待', async () => {
  const { ctx, page } = await newPage();
  await page.evaluate(async () => {
    const { createLock } = await import('/js/lock-core.js');
    const { setSetting } = await import('/js/db.js');
    await setSetting('lock', await createLock('111111', '問題', '答案'));
  });
  await page.reload();
  await page.waitForSelector('#lock-screen');
  for (let i = 0; i < 5; i++) {
    await tapPin(page, '#lock-screen', '999999');
    await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => /秒後再試/.test(document.querySelector('#lock-screen .pin-msg')?.textContent));
  await tapPin(page, '#lock-screen', '111111');
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#lock-screen').count(), 1, '等待期間輸入正確密碼也不會解鎖');
  assert.match(await page.textContent('#lock-screen .pin-msg'), /秒後再試/);
  await ctx.close();
});
