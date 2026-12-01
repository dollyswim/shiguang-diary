// 首頁／日記列表：搜尋、分批顯示、縮圖延遲載入
import { h, ICONS } from '../ui.js';
import { getAllEntries, getImage } from '../db.js';
import { sortForList, searchEntries, summary } from '../diary.js';
import { formatDiaryDate } from '../export/naming.js';

const PAGE_SIZE = 40;
const thumbUrls = new Map(); // imageId → objectURL（整個 App 共用，刪除照片時釋放）

export function releaseThumb(imageId) {
  const url = thumbUrls.get(imageId);
  if (url) { URL.revokeObjectURL(url); thumbUrls.delete(imageId); }
}

let lastQuery = '';

export async function renderHome(root) {
  const all = sortForList(await getAllEntries());

  const listEl = h('ul', { class: 'entry-list' });
  const metaEl = h('p', { class: 'list-meta' });
  const sentinel = h('div', { class: 'sentinel' });
  const searchInput = h('input', {
    type: 'search', placeholder: '搜尋標題或內文', 'aria-label': '搜尋日記', value: lastQuery,
    oninput: () => { lastQuery = searchInput.value; apply(); },
  });

  root.replaceChildren(
    h('header', { class: 'topbar' },
      h('h1', { class: 'app-name' }, '拾光日記'),
      h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': '設定', html: ICONS.gear })),
    h('section', { class: 'hero' },
      h('div', { html: ICONS.leaves }),
      h('p', { class: 'tagline' }, '把平凡的日子，慢慢收藏。'),
      h('p', { class: 'subline' }, '每一天，都有值得留下的片刻。'),
      h('a', { class: 'btn btn-primary btn-block', href: '#/new' }, '✎ 寫一篇日記')),
    h('label', { class: 'search' }, h('span', { html: ICONS.search }), searchInput),
    metaEl,
    listEl,
    sentinel,
  );

  // 縮圖延遲載入：卡片捲進畫面附近才從資料庫讀縮圖
  const thumbObserver = new IntersectionObserver(async (items) => {
    for (const it of items) {
      if (!it.isIntersecting) continue;
      thumbObserver.unobserve(it.target);
      const id = it.target.dataset.imageId;
      let url = thumbUrls.get(id);
      if (!url) {
        const rec = await getImage(id);
        if (!rec) continue;
        url = URL.createObjectURL(rec.thumbnail || rec.blob);
        thumbUrls.set(id, url);
      }
      it.target.src = url;
    }
  }, { rootMargin: '300px 0px' });

  let filtered = all;
  let shown = 0;

  const card = (e) => {
    const firstImg = (e.imageIds || [])[0];
    return h('li', {},
      h('a', { class: 'entry-card', href: `#/entry/${e.id}` },
        h('div', { class: 'entry-text' },
          h('div', { class: 'entry-date' }, formatDiaryDate(e.diaryDate)),
          h('div', { class: 'entry-title' }, e.title?.trim() || '（無標題）'),
          h('p', { class: 'entry-summary' }, summary(e.content) || '　')),
        firstImg && h('div', { class: 'entry-thumb' }, (() => {
          const img = h('img', { alt: '', 'data-image-id': firstImg, decoding: 'async' });
          thumbObserver.observe(img);
          return img;
        })())));
  };

  const more = () => {
    const next = filtered.slice(shown, shown + PAGE_SIZE);
    listEl.append(...next.map(card));
    shown += next.length;
  };

  const apply = () => {
    filtered = searchEntries(all, lastQuery);
    shown = 0;
    listEl.replaceChildren();
    if (!all.length) {
      metaEl.textContent = '';
      listEl.append(h('li', { class: 'empty' }, '還沒有日記。點上方「寫一篇日記」，留下今天的片刻吧。'));
      return;
    }
    metaEl.textContent = lastQuery.trim() ? `找到 ${filtered.length} 篇` : `共 ${all.length} 篇`;
    if (!filtered.length) listEl.append(h('li', { class: 'empty' }, '找不到符合的日記。'));
    more();
  };

  // 捲到底部附近時再顯示下一批
  const pageObserver = new IntersectionObserver((items) => {
    if (items.some((i) => i.isIntersecting) && shown < filtered.length) more();
  }, { rootMargin: '600px 0px' });
  pageObserver.observe(sentinel);

  apply();

  return () => { thumbObserver.disconnect(); pageObserver.disconnect(); };
}
