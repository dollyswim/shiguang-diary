// 封面版型：依照片張數自動套用（0～5 張），回傳每一列的照片框尺寸（mm）。
// Word 產生器與 App 預覽共用同一份資料。
import { CONTENT } from './layout.js';

const W = CONTENT.widthMm; // 170
const GAP = 5;
const HALF = (W - GAP) / 2; // 82.5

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
      rows = [{ heightMm: 150, cells: [W] }];
      break;
    case 2:
      // 拍立得相框：照片框外再留白邊，見 docx-builder 的 polaroid 設定
      rows = [{ heightMm: 112, cells: [HALF, HALF] }];
      break;
    case 3:
      rows = [
        { heightMm: 92, cells: [W] },
        { heightMm: 62, cells: [HALF, HALF] },
      ];
      break;
    case 4:
      rows = [
        { heightMm: 76, cells: [HALF, HALF] },
        { heightMm: 76, cells: [HALF, HALF] },
      ];
      break;
    case 5:
      rows = [
        { heightMm: 80, cells: [W] },
        { heightMm: 40, cells: [HALF, HALF] },
        { heightMm: 40, cells: [HALF, HALF] },
      ];
      break;
  }
  const photosHeightMm = rows.reduce((s, r) => s + r.heightMm, 0) + Math.max(0, rows.length - 1) * GAP;
  return { count: n, template: tpl, rows, gapMm: GAP, photosHeightMm, polaroid: n === 2 };
}
