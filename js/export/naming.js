// 日期、排序與檔名規則（純函式，方便單元測試）

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

/** "2026-11-30" → { y, m, d, weekday }，以本地日期解析，避免時區差一天 */
export function parseDate(diaryDate) {
  const [y, m, d] = diaryDate.split('-').map(Number);
  const weekday = new Date(y, m - 1, d).getDay();
  return { y, m, d, weekday };
}

/** "2026-11-30" → "2026年11月30日　星期一" */
export function formatDiaryDate(diaryDate) {
  const { y, m, d, weekday } = parseDate(diaryDate);
  return `${y}年${m}月${d}日　星期${WEEK[weekday]}`;
}

/** 匯出排序：日期由舊至新，同一天依建立時間 */
export function sortForExport(entries) {
  return [...entries].sort((a, b) => {
    if (a.diaryDate !== b.diaryDate) return a.diaryDate < b.diaryDate ? -1 : 1;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/** 自動帶入的封面日期範圍 */
export function dateRangeText(entries) {
  if (!entries.length) return '';
  const sorted = sortForExport(entries);
  const fmt = (s) => s.replaceAll('-', '.');
  const first = sorted[0].diaryDate;
  const last = sorted[sorted.length - 1].diaryDate;
  return first === last ? fmt(first) : `${fmt(first)} – ${fmt(last)}`;
}

/** 移除 Windows／Android 檔名不允許的字元 */
export function sanitizeFileName(name) {
  const cleaned = String(name)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 60);
  return cleaned || '拾光日記';
}

/**
 * 檔名規則：
 * - 有封面：封面主標題_YYYYMMDD.docx
 * - 單篇：YYYY-MM-DD_標題.docx（無標題用「拾光日記」）
 * - 多篇：拾光日記_YYYYMMDD.docx
 */
export function exportFileName(entries, { coverTitle, today = new Date() } = {}) {
  const stamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  if (coverTitle && coverTitle.trim()) return `${sanitizeFileName(coverTitle)}_${stamp}.docx`;
  if (entries.length === 1) {
    const e = entries[0];
    const title = e.title && e.title.trim() ? sanitizeFileName(e.title) : '拾光日記';
    return `${e.diaryDate}_${title}.docx`;
  }
  return `拾光日記_${stamp}.docx`;
}
