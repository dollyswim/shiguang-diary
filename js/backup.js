// 備份與還原（ZIP）：純邏輯，傳入 JSZip 建構子，方便在 Node 單元測試。
//
// 備份檔結構：
//   manifest.json  { app, format, schemaVersion, appVersion, createdAt, scope, entryCount, imageCount, entriesSha256 }
//   entries.json   DiaryEntry 陣列
//   images.json    照片資料（不含檔案）：{ id, mimeType, width, height, size, createdAt, file, thumb }
//   images/<id>.jpg、thumbs/<id>.jpg
// 照片已經是 JPEG，打包時不再壓縮（STORE），減少耗時與記憶體。

export const BACKUP_APP = '拾光日記';
export const BACKUP_FORMAT = 1;

export class BackupError extends Error {}

const pad = (n) => String(n).padStart(2, '0');

/** 備份檔名：拾光日記_備份_YYYYMMDD_HHmm.zip（依年份備份時加上年份） */
export function backupFileName(now = new Date(), year = null) {
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
  return year ? `拾光日記_備份_${year}年_${stamp}.zip` : `拾光日記_備份_${stamp}.zip`;
}

/** 日記中出現的年份（新到舊） */
export function entryYears(entries) {
  return [...new Set(entries.map((e) => e.diaryDate.slice(0, 4)))].sort().reverse();
}

/** 預估備份大小（bytes）：照片＋縮圖＋文字 */
export function estimateBackupBytes(entries, imageSizes) {
  const ids = new Set(entries.flatMap((e) => e.imageIds || []));
  let bytes = 2048 + JSON.stringify(entries).length * 3;
  for (const id of ids) bytes += (imageSizes.get(id) || 0) + 20 * 1024;
  return bytes;
}

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 建立備份 ZIP。
 * @param JSZip  JSZip 建構子
 * @param {object} o
 * @param {Array} o.entries
 * @param {(id) => Promise<object>} o.getImage  取得照片紀錄（含 blob、thumbnail）
 * @param {object} o.meta  { schemaVersion, appVersion, scope }
 * @param {(done, total) => void} o.onProgress
 * @param {string} o.type  輸出格式（瀏覽器用 blob；Node 測試用 uint8array）
 * @returns {Promise<{ blob: Blob, entryCount: number, imageCount: number }>}
 */
export async function buildBackup(JSZip, { entries, getImage, meta, onProgress = () => {}, type = 'blob' }) {
  const zip = new JSZip();
  const ids = [...new Set(entries.flatMap((e) => e.imageIds || []))];
  const images = [];
  let done = 0;
  for (const id of ids) {
    const rec = await getImage(id);
    onProgress(++done, ids.length);
    if (!rec) continue; // 照片遺失時略過，還原時會檢查
    const file = `images/${id}.jpg`;
    const thumb = rec.thumbnail ? `thumbs/${id}.jpg` : null;
    zip.file(file, rec.blob);
    if (thumb) zip.file(thumb, rec.thumbnail);
    images.push({ id, mimeType: rec.mimeType || 'image/jpeg', width: rec.width, height: rec.height, size: rec.blob.size ?? rec.blob.byteLength, createdAt: rec.createdAt || 0, file, thumb });
  }
  const entriesJson = JSON.stringify(entries);
  zip.file('entries.json', entriesJson);
  zip.file('images.json', JSON.stringify(images));
  zip.file('manifest.json', JSON.stringify({
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    schemaVersion: meta.schemaVersion,
    appVersion: meta.appVersion,
    createdAt: new Date().toISOString(),
    scope: meta.scope || 'all',
    entryCount: entries.length,
    imageCount: images.length,
    entriesSha256: await sha256Hex(entriesJson),
  }, null, 2));
  const blob = await zip.generateAsync({ type, compression: 'STORE', mimeType: 'application/zip' });
  return { blob, entryCount: entries.length, imageCount: images.length };
}

const isStr = (v) => typeof v === 'string';
const isEntry = (e) => e && isStr(e.id) && isStr(e.diaryDate) && /^\d{4}-\d{2}-\d{2}$/.test(e.diaryDate)
  && typeof (e.title ?? '') === 'string' && typeof (e.content ?? '') === 'string'
  && Array.isArray(e.imageIds ?? []) && (e.imageIds ?? []).length <= 2 && (e.imageIds ?? []).every(isStr)
  && typeof (e.mood ?? '') === 'string' && typeof (e.moodText ?? '') === 'string';

/**
 * 讀取並驗證備份檔。任何一項不符就丟出 BackupError，不會動到現有資料。
 * @returns {Promise<{ manifest, entries, images: Map<id, { meta, zipFile, zipThumb }> }>}
 */
export async function readBackup(JSZip, file) {
  let zip;
  try { zip = await JSZip.loadAsync(file); } catch { throw new BackupError('這不是有效的 ZIP 檔。'); }
  const text = async (name) => {
    const f = zip.file(name);
    if (!f) throw new BackupError(`備份檔缺少 ${name}，可能不是拾光日記的備份。`);
    return f.async('string');
  };
  let manifest, entries, imageList;
  try {
    manifest = JSON.parse(await text('manifest.json'));
  } catch (e) { throw e instanceof BackupError ? e : new BackupError('備份資訊（manifest.json）格式錯誤。'); }
  if (manifest.app !== BACKUP_APP) throw new BackupError('這不是拾光日記的備份檔。');
  if (manifest.format > BACKUP_FORMAT) throw new BackupError('這份備份來自較新版本的 App，請先更新 App 再還原。');
  const entriesJson = await text('entries.json');
  if (manifest.entriesSha256 && manifest.entriesSha256 !== (await sha256Hex(entriesJson))) throw new BackupError('日記資料檢查碼不符，備份檔可能已損壞。');
  try {
    entries = JSON.parse(entriesJson);
    imageList = JSON.parse(await text('images.json'));
  } catch (e) { throw e instanceof BackupError ? e : new BackupError('日記或照片資料格式錯誤。'); }
  if (!Array.isArray(entries) || !entries.every(isEntry)) throw new BackupError('日記資料格式錯誤。');
  if (!Array.isArray(imageList)) throw new BackupError('照片資料格式錯誤。');
  if (manifest.entryCount !== entries.length) throw new BackupError('日記篇數與備份資訊不符，備份檔可能不完整。');
  const images = new Map();
  for (const m of imageList) {
    const zf = zip.file(m.file || '');
    if (!m || !isStr(m.id) || !zf) throw new BackupError('備份檔缺少照片檔案，可能不完整。');
    images.set(m.id, { meta: m, zipFile: zf, zipThumb: m.thumb ? zip.file(m.thumb) : null });
  }
  for (const e of entries) {
    for (const id of e.imageIds || []) if (!images.has(id)) throw new BackupError(`日記「${e.title || e.diaryDate}」的照片不在備份檔中。`);
  }
  return { manifest, entries, images };
}

/**
 * 比對備份與現有資料，決定要寫入哪些日記。
 * 規則：沒有的新增；同一篇（同 id）保留 updatedAt 較新的版本。
 * @returns {{ add: Array, replace: Array<{ incoming, existing }>, keep: Array, unchanged: number }}
 */
export function planRestore(existingEntries, incomingEntries) {
  const byId = new Map(existingEntries.map((e) => [e.id, e]));
  const plan = { add: [], replace: [], keep: [], unchanged: 0 };
  for (const inc of incomingEntries) {
    const ex = byId.get(inc.id);
    if (!ex) plan.add.push(inc);
    else if ((inc.updatedAt || 0) > (ex.updatedAt || 0)) plan.replace.push({ incoming: inc, existing: ex });
    else if ((inc.updatedAt || 0) < (ex.updatedAt || 0)) plan.keep.push(inc);
    else plan.unchanged++;
  }
  return plan;
}

/** 補齊日記欄位預設值（舊版備份可能缺欄位） */
export function normalizeEntry(e) {
  const now = Date.now();
  return {
    id: e.id,
    diaryDate: e.diaryDate,
    title: e.title ?? '',
    content: e.content ?? '',
    imageIds: [...(e.imageIds ?? [])],
    mood: e.mood ?? '',
    moodText: e.moodText ?? '',
    createdAt: e.createdAt ?? now,
    updatedAt: e.updatedAt ?? now,
  };
}
