// 拾光日記：入口與路由
// #/            首頁／日記列表
// #/new         新增日記
// #/entry/:id   查看／編輯日記
// #/export      匯出設定與預覽
// #/settings    設定
import { renderHome } from './views/home.js';
import { renderEditor } from './views/editor.js';
import { renderSettings } from './views/settings.js';
import { renderExport } from './views/export.js';
import { cleanupOrphanImages, openDB, getSetting } from './db.js';
import { showLockScreen } from './lock-ui.js';
import { RELOCK_AFTER_MS } from './lock-core.js';
import { h } from './ui.js';

const root = document.getElementById('app');
let cleanup = null;
let routing = Promise.resolve();

let locked = false;

async function route() {
  if (locked) return; // 上鎖時不顯示任何內容，解鎖後再顯示
  if (cleanup) {
    const c = cleanup;
    cleanup = null;
    try { await c(); } catch (e) { console.error(e); }
  }
  const hash = location.hash || '#/';
  window.scrollTo(0, 0);
  try {
    if (hash === '#/new') cleanup = await renderEditor(root, {});
    else if (hash.startsWith('#/entry/')) cleanup = await renderEditor(root, { id: decodeURIComponent(hash.slice(8)) });
    else if (hash === '#/settings') cleanup = await renderSettings(root);
    else if (hash === '#/export') cleanup = await renderExport(root);
    else cleanup = await renderHome(root);
  } catch (e) {
    console.error(e);
    root.replaceChildren(h('p', { class: 'empty' }, '讀取資料時發生問題，請重新開啟 App。'));
  }
  document.body.dataset.ready = hash; // 給測試判斷畫面已載入
}

window.addEventListener('hashchange', () => { routing = routing.then(route); });

(async () => {
  try {
    await openDB();
  } catch (e) {
    root.replaceChildren(h('p', { class: 'empty' }, '這個瀏覽器無法使用本機資料庫（可能是無痕模式）。請改用一般模式開啟。'));
    return;
  }
  const lock = await getSetting('lock');
  if (lock?.enabled) await lockNow(lock);
  routing = routing.then(route);
  watchVisibility();
  registerServiceWorker();
  // 背景清除意外中斷留下、沒有日記使用的照片
  setTimeout(() => cleanupOrphanImages().catch(() => {}), 3000);
})();

// ── 密碼鎖 ──
// 上鎖：先把正在編輯的內容存好，清空畫面，再顯示鎖定畫面；解鎖後回到原本的頁面。
async function lockNow(lock) {
  locked = true;
  if (cleanup) { const c = cleanup; cleanup = null; try { await c(); } catch (e) { console.error(e); } }
  root.replaceChildren();
  delete document.body.dataset.ready;
  await showLockScreen(lock);
  locked = false;
}

// 切到別的 App 時先隱藏畫面（避免出現在最近使用的 App 預覽裡）；超過 1 分鐘才回來就重新上鎖
function watchVisibility() {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    const lock = await getSetting('lock');
    if (!lock?.enabled) { document.body.classList.remove('privacy'); return; }
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      document.body.classList.add('privacy');
      return;
    }
    const grace = window.__SG_RELOCK_MS ?? RELOCK_AFTER_MS; // 測試可縮短
    if (!locked && hiddenAt && Date.now() - hiddenAt >= grace) {
      await lockNow(lock);
      routing = routing.then(route);
    }
    document.body.classList.remove('privacy');
  });
}

// ── 離線與更新 ──
// 有新版本時顯示提示，由使用者決定何時更新；更新前先把正在編輯的內容存好。
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const bar = document.getElementById('update-bar');
  let waiting = null;
  const show = (w) => { waiting = w; bar.hidden = false; };
  bar.querySelector('button').addEventListener('click', async () => {
    bar.hidden = true;
    if (cleanup) { const c = cleanup; cleanup = null; try { await c(); } catch (e) { console.error(e); } }
    waiting?.postMessage({ type: 'SKIP_WAITING' });
  });
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !waiting) return; // 第一次安裝不重新整理
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) show(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) show(w);
      });
    });
    // App 開著時，每小時檢查一次新版本
    setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
  }).catch((e) => console.warn('離線功能啟用失敗', e));
}
