// 照片尺寸計算：內頁照片「等比例縮放、不裁切」，封面照片「填滿相框、置中裁切」。
import { CONTENT, PHOTO } from './layout.js';

/** 單張照片：在最大寬高內等比例縮放，不放大超過原尺寸對應的大小。回傳 mm。 */
export function fitSingle(img, maxW = PHOTO.singleMaxWidthMm, maxH = PHOTO.singleMaxHeightMm) {
  const ratio = img.width / img.height;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { widthMm: w, heightMm: h };
}

/**
 * 雙張照片並排：兩張使用相同高度（視覺一致），寬度依各自比例，
 * 總寬不超過內容寬度扣掉間距，高度不超過上限。
 */
export function fitPair(a, b, totalW = CONTENT.widthMm, gap = PHOTO.pairGapMm, maxH = PHOTO.pairMaxHeightMm) {
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  const h = Math.min(maxH, (totalW - gap) / (ra + rb));
  return [
    { widthMm: h * ra, heightMm: h },
    { widthMm: h * rb, heightMm: h },
  ];
}

/**
 * 封面裁切：讓照片填滿 boxW × boxH 的相框，回傳每邊裁掉的百分比（0～100）。
 * 直向多出的部分上方少裁一點（保留人物臉部的機率較高）。
 */
export function coverCrop(img, boxW, boxH) {
  const imgRatio = img.width / img.height;
  const boxRatio = boxW / boxH;
  const crop = { left: 0, right: 0, top: 0, bottom: 0 };
  if (imgRatio > boxRatio) {
    const excess = (1 - boxRatio / imgRatio) * 100;
    crop.left = excess / 2;
    crop.right = excess / 2;
  } else if (imgRatio < boxRatio) {
    const excess = (1 - imgRatio / boxRatio) * 100;
    crop.top = excess * 0.4;
    crop.bottom = excess * 0.6;
  }
  return crop;
}
