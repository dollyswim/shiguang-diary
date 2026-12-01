// 從資料庫讀出日記與照片，產生 Word 檔並下載。
// docx.js 約 1MB，只在第一次匯出時才載入。
import { getImage } from '../db.js';
import { exportFileName } from './naming.js';

export async function exportEntries(entries, cover = null) {
  const [docx, { buildDiaryDocument }] = await Promise.all([
    import('../../vendor/docx.mjs'),
    import('./docx-builder.js'),
  ]);
  const images = new Map();
  for (const id of entries.flatMap((e) => e.imageIds || [])) {
    const rec = await getImage(id);
    if (rec) images.set(id, { data: new Uint8Array(await rec.blob.arrayBuffer()), width: rec.width, height: rec.height, type: 'jpg' });
  }
  const blob = await docx.Packer.toBlob(buildDiaryDocument(docx, { entries, images, cover }));
  images.clear(); // 釋放暫存照片
  const name = exportFileName(entries, { coverTitle: cover?.title });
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
