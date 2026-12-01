// IndexedDB 資料層：entries（日記）、images（照片）、settings（系統設定）
// 升級原則：只新增 store、索引與欄位，在遷移中補預設值，不刪除既有資料。

export const DB_NAME = 'shiguang';
export const SCHEMA_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, SCHEMA_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      const old = ev.oldVersion;
      if (old < 1) {
        const entries = db.createObjectStore('entries', { keyPath: 'id' });
        entries.createIndex('diaryDate', 'diaryDate');
        entries.createIndex('updatedAt', 'updatedAt');
        db.createObjectStore('images', { keyPath: 'id' });
        db.createObjectStore('settings', { keyPath: 'key' });
      }
      // 之後的版本在這裡接續：if (old < 2) { ... }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 其他分頁升級資料庫時，關閉舊連線避免卡住
      db.onversionchange = () => { db.close(); dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => { dbPromise = null; reject(req.error); };
    req.onblocked = () => console.warn('資料庫升級被其他分頁卡住');
  });
  return dbPromise;
}

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('交易中止'));
});
const reqP = (req) => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

/** 讀出全部日記（列表與搜尋用；1000 篇純文字約 1MB，可一次讀入） */
export async function getAllEntries() {
  const db = await openDB();
  return reqP(db.transaction('entries').objectStore('entries').getAll());
}

export async function getEntry(id) {
  const db = await openDB();
  return reqP(db.transaction('entries').objectStore('entries').get(id));
}

export async function getImage(id) {
  const db = await openDB();
  return reqP(db.transaction('images').objectStore('images').get(id));
}

/**
 * 儲存一篇日記（單一交易）：
 * - 寫入 entry
 * - 寫入新照片 newImages
 * - 刪除不再被這篇使用的舊照片 removedImageIds
 * 交易失敗時全部不生效，原資料不受影響。
 */
export async function saveEntry(entry, { newImages = [], removedImageIds = [] } = {}) {
  const db = await openDB();
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  const images = tx.objectStore('images');
  for (const img of newImages) images.put(img);
  for (const id of removedImageIds) images.delete(id);
  tx.objectStore('entries').put(entry);
  await done(tx);
  return entry;
}

/** 刪除日記並一併刪除它的照片 */
export async function deleteEntry(id) {
  const db = await openDB();
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  const entries = tx.objectStore('entries');
  const entry = await reqP(entries.get(id));
  if (entry) {
    for (const imgId of entry.imageIds || []) tx.objectStore('images').delete(imgId);
    entries.delete(id);
  }
  await done(tx);
}

/** 清除沒有任何日記引用的照片（啟動時在背景執行，處理意外中斷留下的資料） */
export async function cleanupOrphanImages() {
  const db = await openDB();
  // 讀日記與刪照片放在同一個交易，避免和正在進行的儲存互相干擾
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  const entries = await reqP(tx.objectStore('entries').getAll());
  const used = new Set(entries.flatMap((e) => e.imageIds || []));
  const keys = await reqP(tx.objectStore('images').getAllKeys());
  let removed = 0;
  for (const k of keys) if (!used.has(k)) { tx.objectStore('images').delete(k); removed++; }
  await done(tx);
  return removed;
}

/**
 * 還原備份（單一交易，失敗時全部不生效）
 * @param {object} o
 * @param {Array} o.entries  要寫入的日記
 * @param {Array} o.images  要寫入的照片紀錄
 * @param {Array} o.deleteImageIds  被取代的日記不再使用的舊照片
 */
export async function applyRestore({ entries = [], images = [], deleteImageIds = [] }) {
  const db = await openDB();
  const tx = db.transaction(['entries', 'images'], 'readwrite');
  const imgStore = tx.objectStore('images');
  for (const id of deleteImageIds) imgStore.delete(id);
  for (const img of images) imgStore.put(img);
  for (const e of entries) tx.objectStore('entries').put(e);
  await done(tx);
}

/** 讀出所有照片的大小（預估備份容量用，不讀照片本體以外的資料也需整筆讀出） */
export async function imageSizes() {
  const db = await openDB();
  const map = new Map();
  await new Promise((resolve, reject) => {
    const req = db.transaction('images').objectStore('images').openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve();
      map.set(c.key, c.value.size || c.value.blob?.size || 0);
      c.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return map;
}

export async function getSetting(key, fallback = null) {
  const db = await openDB();
  const row = await reqP(db.transaction('settings').objectStore('settings').get(key));
  return row ? row.value : fallback;
}

export async function setSetting(key, value) {
  const db = await openDB();
  const tx = db.transaction('settings', 'readwrite');
  tx.objectStore('settings').put({ key, value });
  await done(tx);
}

/** 統計（設定頁用） */
export async function stats() {
  const db = await openDB();
  const tx = db.transaction(['entries', 'images']);
  const [entryCount, imageCount] = await Promise.all([
    reqP(tx.objectStore('entries').count()),
    reqP(tx.objectStore('images').count()),
  ]);
  return { entryCount, imageCount };
}
