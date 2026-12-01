// 階段一：Word 匯出單元測試
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as docx from 'docx';
import { unzipSync, strFromU8 } from 'fflate';
import { buildDiaryDocument } from '../js/export/docx-builder.js';
import { fitSingle, fitPair, coverCrop } from '../js/export/photo-fit.js';
import { coverLayout, COVER_BUDGET } from '../js/export/cover-layout.js';
import { CONTENT } from '../js/export/layout.js';
import { formatDiaryDate, sortForExport, exportFileName, sanitizeFileName, dateRangeText } from '../js/export/naming.js';
import { ENTRIES, COVER_PHOTO_SETS, loadImages } from './sample-data.mjs';

const images = loadImages();
async function xmlOf(opts) {
  const buf = await docx.Packer.toBuffer(buildDiaryDocument(docx, { images, ...opts }));
  const files = unzipSync(new Uint8Array(buf));
  return { doc: strFromU8(files['word/document.xml']), styles: strFromU8(files['word/styles.xml']), files };
}

test('日期與星期以本地日期計算', () => {
  assert.equal(formatDiaryDate('2026-11-30'), '2026年11月30日　星期一');
  assert.equal(formatDiaryDate('2026-01-01'), '2026年1月1日　星期四');
});

test('匯出排序：日期由舊至新，同日依建立時間', () => {
  assert.deepEqual(sortForExport(ENTRIES).map((e) => e.id), ['e1', 'e2', 'e3', 'e4', 'e5']);
  assert.equal(dateRangeText(ENTRIES), '2026.11.28 – 2026.12.01');
});

test('檔名規則與非法字元處理', () => {
  const today = new Date(2026, 10, 30);
  assert.equal(exportFileName([{ diaryDate: '2026-11-29', title: '銀杏/紅豆?' }], { today }), '2026-11-29_銀杏紅豆.docx');
  assert.equal(exportFileName([{ diaryDate: '2026-11-29', title: '' }], { today }), '2026-11-29_拾光日記.docx');
  assert.equal(exportFileName(ENTRIES, { today }), '拾光日記_20261130.docx');
  assert.equal(exportFileName(ENTRIES, { today, coverTitle: '我們的:秋天' }), '我們的秋天_20261130.docx');
  assert.equal(sanitizeFileName('***'), '拾光日記');
});

test('內頁照片等比例縮放且不超出內容區', () => {
  for (const img of images.values()) {
    const r = fitSingle(img);
    assert.ok(Math.abs(r.widthMm / r.heightMm - img.width / img.height) < 1e-9);
    assert.ok(r.widthMm <= 150 + 1e-9 && r.heightMm <= 115 + 1e-9);
  }
  const [a, b] = fitPair(images.get('portrait'), images.get('wide'));
  assert.equal(a.heightMm, b.heightMm, '雙圖高度一致');
  assert.ok(a.widthMm + b.widthMm + 6 <= CONTENT.widthMm + 1e-9);
});

test('封面裁切比例正確、照片框高度不超出 A4', () => {
  const c = coverCrop({ width: 1800, height: 900 }, 100, 100);
  assert.equal(c.left, 25); assert.equal(c.right, 25); assert.equal(c.top, 0);
  const p = coverCrop({ width: 1000, height: 2000 }, 100, 100);
  assert.ok(p.top < p.bottom && Math.abs(p.top + p.bottom - 50) < 1e-9);
  for (let n = 0; n <= 5; n++) {
    const l = coverLayout(n);
    assert.equal(l.rows.reduce((s, r) => s + r.cells.length, 0), n, `${n} 張不得留空框`);
    assert.ok(l.photosHeightMm <= 175, `${n} 張照片區高度 ${l.photosHeightMm}mm`);
  }
});

test('A4、邊界 2cm、微軟正黑體、繁中語系', async () => {
  const { doc, styles } = await xmlOf({ entries: [ENTRIES[1]] });
  assert.match(doc, /<w:pgSz w:w="11906" w:h="16838"/);
  assert.match(doc, /w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/);
  assert.match(styles, /w:eastAsia="Microsoft JhengHei"/);
  assert.match(styles, /w:eastAsia="zh-TW"/);
});

test('多篇：每篇另起新頁、內文與照片完整', async () => {
  const { doc, files } = await xmlOf({ entries: ENTRIES });
  assert.equal((doc.match(/<w:pageBreakBefore\/>/g) || []).length, ENTRIES.length - 1);
  const photoCount = ENTRIES.reduce((s, e) => s + e.imageIds.length, 0);
  assert.equal((doc.match(/<wp:inline/g) || []).length, photoCount);
  assert.ok(doc.includes('第9段'), '長文最後一段存在');
  assert.ok(!doc.includes('<wp:anchor'), '照片為內嵌，不會浮動蓋住文字');
  assert.ok(Object.keys(files).some((f) => f.startsWith('word/media/')));
});

test('無標題時省略標題段落', async () => {
  const { doc } = await xmlOf({ entries: [{ ...ENTRIES[2], title: '' }] });
  assert.ok(!doc.includes('w:sz w:val="44"'), '沒有 22pt 標題');
});

test('封面：獨立一節不顯示頁碼，內頁頁碼從 1 開始', async () => {
  for (let n = 0; n <= 5; n++) {
    const { doc } = await xmlOf({
      entries: ENTRIES,
      cover: { title: '拾光日記', photos: COVER_PHOTO_SETS[n].map((id) => images.get(id)) },
    });
    const sects = doc.match(/<w:sectPr>.*?<\/w:sectPr>/gs);
    assert.equal(sects.length, 2);
    assert.ok(!sects[0].includes('footerReference'), '封面節沒有頁尾');
    assert.ok(sects[1].includes('<w:pgNumType w:start="1"/>'));
    assert.ok(sects[1].includes('footerReference'));
  }
});

test('封面文字超長會被截斷、空白選填欄位不輸出', async () => {
  const { doc } = await xmlOf({ entries: [ENTRIES[0]], cover: { title: '一二三四五六七八九十甲乙丙丁', subtitle: '  ', author: '', photos: [] } });
  assert.ok(doc.includes('一二三四五六七八九十甲乙') && !doc.includes('甲乙丙'));
  assert.ok(!doc.includes('w:sz w:val="36"'), '沒有副標題 18pt');
});

test('封面下方文字固定在頁面底部的文字框，且分節段落不在文字框內', async () => {
  const { doc } = await xmlOf({ entries: [ENTRIES[0]], cover: { title: '拾光日記', dateRange: '2026.11.28', author: '小拾', photos: [] } });
  assert.equal((doc.match(/<w:framePr /g) || []).length >= 2, true);
  const sectPara = doc.match(/<w:p>(?:(?!<w:p>).)*?<w:sectPr>/s)[0];
  assert.ok(!sectPara.includes('framePr'), '分節符號不可在文字框段落');
});

test('字型寫在 Normal 樣式與每段文字上（Word 實測只設 docDefaults 會退回新細明體）', async () => {
  const { doc, styles } = await xmlOf({ entries: ENTRIES, cover: { title: '拾光日記', dateRange: 'x', photos: [] } });
  const normal = styles.match(/<w:style w:type="paragraph" w:default="1" w:styleId="Normal">.*?<\/w:style>/s)
    || styles.match(/<w:style[^>]*w:styleId="Normal"[^>]*>.*?<\/w:style>/s);
  assert.ok(normal && normal[0].includes('w:eastAsia="Microsoft JhengHei"'), 'Normal 樣式有微軟正黑體');
  const runs = doc.match(/<w:r>(?:(?!<\/w:r>).)*?<w:t[ >](?:(?!<\/w:r>).)*?<\/w:r>/gs) || [];
  assert.ok(runs.length > 20);
  for (const r of runs) assert.ok(r.includes('w:eastAsia="Microsoft JhengHei"'), `文字段缺字型：${r.slice(0, 120)}`);
});

test('封面高度預算：標題區＋照片區在底部文字框之前結束（Word 實測封面 5 張曾溢出）', () => {
  for (let n = 0; n <= 5; n++) {
    const l = coverLayout(n);
    const used = COVER_BUDGET.titleBlockMaxMm + l.photosHeightMm + l.rows.length * COVER_BUDGET.rowOverheadMm;
    assert.ok(used <= COVER_BUDGET.metaTopMm, `${n} 張：預估 ${used}mm 超過 ${COVER_BUDGET.metaTopMm}mm`);
  }
});

test('封面文字框段落寫在封面最前面', async () => {
  const { doc } = await xmlOf({ entries: [ENTRIES[0]], cover: { title: '拾光日記', dateRange: '2026.11.28', photos: [] } });
  const body = doc.slice(doc.indexOf('<w:body>'));
  assert.ok(body.indexOf('<w:framePr') < body.indexOf('拾光日記'), '文字框在標題之前');
});
