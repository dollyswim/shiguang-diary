// 產生階段一的範例 Word 檔到 samples/，給家長用 Microsoft Word 開啟檢查。
// 用法：npm run samples
import * as docx from 'docx';
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildDiaryDocument } from '../js/export/docx-builder.js';
import { exportFileName, dateRangeText } from '../js/export/naming.js';
import { ENTRIES, COVER_PHOTO_SETS, loadImages } from '../test/sample-data.mjs';

const images = loadImages();
mkdirSync('samples', { recursive: true });

async function save(name, opts) {
  const doc = buildDiaryDocument(docx, { images, ...opts });
  const buf = await docx.Packer.toBuffer(doc);
  writeFileSync(`samples/${name}`, buf);
  console.log(`samples/${name}  ${(buf.length / 1024).toFixed(0)} KB`);
}

const byId = (id) => ENTRIES.find((e) => e.id === id);

// 單篇：A 純文字、B 單圖、C 雙圖
await save('A_純文字.docx', { entries: [byId('e1')] });
await save('B_單張照片.docx', { entries: [byId('e3')] });
await save('C_雙張照片_無標題.docx', { entries: [byId('e4')] });

// 封面 0～5 張 ＋ 全部日記（含長文跨頁、同日排序）
const titles = { 0: '素雅', 1: '拾光', 2: '日常絮語', 3: '歲月拼圖3張', 4: '歲月拼圖4張', 5: '時光收藏' };
for (const n of [0, 1, 2, 3, 4, 5]) {
  await save(`封面${n}張_${titles[n]}.docx`, {
    entries: ENTRIES,
    cover: {
      title: '拾光日記',
      subtitle: n % 2 ? '二〇二六 · 秋冬' : '',
      dateRange: dateRangeText(ENTRIES),
      author: n === 3 ? '' : '小拾',
      phrase: n === 4 ? '' : '把平凡的日子，慢慢收藏。',
      photos: COVER_PHOTO_SETS[n].map((id) => images.get(id)),
    },
  });
}

console.log('多篇檔名範例：', exportFileName(ENTRIES, {}));
