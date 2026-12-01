// 從資料庫讀出日記與照片，產生 Word 檔；提供下載與分享。
// docx.js 約 1MB，只在第一次匯出時才載入。
import { getImage } from '../db.js';
import { exportFileName } from './naming.js';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

async function toDocxImage(rec) {
  return { data: new Uint8Array(await rec.blob.arrayBuffer()), width: rec.width, height: rec.height, type: 'jpg' };
}

/**
 * 產生 Word 檔。
 * @param {Array} entries 日記
 * @param {object|null} cover { title, subtitle, dateRange, author, phrase, photos: [{ imageId } | { rec }] }
 *   photos 可以引用日記裡的照片（imageId，直接讀原資料），或是從相簿新選的照片（rec，只在記憶體中）
 * @param {(done:number, total:number, label:string) => void} onProgress
 * @returns {Promise<{ blob: Blob, name: string }>}
 */
export async function buildDocxFile(entries, cover = null, onProgress = () => {}) {
  const [docx, { buildDiaryDocument }] = await Promise.all([
    import('../../vendor/docx.mjs'),
    import('./docx-builder.js'),
  ]);
  const ids = entries.flatMap((e) => e.imageIds || []);
  const coverPhotos = cover?.photos || [];
  const total = ids.length + coverPhotos.length;
  let done = 0;
  const images = new Map();
  for (const id of ids) {
    const rec = await getImage(id);
    if (rec) images.set(id, await toDocxImage(rec));
    onProgress(++done, total, '準備照片');
  }
  let docCover = null;
  if (cover) {
    const photos = [];
    for (const p of coverPhotos) {
      const rec = p.rec || (await getImage(p.imageId));
      if (rec) photos.push(images.get(p.imageId) || (await toDocxImage(rec)));
      onProgress(++done, total, '準備照片');
    }
    docCover = { ...cover, photos };
  }
  onProgress(total, total, '產生 Word 檔');
  const doc = buildDiaryDocument(docx, { entries, images, cover: docCover });
  const raw = await docx.Packer.toBlob(doc);
  images.clear(); // 釋放暫存照片
  const blob = raw.type === DOCX_MIME ? raw : new Blob([raw], { type: DOCX_MIME });
  return { blob, name: exportFileName(entries, { coverTitle: cover ? cover.title : '' }) };
}

/** 舊介面：產生並立即下載 */
export async function exportEntries(entries, cover = null) {
  const { blob, name } = await buildDocxFile(entries, cover);
  downloadBlob(blob, name);
  return name;
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** 是否可以用系統分享傳送檔案（Android Chrome 支援） */
export function canShareFile(blob, name) {
  try {
    return !!navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] });
  } catch {
    return false;
  }
}

/** 系統分享；使用者取消時回傳 false */
export async function shareFile(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  try {
    await navigator.share({ files: [file], title: name });
    return true;
  } catch (e) {
    if (e?.name === 'AbortError') return false;
    throw e;
  }
}
