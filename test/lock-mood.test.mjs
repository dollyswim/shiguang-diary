// 密碼鎖與心情：單元測試
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as docx from 'docx';
import { unzipSync, strFromU8 } from 'fflate';
import { createLock, verifyPin, verifyAnswer, changePin, changeQuestion, normalizeAnswer, isValidPin, lockoutSeconds } from '../js/lock-core.js';
import { moodLabel, moodEmoji, withMoodDefaults, MOODS } from '../js/mood.js';
import { buildDiaryDocument, dateLine } from '../js/export/docx-builder.js';
import { isBlank } from '../js/diary.js';
import { normalizeEntry } from '../js/backup.js';

test('密碼必須是 6 位數字', () => {
  assert.ok(isValidPin('012345'));
  assert.ok(!isValidPin('12345'));
  assert.ok(!isValidPin('12345a'));
  assert.ok(!isValidPin('1234567'));
});

test('密碼與提示答案只存雜湊，可正確驗證', async () => {
  const lock = await createLock('135790', '第一隻寵物的名字？', ' Lucky 狗 ');
  assert.ok(!JSON.stringify(lock).includes('135790'), '不存密碼原文');
  assert.ok(!JSON.stringify(lock).toLowerCase().includes('lucky'), '不存答案原文');
  assert.match(lock.pinHash, /^[0-9a-f]{64}$/);
  assert.ok(await verifyPin(lock, '135790'));
  assert.ok(!(await verifyPin(lock, '135791')));
  assert.ok(await verifyAnswer(lock, 'lucky狗'), '忽略大小寫與空白');
  assert.ok(await verifyAnswer(lock, 'ＬＵＣＫＹ 狗'), '全形也可以');
  assert.ok(!(await verifyAnswer(lock, 'lucy狗')));
  await assert.rejects(createLock('1234', '問題', '答案'));
  await assert.rejects(createLock('123456', '', '答案'));
});

test('修改密碼與提示問題', async () => {
  const lock = await createLock('111111', '問題一', '答案一');
  const l2 = await changePin(lock, '222222');
  assert.ok(await verifyPin(l2, '222222'));
  assert.ok(!(await verifyPin(l2, '111111')));
  assert.ok(await verifyAnswer(l2, '答案一'), '換密碼不影響提示答案');
  const l3 = await changeQuestion(l2, '問題二', '答案二');
  assert.equal(l3.question, '問題二');
  assert.ok(await verifyAnswer(l3, '答案二'));
  assert.ok(await verifyPin(l3, '222222'));
  assert.equal(normalizeAnswer(' A b '), 'ab');
});

test('連續輸錯的等待時間', () => {
  assert.equal(lockoutSeconds(4), 0);
  assert.equal(lockoutSeconds(5), 30);
  assert.equal(lockoutSeconds(6), 60);
  assert.equal(lockoutSeconds(20), 900);
});

test('心情文字、圖示與舊資料預設值', () => {
  assert.deepEqual(MOODS.map((m) => m.label), ['高興', '生氣', '難過', '緊張', '害怕', '自訂']);
  assert.equal(moodLabel({ mood: 'happy' }), '高興');
  assert.equal(moodEmoji({ mood: 'happy' }), '😊');
  assert.equal(moodLabel({ mood: 'custom', moodText: ' 期待 ' }), '期待');
  assert.equal(moodLabel({ mood: 'custom', moodText: '' }), '', '自訂沒填就不顯示');
  assert.equal(moodLabel({}), '');
  assert.deepEqual(withMoodDefaults({ id: 'x' }), { id: 'x', mood: '', moodText: '' });
  assert.equal(withMoodDefaults({ mood: 'weird' }).mood, '');
  const n = normalizeEntry({ id: 'a', diaryDate: '2026-01-01' });
  assert.equal(n.mood, '');
  assert.equal(n.moodText, '');
  assert.ok(!isBlank({ title: '', content: '', imageIds: [], mood: 'sad' }), '只選心情也算有內容');
});

test('Word 日期行加上心情', async () => {
  assert.equal(dateLine({ diaryDate: '2026-11-30', mood: 'sad' }), '2026年11月30日　星期一　｜　心情：難過');
  assert.equal(dateLine({ diaryDate: '2026-11-30' }), '2026年11月30日　星期一');
  const doc = buildDiaryDocument(docx, {
    entries: [{ id: 'a', diaryDate: '2026-11-30', title: 't', content: 'c', imageIds: [], mood: 'custom', moodText: '期待', createdAt: 1 }],
    images: new Map(),
  });
  const xml = strFromU8(unzipSync(new Uint8Array(await docx.Packer.toBuffer(doc)))['word/document.xml']);
  assert.ok(xml.includes('心情：期待'));
});
