// 照片壓縮：長邊 1600px、JPEG 品質 0.82 起，超過 350KB 逐步降到 0.7；另產生 320px 縮圖。
// 照片方向：createImageBitmap 預設依 EXIF 方向轉正（Chrome 81 以後）。

export const IMAGE_RULES = {
  maxSide: 1600,
  thumbSide: 320,
  qualities: [0.82, 0.76, 0.7],
  targetBytes: 350 * 1024,
  thumbQuality: 0.75,
};

/** 依長邊上限計算輸出尺寸（不放大） */
export function scaledSize(width, height, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export class ImageReadError extends Error {}

function toBlob(canvas, quality) {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('圖片轉檔失敗'))), 'image/jpeg', quality));
}

function draw(bitmap, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // PNG 透明處補白，避免轉 JPEG 變黑
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  return canvas;
}

/**
 * 讀入使用者選的檔案，回傳可存入資料庫的 DiaryImage（id 之外的欄位）。
 * 無法解碼（例如部分手機的 HEIC）時丟出 ImageReadError。
 */
export async function compressImage(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageReadError('這張照片的格式無法讀取（可能是 HEIC）。請改選 JPEG 照片，或先截圖再選。');
  }
  try {
    const size = scaledSize(bitmap.width, bitmap.height, IMAGE_RULES.maxSide);
    const canvas = draw(bitmap, size);
    let blob;
    for (const q of IMAGE_RULES.qualities) {
      blob = await toBlob(canvas, q);
      if (blob.size <= IMAGE_RULES.targetBytes) break;
    }
    const tSize = scaledSize(bitmap.width, bitmap.height, IMAGE_RULES.thumbSide);
    const thumbnail = await toBlob(draw(bitmap, tSize), IMAGE_RULES.thumbQuality);
    return { blob, thumbnail, mimeType: 'image/jpeg', width: size.width, height: size.height, size: blob.size };
  } finally {
    bitmap.close?.();
  }
}
