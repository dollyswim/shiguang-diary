// 拾光日記 Word 產生器
// 傳入 docx 函式庫（瀏覽器用 vendor/docx.mjs，Node 測試用 npm 的 docx），回傳 docx.Document。
// 版型：A 純文字、B 單張照片、C 雙張照片；封面依照片張數自動套用（0～5 張）。

import { PAGE, CONTENT, FONT, SIZE_PT, COLOR, LINE_SPACING, PHOTO, COVER_LIMITS, mmToTwip, mmToPx, ptToHalfPt } from './layout.js';
import { fitSingle, fitPair, coverCrop } from './photo-fit.js';
import { coverLayout, COVER_BUDGET } from './cover-layout.js';
import { formatDiaryDate, sortForExport } from './naming.js';
import { moodLabel } from '../mood.js';

/** 日期行：「2026年11月30日　星期一」，有心情時加上「｜心情：高興」 */
export function dateLine(entry) {
  const mood = moodLabel(entry);
  return mood ? `${formatDiaryDate(entry.diaryDate)}　｜　心情：${mood}` : formatDiaryDate(entry.diaryDate);
}

const clamp = (s, n) => (s ? String(s).trim().slice(0, n) : '');

/**
 * @param {object} docx  docx 函式庫命名空間
 * @param {object} opts
 * @param {Array}  opts.entries  DiaryEntry 陣列（diaryDate, title, content, imageIds, createdAt）
 * @param {Map|object} opts.images  imageId → { data: Uint8Array, width, height, type? }
 * @param {object|null} opts.cover  { title, subtitle, dateRange, author, phrase, photos: [image...] }
 */
export function buildDiaryDocument(docx, { entries, images, cover = null }) {
  const {
    Document, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, Footer, PageNumber,
    AlignmentType, BorderStyle, WidthType, TableLayoutType, VerticalAlign, HeightRule, LineRuleType,
    FrameAnchorType,
  } = docx;

  // 字型直接寫在每段文字上：只寫在 docDefaults 時，Word 會退回主題字型（新細明體）
  const FONTS = { ascii: FONT.name, eastAsia: FONT.name, hAnsi: FONT.name, cs: FONT.name };
  const run = (opts) => new TextRun({ font: FONTS, ...opts });

  const getImage = (id) => (images instanceof Map ? images.get(id) : images[id]);
  const halfPt = ptToHalfPt;
  const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const noBorders = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
  const cellNoBorders = { top: NONE, bottom: NONE, left: NONE, right: NONE };

  const pageProps = {
    page: {
      size: { width: mmToTwip(PAGE.widthMm), height: mmToTwip(PAGE.heightMm) },
      margin: {
        top: mmToTwip(PAGE.marginMm), bottom: mmToTwip(PAGE.marginMm),
        left: mmToTwip(PAGE.marginMm), right: mmToTwip(PAGE.marginMm),
        header: mmToTwip(10), footer: mmToTwip(10),
      },
    },
  };

  const imageRun = (img, widthMm, heightMm, extra = {}) =>
    new ImageRun({
      type: img.type || 'jpg',
      data: img.data,
      transformation: { width: mmToPx(widthMm), height: mmToPx(heightMm) },
      ...extra,
    });

  const photoOutline = {
    outline: { type: 'solidFill', solidFillType: 'rgb', value: COLOR.tea, width: Math.round(PHOTO.outlinePt * 12700) },
  };

  // 固定高度的空白（mm），用於封面精準控制垂直間距
  const spacer = (mm) =>
    new Paragraph({
      spacing: { before: 0, after: 0, line: Math.max(20, mmToTwip(mm)), lineRule: LineRuleType.EXACT },
      children: [run({ text: '', size: 2 })],
    });

  // 細線裝飾：一段只有下框線的空段落
  const rule = (color, { afterPt = 12, indentMm = 0, sizeEighths = 6, frame } = {}) =>
    new Paragraph({
      keepNext: true,
      frame,
      indent: indentMm ? { left: mmToTwip(indentMm), right: mmToTwip(indentMm) } : undefined,
      border: { bottom: { style: BorderStyle.SINGLE, size: sizeEighths, color, space: 1 } },
      spacing: { before: 0, after: afterPt * 20, line: 80, lineRule: LineRuleType.EXACT },
      children: [run({ text: '', size: 2 })],
    });

  // 一列照片：用無框線表格排版，欄寬固定、整列不可跨頁拆開
  const photoRow = (cells, gapMm, rowHeightMm, { polaroid = false } = {}) => {
    const columnWidths = [];
    const tableCells = [];
    cells.forEach((c, i) => {
      if (i > 0) {
        columnWidths.push(mmToTwip(gapMm));
        tableCells.push(new TableCell({ borders: cellNoBorders, width: { size: mmToTwip(gapMm), type: WidthType.DXA }, children: [new Paragraph({ children: [] })] }));
      }
      columnWidths.push(mmToTwip(c.cellWidthMm));
      const pad = polaroid ? { top: 3, side: 3, bottom: 11 } : null;
      tableCells.push(
        new TableCell({
          width: { size: mmToTwip(c.cellWidthMm), type: WidthType.DXA },
          verticalAlign: polaroid ? VerticalAlign.TOP : VerticalAlign.CENTER,
          borders: polaroid
            ? { top: { style: BorderStyle.SINGLE, size: 6, color: COLOR.tea }, bottom: { style: BorderStyle.SINGLE, size: 6, color: COLOR.tea }, left: { style: BorderStyle.SINGLE, size: 6, color: COLOR.tea }, right: { style: BorderStyle.SINGLE, size: 6, color: COLOR.tea } }
            : cellNoBorders,
          margins: pad
            ? { top: mmToTwip(pad.top), bottom: mmToTwip(pad.bottom), left: mmToTwip(pad.side), right: mmToTwip(pad.side) }
            : { top: 0, bottom: 0, left: 0, right: 0 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0, line: 240, lineRule: LineRuleType.AUTO },
              children: [c.run],
            }),
          ],
        }),
      );
    });
    const totalWidth = columnWidths.reduce((a, b) => a + b, 0);
    return new Table({
      alignment: AlignmentType.CENTER,
      width: { size: totalWidth, type: WidthType.DXA },
      columnWidths,
      layout: TableLayoutType.FIXED,
      borders: noBorders,
      rows: [
        new TableRow({
          cantSplit: true,
          height: { value: mmToTwip(rowHeightMm), rule: HeightRule.ATLEAST },
          children: tableCells,
        }),
      ],
    });
  };

  // ───────── 內頁 ─────────
  const diaryBlocks = (entry, isFirst) => {
    const out = [];
    out.push(
      new Paragraph({
        pageBreakBefore: !isFirst,
        keepNext: true,
        spacing: { before: 0, after: 80 },
        children: [run({ text: dateLine(entry), size: halfPt(SIZE_PT.diaryDate), color: COLOR.green })],
      }),
    );
    const title = entry.title && entry.title.trim();
    if (title) {
      out.push(
        new Paragraph({
          keepNext: true,
          spacing: { before: 0, after: 120, line: 300, lineRule: LineRuleType.AUTO },
          children: [run({ text: title, size: halfPt(SIZE_PT.diaryTitle), bold: true, color: COLOR.title })],
        }),
      );
    }
    out.push(rule(COLOR.tea, { afterPt: 14 }));

    const lines = String(entry.content || '').replace(/\r\n?/g, '\n').split('\n');
    for (const line of lines) {
      out.push(
        new Paragraph({
          spacing: { before: 0, after: 120, line: Math.round(240 * LINE_SPACING), lineRule: LineRuleType.AUTO },
          children: line ? [run({ text: line, size: halfPt(SIZE_PT.diaryBody), color: COLOR.body })] : [],
        }),
      );
    }

    const imgs = (entry.imageIds || []).map(getImage).filter(Boolean).slice(0, 2);
    if (imgs.length === 1) {
      const { widthMm, heightMm } = fitSingle(imgs[0]);
      out.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          keepLines: true,
          spacing: { before: 360, after: 0, line: 240, lineRule: LineRuleType.AUTO },
          children: [imageRun(imgs[0], widthMm, heightMm, photoOutline)],
        }),
      );
    } else if (imgs.length === 2) {
      const [a, b] = fitPair(imgs[0], imgs[1]);
      out.push(spacer(6));
      out.push(
        photoRow(
          [
            { cellWidthMm: a.widthMm + 0.5, run: imageRun(imgs[0], a.widthMm, a.heightMm, photoOutline) },
            { cellWidthMm: b.widthMm + 0.5, run: imageRun(imgs[1], b.widthMm, b.heightMm, photoOutline) },
          ],
          PHOTO.pairGapMm,
          a.heightMm,
        ),
      );
    }
    return out;
  };

  // ───────── 封面 ─────────
  const coverBlocks = (c) => {
    const title = clamp(c.title, COVER_LIMITS.title) || '拾光日記';
    const subtitle = clamp(c.subtitle, COVER_LIMITS.subtitle);
    const dateRange = clamp(c.dateRange, COVER_LIMITS.dateRange);
    const author = clamp(c.author, COVER_LIMITS.author);
    const phrase = clamp(c.phrase, COVER_LIMITS.phrase);
    const photos = (c.photos || []).filter(Boolean).slice(0, 5);
    const layout = coverLayout(photos.length);
    const id = layout.template.id;
    const align = id === 'shiguang' ? AlignmentType.LEFT : AlignmentType.CENTER;
    const metaAlign = id === 'shiguang' ? AlignmentType.RIGHT : AlignmentType.CENTER;

    const text = (t, sizePt, color, opts = {}) =>
      new Paragraph({
        alignment: opts.align ?? align,
        keepNext: true,
        frame: opts.frame,
        spacing: { before: (opts.beforePt || 0) * 20, after: (opts.afterPt || 0) * 20, line: opts.line || 240, lineRule: LineRuleType.AUTO },
        children: [run({ text: t, size: halfPt(sizePt), color, bold: !!opts.bold, characterSpacing: opts.spacing || 0 })],
      });

    const out = [];
    // 下方文字區：放在固定於頁面底部的文字框內（頂端距頁面上緣 COVER_BUDGET.metaTopMm＋上邊界）。
    // 文字框段落必須寫在封面最前面：Word 會依段落在內容中的位置決定文字框落在哪一頁，
    // 放在照片後面時，前面內容一滿，文字框就會被推到第 2 頁（Word 實測封面 5 張時發生）。
    const frame = {
      type: 'absolute',
      position: { x: mmToTwip(PAGE.marginMm), y: mmToTwip(PAGE.marginMm + COVER_BUDGET.metaTopMm) },
      anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE },
      width: mmToTwip(CONTENT.widthMm),
    };
    if (dateRange || author || phrase) {
      if (id !== 'shiguang') out.push(rule(COLOR.tea, { afterPt: 8, indentMm: 70, frame }));
      if (dateRange) out.push(text(dateRange, SIZE_PT.coverMeta, COLOR.body, { align: metaAlign, afterPt: 2, spacing: 20, frame }));
      if (author) out.push(text(author, SIZE_PT.coverMeta, COLOR.body, { align: metaAlign, afterPt: 2, frame }));
      if (phrase) out.push(text(phrase, SIZE_PT.coverPhrase, COLOR.green, { align: metaAlign, beforePt: 4, frame }));
    }
    // 標題區
    if (id === 'plain') out.push(spacer(62));
    else out.push(spacer(2));
    out.push(text(id === 'shiguang' ? 'DIARY' : '· 拾 光 ·', 10, COLOR.green, { afterPt: 6, spacing: 60 }));
    out.push(text(title, SIZE_PT.coverTitle, COLOR.title, { bold: true, afterPt: subtitle ? 4 : 8, spacing: 40 }));
    if (subtitle) out.push(text(subtitle, SIZE_PT.coverSubtitle, COLOR.green, { afterPt: 8 }));
    if (id === 'shiguang') out.push(rule(COLOR.green, { afterPt: 14, sizeEighths: 12 }));
    else out.push(rule(COLOR.tea, { afterPt: 14, indentMm: 55 }));

    // 照片區
    let k = 0;
    layout.rows.forEach((row, ri) => {
      if (ri > 0) out.push(spacer(layout.gapMm));
      const cells = row.cells.map((cellW) => {
        const img = photos[k++];
        // 拍立得相框內縮：左右各 3mm、上 3mm、下 11mm
        const boxW = layout.polaroid ? cellW - 6 : cellW;
        const boxH = layout.polaroid ? row.heightMm - 14 : row.heightMm;
        const run = imageRun(img, boxW, boxH, { crop: coverCrop(img, boxW, boxH), ...(layout.polaroid ? {} : photoOutline) });
        return { cellWidthMm: cellW, run };
      });
      out.push(photoRow(cells, layout.gapMm, row.heightMm, { polaroid: layout.polaroid }));
    });

    // 分節符號會寫在本節最後一段；不能放在文字框段落裡，所以補一個極小的空段落
    out.push(spacer(0.5));
    return out;
  };

  const footer = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [run({ children: ['— ', PageNumber.CURRENT, ' —'], size: halfPt(SIZE_PT.pageNumber), color: COLOR.muted })],
      }),
    ],
  });

  const sorted = sortForExport(entries);
  const body = sorted.flatMap((e, i) => diaryBlocks(e, i === 0));

  const sections = [];
  if (cover) {
    sections.push({ properties: { ...pageProps }, children: coverBlocks(cover) });
  }
  sections.push({
    properties: { ...pageProps, page: { ...pageProps.page, pageNumbers: { start: 1 } } },
    footers: { default: footer },
    children: body.length ? body : [new Paragraph({ children: [] })],
  });

  return new Document({
    creator: '拾光日記',
    title: cover?.title || '拾光日記',
    styles: {
      default: {
        document: {
          run: {
            font: FONTS,
            size: halfPt(SIZE_PT.diaryBody),
            color: COLOR.body,
            language: { value: 'zh-TW', eastAsia: 'zh-TW' },
          },
        },
      },
      paragraphStyles: [
        {
          id: 'Normal',
          name: 'Normal',
          run: { font: FONTS, size: halfPt(SIZE_PT.diaryBody), color: COLOR.body, language: { value: 'zh-TW', eastAsia: 'zh-TW' } },
        },
      ],
    },
    sections,
  });
}

/** 內容區寬高（給預覽使用） */
export const CONTENT_MM = CONTENT;
