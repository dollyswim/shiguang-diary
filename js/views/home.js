// 首頁／日記列表：搜尋、分批顯示、縮圖延遲載入
import { h, ICONS } from '../ui.js';
import { getAllEntries, getImage } from '../db.js';
import { sortForList, searchEntries, summary } from '../diary.js';
import { formatDiaryDate } from '../export/naming.js';
import { moodLabel, moodEmoji } from '../mood.js';
import { selection, requestExport } from '../selection.js';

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

  // ── 多篇選取 ──
  const countEl = h('strong');
  // 首頁「匯出 Word」：按下後進入勾選模式，勾好按「下一步」進入匯出設定
  const exportStart = h('button', {
    type: 'button', class: 'btn btn-ghost btn-block export-start', disabled: !all.length,
    onclick: () => {
      if (selection.active) { setMode(false); return; }
      setMode(true);
      selectHint.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  });
  const nextBtn = h('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => requestExport(sortedSelected()) }, '下一步 ›');
  const selectHint = h('div', { class: 'select-hint' }, '請勾選要匯出成 Word 的日記，可以用搜尋找日記，或按「全選」。');
  const selectBar = h('div', { class: 'select-bar', role: 'toolbar', 'aria-label': '勾選要匯出的日記' },
    h('div', { class: 'select-count' }, '已選 ', countEl, ' 篇'),
    h('div', { class: 'select-actions' },
      h('button', { type: 'button', class: 'btn btn-soft btn-small', onclick: () => { filtered.forEach((e) => selection.ids.add(e.id)); syncCards(); } }, '全選'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => { selection.ids.clear(); syncCards(); } }, '清除'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => setMode(false) }, '取消'),
      nextBtn));
  const sortedSelected = () => all.filter((e) => selection.ids.has(e.id)).map((e) => e.id);
  const syncCards = () => {
    // 已刪除的日記不留在選取清單
    const existing = new Set(all.map((e) => e.id));
    for (const id of selection.ids) if (!existing.has(id)) selection.ids.delete(id);
    listEl.querySelectorAll('.entry-card').forEach((a) => {
      const on = selection.ids.has(a.dataset.id);
      a.classList.toggle('selected', on);
      a.setAttribute('aria-checked', selection.active ? String(on) : null);
      if (!selection.active) a.removeAttribute('aria-checked');
    });
    countEl.textContent = String(selection.ids.size);
    nextBtn.disabled = selection.ids.size === 0;
  };
  const setMode = (on) => {
    selection.active = on;
    if (!on) selection.ids.clear();
    document.body.classList.toggle('selecting', on);
    exportStart.textContent = on ? '✕ 取消匯出' : '📄 匯出 Word';
    selectHint.hidden = !on;
    listEl.querySelectorAll('.entry-card').forEach((a) => a.setAttribute('role', on ? 'checkbox' : 'link'));
    syncCards();
  };

  root.replaceChildren(
    h('header', { class: 'topbar' },
      h('h1', { class: 'app-name' }, h('img', { class: 'app-mark', src: 'icons/mark.svg', width: 32, height: 32, alt: '' }), '拾光日記'),
      h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': '設定', html: ICONS.gear })),
    h('section', { class: 'hero' },
      h('div', { class: 'hero-art' }, h('img', { src: 'images/desk.svg', width: 690, height: 335, alt: '窗邊陽光下的書桌，上面有攤開的筆記本、一杯茶、小盆栽和幾本書', decoding: 'async' })),
      h('p', { class: 'tagline' }, '把平凡的日子，慢慢收藏。'),
      h('p', { class: 'subline' }, '每一天，都有值得留下的片刻。'),
      h('div', { class: 'hero-actions' },
        h('a', { class: 'btn btn-primary btn-block', href: '#/new' }, '✎ 寫一篇日記'),
        exportStart)),
    h('div', { class: 'search-row' },
      h('label', { class: 'search' }, h('span', { html: ICONS.search }), searchInput)),
    selectHint,
    metaEl,
    listEl,
    sentinel,
    selectBar,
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
      h('a', {
        class: `entry-card${selection.ids.has(e.id) ? ' selected' : ''}`, href: `#/entry/${e.id}`, 'data-id': e.id,
        role: selection.active ? 'checkbox' : 'link',
        onclick: (ev) => {
          if (!selection.active) return;
          ev.preventDefault();
          if (selection.ids.has(e.id)) selection.ids.delete(e.id); else selection.ids.add(e.id);
          syncCards();
        },
      },
        h('span', { class: 'check', 'aria-hidden': 'true' }),
        h('div', { class: 'entry-text' },
          h('div', { class: 'entry-date' }, formatDiaryDate(e.diaryDate), moodLabel(e) ? h('span', { class: 'entry-mood' }, `${moodEmoji(e)} ${moodLabel(e)}`) : null),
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
    if (selection.active) syncCards();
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
  setMode(selection.active);

  return () => { thumbObserver.disconnect(); pageObserver.disconnect(); document.body.classList.remove('selecting'); };
}
