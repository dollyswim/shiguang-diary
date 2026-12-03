// 心情：每篇日記可選一種（也可不選）。
// 欄位：mood = '' | 'happy' | 'angry' | 'sad' | 'nervous' | 'scared' | 'custom'；moodText = 自訂心情文字（mood 為 custom 時使用）
export const MOODS = [
  { key: 'happy', label: '高興', emoji: '😊' },
  { key: 'angry', label: '生氣', emoji: '😠' },
  { key: 'sad', label: '難過', emoji: '😢' },
  { key: 'nervous', label: '緊張', emoji: '😰' },
  { key: 'scared', label: '害怕', emoji: '😨' },
  { key: 'custom', label: '自訂', emoji: '💭' },
];
export const MOOD_TEXT_MAX = 10;

/** 心情文字（沒有選，或自訂但沒填時回傳空字串） */
export function moodLabel(entry) {
  if (!entry?.mood) return '';
  if (entry.mood === 'custom') return String(entry.moodText || '').trim().slice(0, MOOD_TEXT_MAX);
  return MOODS.find((m) => m.key === entry.mood)?.label || '';
}

export function moodEmoji(entry) {
  if (!moodLabel(entry)) return '';
  return MOODS.find((m) => m.key === entry.mood)?.emoji || '';
}

/** 補齊舊資料沒有的心情欄位 */
export function withMoodDefaults(entry) {
  return { ...entry, mood: MOODS.some((m) => m.key === entry.mood) ? entry.mood : '', moodText: String(entry.moodText ?? '').slice(0, MOOD_TEXT_MAX) };
}
