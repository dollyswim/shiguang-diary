// 階段四：備份與還原單元測試（使用 npm 的 jszip）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { buildBackup, readBackup, planRestore, backupFileName, entryYears, estimateBackupBytes, normalizeEntry, BackupError } from '../js/backup.js';

const img = (n) => ({ blob: new Uint8Array(n).fill(7), thumbnail: new Uint8Array(10).fill(1), mimeType: 'image/jpeg', width: 100, height: 80, createdAt: 1 });
const IMAGES = new Map([['i1', img(1000)], ['i2', img(2000)]]);
const ENTRIES = [
  { id: 'a', diaryDate: '2025-12-31', title: '跨年', content: '再見 2025', imageIds: ['i1'], createdAt: 1, updatedAt: 10 },
  { id: 'b', diaryDate: '2026-01-01', title: '', content: '新年快樂', imageIds: ['i2'], createdAt: 2, updatedAt: 20 },
  { id: 'c', diaryDate: '2026-03-01', title: '春天', content: '', imageIds: [], createdAt: 3, updatedAt: 30 },
];
const meta = { schemaVersion: 1, appVersion: '0.4.0' };
const make = (entries = ENTRIES) => buildBackup(JSZip, { entries, getImage: async (id) => IMAGES.get(id), meta, type: 'uint8array' });

test('檔名、年份與容量預估', () => {
  assert.equal(backupFileName(new Date(2026, 11, 1, 9, 5)), '拾光日記_備份_20261201_0905.zip');
  assert.equal(backupFileName(new Date(2026, 11, 1, 9, 5), '2025'), '拾光日記_備份_2025年_20261201_0905.zip');
  assert.deepEqual(entryYears(ENTRIES), ['2026', '2025']);
  const est = estimateBackupBytes(ENTRIES, new Map([['i1', 1000], ['i2', 2000]]));
  assert.ok(est > 3000 && est < 100000);
});

test('備份後可完整讀回：日記、照片、縮圖、資訊', async () => {
  const { blob, entryCount, imageCount } = await make();
  assert.equal(entryCount, 3);
  assert.equal(imageCount, 2);
  const zip = await JSZip.loadAsync(blob);
  assert.equal(zip.file('images/i1.jpg')._data.compression.magic, '\x00\x00', '照片不壓縮（STORE）');
  const back = await readBackup(JSZip, blob);
  assert.deepEqual(back.entries, ENTRIES);
  assert.equal(back.manifest.app, '拾光日記');
  assert.equal(back.manifest.entryCount, 3);
  assert.match(back.manifest.entriesSha256, /^[0-9a-f]{64}$/);
  const data = await back.images.get('i2').zipFile.async('uint8array');
  assert.equal(data.length, 2000);
  assert.equal((await back.images.get('i1').zipThumb.async('uint8array')).length, 10);
});

test('依年份備份只含該年日記與照片', async () => {
  const y2026 = ENTRIES.filter((e) => e.diaryDate.startsWith('2026'));
  const back = await readBackup(JSZip, (await make(y2026)).blob);
  assert.deepEqual(back.entries.map((e) => e.id), ['b', 'c']);
  assert.deepEqual([...back.images.keys()], ['i2']);
});

test('無效或損壞的備份會被拒絕', async () => {
  const reject = (p, re) => assert.rejects(p, (e) => e instanceof BackupError && re.test(e.message));
  await reject(readBackup(JSZip, new Uint8Array([1, 2, 3])), /不是有效的 ZIP/);
  const other = new JSZip(); other.file('hello.txt', 'hi');
  await reject(readBackup(JSZip, await other.generateAsync({ type: 'uint8array' })), /缺少 manifest/);

  const good = await JSZip.loadAsync((await make()).blob);
  const tamper = async (fn) => { const z = await JSZip.loadAsync(await good.generateAsync({ type: 'uint8array' })); await fn(z); return z.generateAsync({ type: 'uint8array' }); };
  await reject(readBackup(JSZip, await tamper(async (z) => z.file('entries.json', '[]'))), /檢查碼不符/);
  await reject(readBackup(JSZip, await tamper(async (z) => z.remove('images/i1.jpg'))), /缺少照片/);
  await reject(readBackup(JSZip, await tamper(async (z) => {
    const m = JSON.parse(await z.file('manifest.json').async('string')); m.app = '別的 App'; z.file('manifest.json', JSON.stringify(m));
  })), /不是拾光日記/);
  await reject(readBackup(JSZip, await tamper(async (z) => {
    const m = JSON.parse(await z.file('manifest.json').async('string')); m.format = 99; z.file('manifest.json', JSON.stringify(m));
  })), /較新版本/);
});

test('還原計畫：新增、較新取代、較舊保留現有', () => {
  const existing = [
    { ...ENTRIES[0], updatedAt: 5 },   // 備份較新 → 取代
    { ...ENTRIES[1], updatedAt: 99 },  // 手機較新 → 保留
    { ...ENTRIES[2] },                 // 相同 → 不變
  ];
  const incoming = [...ENTRIES, { id: 'd', diaryDate: '2026-04-01', title: '新的', content: '', imageIds: [], createdAt: 4, updatedAt: 40 }];
  const plan = planRestore(existing, incoming);
  assert.deepEqual(plan.add.map((e) => e.id), ['d']);
  assert.deepEqual(plan.replace.map((r) => r.incoming.id), ['a']);
  assert.deepEqual(plan.keep.map((e) => e.id), ['b']);
  assert.equal(plan.unchanged, 1);
});

test('補齊舊版備份缺少的欄位', () => {
  const e = normalizeEntry({ id: 'x', diaryDate: '2026-01-01' });
  assert.equal(e.title, '');
  assert.deepEqual(e.imageIds, []);
  assert.ok(e.createdAt > 0 && e.updatedAt > 0);
});
