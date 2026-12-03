// A4 排版預覽（HTML）：和 Word 產生器共用 layout.js／cover-layout.js／photo-fit.js 的參數。
// 瀏覽器與 Word 的斷行、分頁仍會有差異，畫面上標示「示意預覽」。
import { PAGE, CONTENT, SIZE_PT, COLOR, LINE_SPACING, PHOTO, COVER_LIMITS } from './layout.js';
import { coverLayout, COVER_BUDGET } from './cover-layout.js';
import { fitSingle, fitPair } from './photo-fit.js';
import { sortForExport } from './naming.js';
import { dateLine } from './docx-builder.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (s, n) => (s ? String(s).trim().slice(0, n) : '');
const c = (hex) => `#${hex}`;

function pageHtml(inner, { cover = false } = {}) {
  return `<section class="a4${cover ? ' a4-cover' : ''}" style="width:${PAGE.widthMm}mm;${cover ? 'height' : 'min-height'}:${PAGE.heightMm}mm;padding:${PAGE.marginMm}mm">${inner}</section>`;
}

/**
 * 把 style 屬性裡的 mm／pt 換成 CSS 變數（--mm、--pt），由頁面依螢幕寬度設定比例。
 * 這樣預覽直接以縮小後的尺寸排版，不需要 transform／zoom（那兩種做法在手機上會讓點擊範圍超出畫面上的大小）。
 */
export function scalable(html) {
  return html.replace(/style="([^"]*)"/g, (_, css) =>
    `style="${css.replace(/(\d*\.?\d+)(mm|pt)\b/g, (m, n, u) => `calc(${n} * var(--${u}))`)}"`);
}

/** 封面：版面結構與 docx-builder 的 coverBlocks 一致 */
export function coverHtml(cover) {
  const title = clamp(cover.title, COVER_LIMITS.title) || '拾光日記';
  const subtitle = clamp(cover.subtitle, COVER_LIMITS.subtitle);
  const dateRange = clamp(cover.dateRange, COVER_LIMITS.dateRange);
  const author = clamp(cover.author, COVER_LIMITS.author);
  const phrase = clamp(cover.phrase, COVER_LIMITS.phrase);
  const photos = (cover.photos || []).filter(Boolean).slice(0, 5);
  const layout = coverLayout(photos.length);
  const id = layout.template.id;
  const align = id === 'shiguang' ? 'left' : 'center';
  const metaAlign = id === 'shiguang' ? 'right' : 'center';

  let html = '';
  html += `<div style="height:${id === 'plain' ? 62 : 2}mm"></div>`;
  html += `<div style="text-align:${align};font-size:10pt;color:${c(COLOR.green)};letter-spacing:3pt;margin-bottom:6pt">${id === 'shiguang' ? 'DIARY' : '· 拾 光 ·'}</div>`;
  html += `<div style="text-align:${align};font-size:${SIZE_PT.coverTitle}pt;font-weight:700;color:${c(COLOR.title)};letter-spacing:2pt;line-height:1.3;margin-bottom:${subtitle ? 4 : 8}pt">${esc(title)}</div>`;
  if (subtitle) html += `<div style="text-align:${align};font-size:${SIZE_PT.coverSubtitle}pt;color:${c(COLOR.green)};margin-bottom:8pt">${esc(subtitle)}</div>`;
  html += id === 'shiguang'
    ? `<div style="border-bottom:1.5pt solid ${c(COLOR.green)};margin-bottom:14pt"></div>`
    : `<div style="border-bottom:0.75pt solid ${c(COLOR.tea)};margin:0 55mm 14pt"></div>`;

  let k = 0;
  layout.rows.forEach((row, ri) => {
    html += `<div style="display:flex;justify-content:center;gap:${layout.gapMm}mm;margin-top:${ri ? layout.gapMm : 0}mm">`;
    for (const cellW of row.cells) {
      const p = photos[k++];
      const img = `<img src="${p.url}" alt="" style="width:100%;height:100%;object-fit:cover;object-position:50% 40%;display:block">`;
      html += layout.polaroid
        ? `<div style="width:${cellW}mm;height:${row.heightMm}mm;border:0.75pt solid ${c(COLOR.tea)};padding:3mm 3mm 11mm;box-sizing:border-box;background:#fff">${img}</div>`
        : `<div style="width:${cellW}mm;height:${row.heightMm}mm;outline:0.75pt solid ${c(COLOR.tea)}">${img}</div>`;
    }
    html += '</div>';
  });

  if (dateRange || author || phrase) {
    html += `<div style="position:absolute;left:${PAGE.marginMm}mm;right:${PAGE.marginMm}mm;top:${PAGE.marginMm + COVER_BUDGET.metaTopMm}mm;text-align:${metaAlign}">`;
    if (id !== 'shiguang') html += `<div style="border-bottom:0.75pt solid ${c(COLOR.tea)};margin:0 70mm 8pt"></div>`;
    if (dateRange) html += `<div style="font-size:${SIZE_PT.coverMeta}pt;color:${c(COLOR.body)};letter-spacing:1pt;margin-bottom:2pt">${esc(dateRange)}</div>`;
    if (author) html += `<div style="font-size:${SIZE_PT.coverMeta}pt;color:${c(COLOR.body)};margin-bottom:2pt">${esc(author)}</div>`;
    if (phrase) html += `<div style="font-size:${SIZE_PT.coverPhrase}pt;color:${c(COLOR.green)};margin-top:4pt">${esc(phrase)}</div>`;
    html += '</div>';
  }
  return pageHtml(html, { cover: true });
}

/** 內頁：A 純文字、B 單張、C 雙張 */
export function entryHtml(entry, images, pageNo) {
  let html = `<div style="font-size:${SIZE_PT.diaryDate}pt;color:${c(COLOR.green)};margin-bottom:4pt">${esc(dateLine(entry))}</div>`;
  if (entry.title?.trim()) html += `<div style="font-size:${SIZE_PT.diaryTitle}pt;font-weight:700;color:${c(COLOR.title)};line-height:1.25;margin-bottom:6pt">${esc(entry.title.trim())}</div>`;
  html += `<div style="border-bottom:0.75pt solid ${c(COLOR.tea)};margin-bottom:14pt"></div>`;
  for (const line of String(entry.content || '').split('\n')) {
    html += `<p style="margin:0 0 6pt;font-size:${SIZE_PT.diaryBody}pt;line-height:${LINE_SPACING * 1.2};color:${c(COLOR.body)};min-height:1em;white-space:pre-wrap">${esc(line)}</p>`;
  }
  const imgs = (entry.imageIds || []).map((id) => images.get(id)).filter(Boolean).slice(0, 2);
  const frame = (img, w, h) => `<img src="${img.url}" alt="" style="width:${w}mm;height:${h}mm;outline:0.75pt solid ${c(COLOR.tea)};display:block">`;
  if (imgs.length === 1) {
    const s = fitSingle(imgs[0]);
    html += `<div style="display:flex;justify-content:center;margin-top:18pt">${frame(imgs[0], s.widthMm, s.heightMm)}</div>`;
  } else if (imgs.length === 2) {
    const [a, b] = fitPair(imgs[0], imgs[1]);
    html += `<div style="display:flex;justify-content:center;gap:${PHOTO.pairGapMm}mm;margin-top:6mm">${frame(imgs[0], a.widthMm, a.heightMm)}${frame(imgs[1], b.widthMm, b.heightMm)}</div>`;
  }
  html += `<div class="a4-pageno" style="position:absolute;left:0;right:0;bottom:10mm;text-align:center;font-size:${SIZE_PT.pageNumber}pt;color:${c(COLOR.muted)}">— ${pageNo} —</div>`;
  return pageHtml(html);
}

/**
 * 產生預覽 HTML。
 * @param {object} opts
 * @param {Array} opts.entries  要匯出的日記（未排序也可）
 * @param {Map} opts.images  imageId → { url, width, height }
 * @param {object|null} opts.cover  { title, subtitle, dateRange, author, phrase, photos: [{url,width,height}] }
 * @param {number} opts.maxEntries  最多預覽幾篇
 */
export function previewHtml({ entries, images, cover, maxEntries = 3 }) {
  const sorted = sortForExport(entries);
  let html = '';
  if (cover) html += coverHtml(cover);
  sorted.slice(0, maxEntries).forEach((e, i) => { html += entryHtml(e, images, i + 1); });
  return scalable(html);
}

export const PREVIEW_CONTENT_MM = CONTENT;
