// 封面版型：依照片張數自動套用（0～5 張），回傳每一列的照片框尺寸（mm）。
// Word 產生器與 App 預覽共用同一份資料。
import { CONTENT } from './layout.js';

const W = CONTENT.widthMm; // 170
const GAP = 5;
const HALF = (W - GAP) / 2; // 82.5

/**
 * 封面高度預算（mm，從內容區頂端起算）。
 * Word 實測微軟正黑體行高約為字級的 1.7 倍，標題區（小標＋36pt 標題＋18pt 副標＋細線）最多約 56mm；
 * 每列照片所在的行會多出約 3mm 的字型下緣空間。
 * 標題區＋照片區必須在 metaTopMm 之前結束，否則會碰到底部文字框或被擠出第 1 頁。
 */
export const COVER_BUDGET = {
  titleBlockMaxMm: 56,
  rowOverheadMm: 3,
  metaTopMm: 225, // 底部文字框頂端（距頁面上緣 245mm）
};

export const TEMPLATES = {
  0: { id: 'plain', name: '素雅', desc: '純文字封面' },
  1: { id: 'shiguang', name: '拾光', desc: '一張大照片，生活雜誌風格' },
  2: { id: 'daily', name: '日常絮語', desc: '兩張並排，手帳相框' },
  3: { id: 'puzzle', name: '歲月拼圖', desc: '上方主圖，下方兩張小圖' },
  4: { id: 'puzzle', name: '歲月拼圖', desc: '2×2 宮格' },
  5: { id: 'collection', name: '時光收藏', desc: '上方主圖，下方 2×2 小圖' },
};

/** 依照片張數取得範本與照片框配置。rows：每列 { heightMm, cells: [widthMm...] } */
export function coverLayout(count) {
  const n = Math.max(0, Math.min(5, count | 0));
  const tpl = TEMPLATES[n];
  let rows = [];
  switch (n) {
    case 0:
      rows = [];
      break;
    case 1:
      rows = [{ heightMm: 145, cells: [W] }];
      break;
    case 2:
      // 拍立得相框：照片框外再留白邊，見 docx-builder 的 polaroid 設定
      rows = [{ heightMm: 112, cells: [HALF, HALF] }];
      break;
    case 3:
      rows = [
        { heightMm: 85, cells: [W] },
        { heightMm: 60, cells: [HALF, HALF] },
      ];
      break;
    case 4:
      rows = [
        { heightMm: 72, cells: [HALF, HALF] },
        { heightMm: 72, cells: [HALF, HALF] },
      ];
      break;
    case 5:
      rows = [
        { heightMm: 70, cells: [W] },
        { heightMm: 37.5, cells: [HALF, HALF] },
        { heightMm: 37.5, cells: [HALF, HALF] },
      ];
      break;
  }
  const photosHeightMm = rows.reduce((s, r) => s + r.heightMm, 0) + Math.max(0, rows.length - 1) * GAP;
  return { count: n, template: tpl, rows, gapMm: GAP, photosHeightMm, polaroid: n === 2 };
}
