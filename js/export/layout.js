// Word 匯出共用排版參數：Word 產生器與 App 預覽都從這裡取值，避免兩邊數字不同步。
// 單位：長度一律以公釐（mm）定義，字級以點（pt）定義，需要時再換算。

export const PAGE = {
  widthMm: 210,
  heightMm: 297,
  marginMm: 20,
};

// 內容區（扣掉上下左右邊界）
export const CONTENT = {
  widthMm: PAGE.widthMm - PAGE.marginMm * 2, // 170
  heightMm: PAGE.heightMm - PAGE.marginMm * 2, // 257
};

export const FONT = {
  name: 'Microsoft JhengHei',
};

export const SIZE_PT = {
  coverTitle: 36,
  coverSubtitle: 18,
  coverPhrase: 14,
  coverMeta: 12, // 日期範圍、作者
  diaryTitle: 22,
  diaryBody: 12,
  diaryDate: 10,
  pageNumber: 10,
};

export const COLOR = {
  title: '485C43', // 深苔綠
  body: '45483F', // 深暖灰
  green: '829778', // 森林綠
  tea: 'DCC9B2', // 奶茶棕
  leaf: 'DDE5D5', // 嫩葉綠
  muted: '8A8B80', // 日期、頁碼
};

export const LINE_SPACING = 1.5; // 內文 1.5 倍行距

// 內頁照片
export const PHOTO = {
  singleMaxWidthMm: 150,
  singleMaxHeightMm: 115,
  pairGapMm: 6,
  pairMaxHeightMm: 95,
  outlinePt: 0.75,
};

// 封面文字長度上限（超過會擠出第二頁）
export const COVER_LIMITS = {
  title: 12,
  subtitle: 20,
  dateRange: 30,
  author: 20,
  phrase: 30,
};

// 換算
export const mmToTwip = (mm) => Math.round((mm * 1440) / 25.4);
export const mmToPx = (mm) => Math.round((mm * 96) / 25.4); // docx.js 圖片尺寸以 96dpi 像素計
export const ptToHalfPt = (pt) => Math.round(pt * 2);
