// 日記的純邏輯（不碰 DOM 與資料庫，方便單元測試）

const pad = (n) => String(n).padStart(2, '0');

/** 今天的本地日期 "YYYY-MM-DD" */
export function todayString(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 是否為有效的 "YYYY-MM-DD" */
export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/** 這篇日記是不是完全空白（新日記空白時不建立） */
export function isBlank({ title = '', content = '', imageIds = [], mood = '' }) {
  return !title.trim() && !content.trim() && imageIds.length === 0 && !mood;
}

/** 列表排序：日期由新至舊，同一天較晚建立的在前 */
export function sortForList(entries) {
  return [...entries].sort((a, b) => {
    if (a.diaryDate !== b.diaryDate) return a.diaryDate < b.diaryDate ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

/** 搜尋標題與內文：空白分隔的每個關鍵字都要出現（不分大小寫） */
export function searchEntries(entries, query) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => {
    const hay = `${e.title || ''}\n${e.content || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** 列表摘要：合併空白，取前 n 字 */
export function summary(content, n = 60) {
  const s = String(content || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

/** 建立新日記物件 */
export function newEntry(now = Date.now(), id = crypto.randomUUID()) {
  return { id, diaryDate: todayString(new Date(now)), title: '', content: '', imageIds: [], mood: '', moodText: '', createdAt: now, updatedAt: now };
}

/** 照片陣列操作：交換兩張順序 */
export function swapPair(arr) {
  return arr.length === 2 ? [arr[1], arr[0]] : [...arr];
}

export const MAX_PHOTOS = 2;
