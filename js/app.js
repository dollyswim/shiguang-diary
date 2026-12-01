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
import { cleanupOrphanImages, openDB } from './db.js';
import { h } from './ui.js';

const root = document.getElementById('app');
let cleanup = null;
let routing = Promise.resolve();

async function route() {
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
  routing = routing.then(route);
  // 背景清除意外中斷留下、沒有日記使用的照片
  setTimeout(() => cleanupOrphanImages().catch(() => {}), 3000);
})();
