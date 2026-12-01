// 階段四：PWA 設定檢查（版本一致、快取清單完整、manifest 正確）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { APP_VERSION } from '../js/version.js';

const root = path.resolve(import.meta.dirname, '..');
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
const shell = [...sw.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);
const walk = (dir) => readdirSync(path.join(root, dir)).flatMap((f) => {
  const rel = `${dir}/${f}`;
  return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
});

test('Service Worker 版本與 APP_VERSION 一致', () => {
  assert.match(sw, new RegExp(`const VERSION = '${APP_VERSION.replaceAll('.', '\\.')}'`));
});

test('SHELL 包含所有 App 檔案，且每個檔案都存在', () => {
  const needed = [...walk('js').filter((f) => !f.startsWith('js/dev/')), ...walk('css'), ...walk('vendor'), ...walk('icons').filter((f) => f.endsWith('.png')), 'index.html', 'manifest.webmanifest'];
  for (const f of needed) assert.ok(shell.includes(f), `SHELL 缺少 ${f}`);
  for (const f of shell.filter(Boolean)) assert.ok(existsSync(path.join(root, f)), `SHELL 列了不存在的 ${f}`);
});

test('manifest 可安裝：名稱、啟動網址、standalone、192 與 512 圖示', () => {
  const m = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, '拾光日記');
  assert.equal(m.display, 'standalone');
  assert.ok(m.start_url.startsWith('./'), '相對路徑，部署到子目錄也能用');
  for (const size of ['192x192', '512x512']) assert.ok(m.icons.some((i) => i.sizes === size && existsSync(path.join(root, i.src))));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
});
