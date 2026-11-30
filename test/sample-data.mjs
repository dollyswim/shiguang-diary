// 測試用日記資料與照片（Node 端讀取 test/fixtures 的 JPEG）
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/** 讀出 JPEG 的寬高（解析 SOF 標記） */
export function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error('不是有效的 JPEG');
}

export function loadImage(name) {
  const data = readFileSync(path.join(dir, `${name}.jpg`));
  return { data: new Uint8Array(data), ...jpegSize(data), type: 'jpg' };
}

export function loadImages() {
  const m = new Map();
  for (const n of ['landscape', 'portrait', 'square', 'wide']) m.set(n, loadImage(n));
  return m;
}

export { ENTRIES, COVER_PHOTO_SETS } from '../js/dev/sample-entries.js';
