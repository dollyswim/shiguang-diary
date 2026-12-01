// 階段二：日記純邏輯單元測試
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { todayString, isValidDate, isBlank, sortForList, searchEntries, summary, newEntry, swapPair } from '../js/diary.js';
import { scaledSize } from '../js/image.js';

test('今天的日期以本地時間計算', () => {
  assert.equal(todayString(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('日期格式驗證', () => {
  assert.ok(isValidDate('2026-02-28'));
  assert.ok(!isValidDate('2026-02-30'));
  assert.ok(!isValidDate('2026/02/01'));
  assert.ok(!isValidDate(''));
});

test('空白日記判斷', () => {
  assert.ok(isBlank({ title: '  ', content: '\n', imageIds: [] }));
  assert.ok(!isBlank({ title: '', content: '', imageIds: ['a'] }));
  assert.ok(!isBlank({ title: '', content: '嗨', imageIds: [] }));
});

test('列表排序：日期新到舊，同日晚建立在前', () => {
  const list = [
    { id: 'a', diaryDate: '2026-11-28', createdAt: 1 },
    { id: 'b', diaryDate: '2026-11-30', createdAt: 2 },
    { id: 'c', diaryDate: '2026-11-30', createdAt: 5 },
  ];
  assert.deepEqual(sortForList(list).map((e) => e.id), ['c', 'b', 'a']);
});

test('搜尋標題與內文，多個關鍵字皆須符合、不分大小寫', () => {
  const list = [
    { id: '1', title: '銀杏', content: '公園散步 Happy' },
    { id: '2', title: '早晨', content: '紅茶與銀杏葉' },
    { id: '3', title: '晚餐', content: '咖哩' },
  ];
  assert.deepEqual(searchEntries(list, '銀杏').map((e) => e.id), ['1', '2']);
  assert.deepEqual(searchEntries(list, '銀杏 紅茶').map((e) => e.id), ['2']);
  assert.deepEqual(searchEntries(list, 'happy').map((e) => e.id), ['1']);
  assert.equal(searchEntries(list, '   ').length, 3);
});

test('摘要合併空白並截斷', () => {
  assert.equal(summary('第一行\n\n第二行'), '第一行 第二行');
  assert.equal(summary('一二三四五', 3), '一二三…');
});

test('新日記預設今天、沒有照片', () => {
  const e = newEntry(new Date(2026, 10, 30, 8).getTime(), 'x');
  assert.equal(e.diaryDate, '2026-11-30');
  assert.deepEqual(e.imageIds, []);
});

test('照片交換與縮放不放大', () => {
  assert.deepEqual(swapPair(['a', 'b']), ['b', 'a']);
  assert.deepEqual(swapPair(['a']), ['a']);
  assert.deepEqual(scaledSize(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(scaledSize(800, 600, 1600), { width: 800, height: 600 });
});
