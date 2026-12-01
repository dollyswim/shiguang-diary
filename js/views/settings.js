// 設定頁（階段二先放統計與說明；備份還原在階段四加入）
import { h, ICONS } from '../ui.js';
import { stats } from '../db.js';
import { APP_VERSION } from '../version.js';

const fmtMB = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export async function renderSettings(root) {
  const { entryCount, imageCount } = await stats();
  let usage = '無法取得';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage != null) usage = fmtMB(est.usage);
  } catch { /* 部分瀏覽器不支援 */ }
  let persisted = false;
  try { persisted = (await navigator.storage?.persisted?.()) || false; } catch { /* 略過 */ }

  const row = (label, value) => h('div', { class: 'stat-row' }, h('span', {}, label), h('strong', {}, value));
  root.replaceChildren(
    h('div', { class: 'editor-bar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': '返回', html: ICONS.back }),
      h('strong', { style: 'color:var(--title);font-size:18px' }, '設定'),
      h('span', { style: 'width:44px' })),
    h('section', { class: 'card' },
      h('h2', {}, '我的日記'),
      row('日記總篇數', `${entryCount} 篇`),
      row('照片總張數', `${imageCount} 張`),
      row('預估使用容量', usage),
      row('持久化儲存', persisted ? '已啟用' : '尚未啟用')),
    h('section', { class: 'card' },
      h('h2', {}, '資料保存說明'),
      h('p', { style: 'margin:0;font-size:14px;line-height:1.8' },
        '日記只儲存在這台裝置上。清除瀏覽器資料、移除網站資料或更換手機，都可能讓日記遺失。備份功能完成後，請記得定期備份。')),
    h('section', { class: 'card' },
      h('h2', {}, '關於'),
      row('App 版本', APP_VERSION)),
  );
  return null;
}
