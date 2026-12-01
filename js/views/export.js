// 匯出設定與預覽頁：範圍、封面（文字＋0～5 張照片）、A4 預覽、確認匯出、下載／分享
import { h, ICONS, toast } from '../ui.js';
import { getAllEntries, getImage, getSetting, setSetting } from '../db.js';
import { exportRequest } from '../selection.js';
import { compressImage, ImageReadError } from '../image.js';
import { COVER_LIMITS } from '../export/layout.js';
import { coverLayout } from '../export/cover-layout.js';
import { dateRangeText, sortForExport, exportFileName } from '../export/naming.js';
import { previewHtml } from '../export/preview.js';
import { buildDocxFile, downloadBlob, canShareFile, shareFile } from '../export/export-file.js';

const MAX_COVER_PHOTOS = 5;
const PREVIEW_ENTRIES = 3;
const WARN_ENTRIES = 100;
const WARN_BYTES = 50 * 1024 * 1024;
const fmtSize = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export async function renderExport(root) {
  const wanted = new Set(exportRequest.ids);
  const entries = sortForExport((await getAllEntries()).filter((e) => wanted.has(e.id)));
  const backHref = entries.length === 1 ? `#/entry/${entries[0].id}` : '#/';
  const topbar = h('div', { class: 'editor-bar' },
    h('a', { class: 'icon-btn', href: backHref, 'aria-label': '返回', html: ICONS.back }),
    h('strong', { style: 'color:var(--title);font-size:18px' }, '匯出 Word'),
    h('span', { style: 'width:44px' }));
  if (!entries.length) {
    root.replaceChildren(topbar, h('p', { class: 'empty' }, '沒有要匯出的日記。請從首頁選取日記，或在日記頁按「匯出 Word」。'), h('a', { class: 'btn btn-ghost btn-block', href: '#/' }, '回到首頁'));
    return null;
  }

  // ── 資源管理：離開頁面時釋放所有暫存網址與照片 ──
  const urls = new Map(); // key → objectURL
  const urlFor = (key, blob) => { if (!urls.has(key)) urls.set(key, URL.createObjectURL(blob)); return urls.get(key); };
  const imageMeta = new Map(); // imageId → { width, height, size }
  const entryImageIds = entries.flatMap((e) => e.imageIds || []);

  // ── 範圍 ──
  const autoRange = dateRangeText(entries);
  let estBytes = 0;
  const rangeCard = h('section', { class: 'card' },
    h('h2', {}, '匯出範圍'),
    h('div', { class: 'stat-row' }, h('span', {}, '篇數'), h('strong', {}, `${entries.length} 篇`)),
    h('div', { class: 'stat-row' }, h('span', {}, '日期'), h('strong', {}, autoRange)),
    h('div', { class: 'stat-row' }, h('span', {}, '照片'), h('strong', {}, `${entryImageIds.length} 張`)));
  const warnEl = h('div', { class: 'warn', hidden: true });
  rangeCard.append(warnEl);

  // ── 封面設定 ──
  const last = (await getSetting('lastCoverText')) || {};
  const cover = {
    enabled: entries.length > 1,
    title: last.title || '拾光日記',
    subtitle: last.subtitle || '',
    dateRange: autoRange,
    author: last.author || '',
    phrase: last.phrase || '',
    photos: [], // { imageId } 或 { rec, key }
  };

  const field = (key, label, { placeholder = '' } = {}) => {
    const max = COVER_LIMITS[key];
    const counter = h('small');
    const input = h('input', {
      type: 'text', value: cover[key], maxlength: max, placeholder, 'aria-label': label,
      oninput: () => { cover[key] = input.value; counter.textContent = `${input.value.length}/${max}`; schedulePreview(); },
    });
    counter.textContent = `${cover[key].length}/${max}`;
    return { el: h('label', { class: 'field' }, h('span', { class: 'field-label' }, h('span', {}, label), counter), input), input };
  };
  const fTitle = field('title', '主標題');
  const fSubtitle = field('subtitle', '副標題（選填）');
  const fDate = field('dateRange', '日期範圍');
  const fAuthor = field('author', '作者（選填）');
  const fPhrase = field('phrase', '封面短語（選填）', { placeholder: '例如：把平凡的日子，慢慢收藏。' });
  const resetDate = h('button', { type: 'button', class: 'mini-btn', style: 'padding:0 10px', onclick: () => { cover.dateRange = autoRange; fDate.input.value = autoRange; fDate.input.dispatchEvent(new Event('input')); } }, '依日記自動帶入');

  const templateNote = h('div', { class: 'template-note' });
  const coverPhotosEl = h('div', { class: 'cover-photos' });
  const pickerEl = h('div', { class: 'picker', hidden: true });
  const albumInput = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden', 'aria-hidden': 'true', tabindex: '-1' });
  let replaceSlot = -1;

  const coverBody = h('div', {},
    templateNote,
    fTitle.el, fSubtitle.el,
    h('div', {}, fDate.el, resetDate),
    fAuthor.el, fPhrase.el,
    h('h2', { style: 'margin-top:16px' }, '封面照片'),
    h('p', { class: 'hint', style: 'margin:0' }, '0～5 張，版型依張數自動套用。可從這次匯出的日記中挑選，或從相簿新增。'),
    coverPhotosEl,
    h('div', { class: 'row-btns' },
      entryImageIds.length ? h('button', { type: 'button', class: 'btn btn-soft btn-small', onclick: () => { pickerEl.hidden = !pickerEl.hidden; if (!pickerEl.hidden) renderPicker(); } }, '從日記選照片') : null,
      h('button', { type: 'button', class: 'btn btn-soft btn-small', onclick: () => { replaceSlot = -1; albumInput.multiple = true; albumInput.click(); } }, '從相簿選照片')),
    pickerEl,
    albumInput);

  const coverSwitch = h('input', { type: 'checkbox', checked: cover.enabled, onchange: () => { cover.enabled = coverSwitch.checked; coverBody.hidden = !cover.enabled; schedulePreview(); } });
  coverBody.hidden = !cover.enabled;
  const coverCard = h('section', { class: 'card' },
    h('label', { class: 'switch-row' }, h('strong', { style: 'color:var(--title)' }, '加入封面'), coverSwitch),
    coverBody);

  const photoKey = (p) => p.imageId || p.key;
  const photoUrl = async (p) => {
    if (p.rec) return urlFor(p.key, p.rec.blob);
    const rec = await getImage(p.imageId);
    if (!rec) return '';
    imageMeta.set(p.imageId, { width: rec.width, height: rec.height, size: rec.size });
    return urlFor(`full:${p.imageId}`, rec.blob);
  };
  const photoDims = (p) => (p.rec ? p.rec : imageMeta.get(p.imageId));

  async function renderCoverPhotos() {
    const n = cover.photos.length;
    const tpl = coverLayout(n).template;
    templateNote.textContent = `封面版型：${tpl.name}（${n} 張照片）— ${tpl.desc}`;
    const cells = [];
    for (let i = 0; i < n; i++) {
      const p = cover.photos[i];
      const move = (d) => { const j = i + d; [cover.photos[i], cover.photos[j]] = [cover.photos[j], cover.photos[i]]; renderCoverPhotos(); schedulePreview(); };
      cells.push(h('div', { class: 'cover-photo' },
        h('span', { class: 'no' }, String(i + 1)),
        h('img', { src: await photoUrl(p), alt: `封面照片 ${i + 1}` }),
        h('div', { class: 'mini-actions' },
          h('button', { type: 'button', class: 'mini-btn', 'aria-label': '往前', disabled: i === 0, onclick: () => move(-1) }, '←'),
          h('button', { type: 'button', class: 'mini-btn', 'aria-label': '替換', onclick: () => { replaceSlot = i; albumInput.multiple = false; albumInput.click(); } }, '換'),
          h('button', { type: 'button', class: 'mini-btn', 'aria-label': '刪除', onclick: () => { cover.photos.splice(i, 1); renderCoverPhotos(); if (!pickerEl.hidden) renderPicker(); schedulePreview(); } }, '✕'),
          h('button', { type: 'button', class: 'mini-btn', 'aria-label': '往後', disabled: i === n - 1, onclick: () => move(1) }, '→'))));
    }
    coverPhotosEl.replaceChildren(...cells);
  }

  // 從日記挑照片：縮圖延遲載入
  const pickObserver = new IntersectionObserver(async (items) => {
    for (const it of items) {
      if (!it.isIntersecting) continue;
      pickObserver.unobserve(it.target);
      const rec = await getImage(it.target.dataset.id);
      if (rec) it.target.src = urlFor(`thumb:${it.target.dataset.id}`, rec.thumbnail || rec.blob);
    }
  }, { rootMargin: '200px' });
  function renderPicker() {
    const used = new Set(cover.photos.map((p) => p.imageId).filter(Boolean));
    pickerEl.replaceChildren(...entryImageIds.map((id) => {
      const img = h('img', { alt: '', 'data-id': id });
      pickObserver.observe(img);
      return h('button', {
        type: 'button', class: used.has(id) ? 'used' : '', 'aria-pressed': String(used.has(id)), 'aria-label': '日記照片',
        onclick: () => {
          const idx = cover.photos.findIndex((p) => p.imageId === id);
          if (idx >= 0) cover.photos.splice(idx, 1);
          else if (cover.photos.length >= MAX_COVER_PHOTOS) { toast(`封面最多 ${MAX_COVER_PHOTOS} 張照片`); return; }
          else cover.photos.push({ imageId: id });
          renderCoverPhotos(); renderPicker(); schedulePreview();
        },
      }, img);
    }));
  }

  albumInput.addEventListener('change', async () => {
    const files = [...albumInput.files];
    albumInput.value = '';
    const slot = replaceSlot;
    replaceSlot = -1;
    const room = slot >= 0 ? 1 : MAX_COVER_PHOTOS - cover.photos.length;
    if (slot < 0 && files.length > room) toast(`封面最多 ${MAX_COVER_PHOTOS} 張照片，只加入前 ${room} 張。`);
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        const rec = await compressImage(file);
        const p = { rec, key: `album:${crypto.randomUUID()}` };
        if (slot >= 0) cover.photos[slot] = p; else cover.photos.push(p);
      } catch (e) {
        toast(e instanceof ImageReadError ? e.message : '照片處理失敗，請換一張試試。', 5000);
      }
    }
    renderCoverPhotos();
    if (!pickerEl.hidden) renderPicker();
    schedulePreview();
  });

  // ── 預覽 ──
  const pagesEl = h('div', { class: 'preview-pages' });
  const previewWrap = h('div', { class: 'preview-wrap' },
    h('p', { class: 'preview-note' }, entries.length > PREVIEW_ENTRIES
      ? `示意預覽（封面＋前 ${PREVIEW_ENTRIES} 篇），實際以 Word 為準`
      : '示意預覽，實際以 Word 為準'),
    pagesEl);
  const previewCard = h('section', { class: 'card' }, h('h2', {}, 'A4 排版預覽'), previewWrap);

  // 依可用寬度設定 1mm、1pt 對應的像素（預覽 HTML 用 var(--mm)、var(--pt) 排版）
  const fitZoom = () => {
    const avail = previewWrap.clientWidth - 24;
    if (avail <= 0) return;
    const mmPx = Math.min(96 / 25.4, avail / 210);
    pagesEl.style.setProperty('--mm', `${mmPx}px`);
    pagesEl.style.setProperty('--pt', `${(mmPx * 25.4) / 72}px`);
  };
  let previewTimer;
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, 250); }
  async function renderPreview() {
    const images = new Map();
    for (const e of entries.slice(0, PREVIEW_ENTRIES)) {
      for (const id of e.imageIds || []) {
        const rec = await getImage(id);
        if (rec) images.set(id, { url: urlFor(`full:${id}`, rec.blob), width: rec.width, height: rec.height });
      }
    }
    let previewCover = null;
    if (cover.enabled) {
      const photos = [];
      for (const p of cover.photos) {
        const url = await photoUrl(p);
        const d = photoDims(p);
        if (url && d) photos.push({ url, width: d.width, height: d.height });
      }
      previewCover = { ...cover, photos };
    }
    fitZoom();
    pagesEl.innerHTML = previewHtml({ entries, images, cover: previewCover, maxEntries: PREVIEW_ENTRIES });
  }
  window.addEventListener('resize', fitZoom);

  // ── 確認匯出 ──
  const progressEl = h('p', { class: 'progress', role: 'status', hidden: true });
  const resultEl = h('section', { class: 'card result', hidden: true });
  const exportBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: doExport }, '確認匯出');
  let lastFile = null;

  async function doExport() {
    exportBtn.disabled = true;
    resultEl.hidden = true;
    progressEl.hidden = false;
    progressEl.textContent = '準備中…';
    try {
      if (cover.enabled) {
        await setSetting('lastCoverText', { title: cover.title, subtitle: cover.subtitle, author: cover.author, phrase: cover.phrase });
      }
      const coverArg = cover.enabled
        ? { title: cover.title, subtitle: cover.subtitle, dateRange: cover.dateRange, author: cover.author, phrase: cover.phrase, photos: cover.photos.map((p) => (p.rec ? { rec: p.rec } : { imageId: p.imageId })) }
        : null;
      lastFile = await buildDocxFile(entries, coverArg, (done, total, label) => {
        progressEl.textContent = total && label === '準備照片' ? `${label} ${done}/${total}…` : `${label}…`;
      });
      progressEl.hidden = true;
      showResult();
    } catch (e) {
      console.error(e);
      progressEl.textContent = '匯出失敗，日記內容沒有受到影響。請再試一次；若篇數很多，可以分批匯出。';
    } finally {
      exportBtn.disabled = false;
    }
  }

  function showResult() {
    const { blob, name } = lastFile;
    const share = canShareFile(blob, name);
    resultEl.replaceChildren(
      h('h2', {}, '✓ Word 檔已產生'),
      h('p', { class: 'file-name' }, name),
      h('p', { class: 'hint', style: 'margin-top:0' }, `大小 ${fmtSize(blob.size)}`),
      h('div', { class: 'editor-actions', style: 'margin-top:8px' },
        h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: () => { downloadBlob(blob, name); toast(`已下載：${name}`); } }, '下載到手機'),
        share ? h('button', {
          type: 'button', class: 'btn btn-soft btn-block',
          onclick: async () => { try { await shareFile(blob, name); } catch { toast('無法分享，請改用下載。'); } },
        }, '分享（傳到 Word、雲端硬碟、LINE…）') : null,
        h('a', { class: 'btn btn-ghost btn-block', href: '#/' }, '回到首頁')));
    resultEl.hidden = false;
    resultEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.__lastExport = { name, size: blob.size }; // 給自動化測試使用
  }

  // ── 篇數與容量提醒 ──
  for (const id of entryImageIds) {
    const rec = await getImage(id);
    if (rec) { estBytes += rec.size || rec.blob.size; imageMeta.set(id, { width: rec.width, height: rec.height, size: rec.size }); }
  }
  const warns = [];
  if (entries.length > WARN_ENTRIES) warns.push(`這次有 ${entries.length} 篇，產生時間會比較久。`);
  if (estBytes > WARN_BYTES) warns.push(`照片約 ${fmtSize(estBytes)}，Word 檔會很大。`);
  if (warns.length) { warnEl.textContent = `${warns.join('')}建議分批匯出（例如每 50～100 篇一份）。`; warnEl.hidden = false; }

  root.replaceChildren(
    topbar,
    rangeCard,
    coverCard,
    previewCard,
    exportBtn,
    progressEl,
    resultEl,
    h('p', { class: 'hint' }, `檔名：${exportFileName(entries, { coverTitle: '' })}（加入封面時改用封面主標題）`),
  );
  await renderCoverPhotos();
  await renderPreview();

  return () => {
    clearTimeout(previewTimer);
    pickObserver.disconnect();
    window.removeEventListener('resize', fitZoom);
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
    cover.photos = [];
    lastFile = null;
  };
}
