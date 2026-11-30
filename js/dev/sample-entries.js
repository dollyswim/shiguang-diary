// 測試用日記資料（瀏覽器與 Node 共用）
const P1 = '早上醒來的時候，窗外的光剛好落在書桌上。泡了一杯熱紅茶，看著杯口的蒸氣慢慢散開，突然覺得今天不用急著做什麼也沒關係。';
const P2 = '下午去公園散步，銀杏葉已經黃了大半，踩上去有細細的沙沙聲。有個小朋友蹲在樹下撿葉子，一片一片排成一條路，很認真的樣子。';
const P3 = '回家路上買了剛出爐的紅豆麵包，邊走邊吃，燙到舌頭也捨不得停。把這些小事記下來，好像日子就被輕輕收進口袋裡了。';

export const ENTRIES = [
  { id: 'e3', diaryDate: '2026-11-29', title: '銀杏與紅豆麵包', content: `${P2}\n${P3}`, imageIds: ['landscape'], createdAt: 3 },
  { id: 'e1', diaryDate: '2026-11-28', title: '安靜的早晨', content: `${P1}\n\n${P3}`, imageIds: [], createdAt: 1 },
  { id: 'e4', diaryDate: '2026-11-30', title: '', content: `${P1}\n${P2}`, imageIds: ['portrait', 'landscape'], createdAt: 5 },
  { id: 'e2', diaryDate: '2026-11-29', title: '同一天的第一篇（較早建立）', content: P1, imageIds: ['square', 'wide'], createdAt: 2 },
  { id: 'e5', diaryDate: '2026-12-01', title: '很長很長的一篇（測試跨頁）', content: Array.from({ length: 9 }, (_, i) => `第${i + 1}段：${P1}${P2}${P3}`).join('\n'), imageIds: ['wide', 'portrait'], createdAt: 6 },
];

export const COVER_PHOTO_SETS = {
  0: [],
  1: ['portrait'],
  2: ['landscape', 'portrait'],
  3: ['wide', 'square', 'portrait'],
  4: ['landscape', 'portrait', 'square', 'wide'],
  5: ['wide', 'portrait', 'square', 'landscape', 'portrait'],
};
