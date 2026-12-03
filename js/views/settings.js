// 設定頁：統計、備份（全部／依年份）、還原、資料保存說明、版本
import { h, ICONS, toast, confirmDialog } from '../ui.js';
import { stats, getAllEntries, getImage, getSetting, setSetting, applyRestore, imageSizes, SCHEMA_VERSION } from '../db.js';
import { APP_VERSION } from '../version.js';
import { buildBackup, readBackup, planRestore, normalizeEntry, backupFileName, entryYears, estimateBackupBytes, BackupError } from '../backup.js';
import { downloadBlob, canShareFile, shareFile } from '../export/export-file.js';
import { loadScript } from '../vendor-loader.js';
import { createLock, changePin, changeQuestion, PIN_LENGTH } from '../lock-core.js';
import { askNewPin, askQuestion, confirmCurrentPin } from '../lock-ui.js';

const fmtSize = (b) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtTime = (iso) => {
  const d = new Date(iso);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const getJSZip = async () => { await loadScript('vendor/jszip.min.js'); return window.JSZip; };
const BIG_BACKUP = 300 * 1024 * 1024;

export async function renderSettings(root) {
  const { entryCount, imageCount } = await stats();
  let usage = '無法取得';
  try {
    const est = await navigator.storage?.estimate?.();
    if (est?.usage != null) usage = fmtSize(est.usage);
  } catch { /* 部分瀏覽器不支援 */ }
  let persisted = false;
  try { persisted = (await navigator.storage?.persisted?.()) || false; } catch { /* 略過 */ }
  const lastBackupAt = await getSetting('lastBackupAt');
  const entries = await getAllEntries();
  const sizes = await imageSizes();
  const years = entryYears(entries);

  const row = (label, value) => h('div', { class: 'stat-row' }, h('span', {}, label), h('strong', {}, value));

  // ── 備份 ──
  const statusEl = h('p', { class: 'progress', role: 'status', hidden: true });
  const resultEl = h('div', { hidden: true });
  const yearSelect = h('select', { class: 'select', 'aria-label': '備份年份' }, ...years.map((y) => h('option', { value: y }, `${y} 年`)));
  const allEst = estimateBackupBytes(entries, sizes);
  const yearEstEl = h('small', { class: 'hint' });
  const updateYearEst = () => {
    const list = entries.filter((e) => e.diaryDate.startsWith(yearSelect.value));
    yearEstEl.textContent = `${list.length} 篇，約 ${fmtSize(estimateBackupBytes(list, sizes))}`;
  };
  yearSelect.addEventListener('change', updateYearEst);
  if (years.length) updateYearEst();

  const busy = (on, text = '') => {
    root.querySelectorAll('.backup-btn').forEach((b) => { b.disabled = on; });
    statusEl.hidden = !on;
    statusEl.textContent = text;
  };

  async function doBackup(year = null) {
    const list = year ? entries.filter((e) => e.diaryDate.startsWith(year)) : entries;
    if (!list.length) { toast('沒有可以備份的日記。'); return; }
    resultEl.hidden = true;
    busy(true, '準備中…');
    try {
      const JSZip = await getJSZip();
      const { blob, entryCount: n, imageCount: m } = await buildBackup(JSZip, {
        entries: list, getImage, meta: { schemaVersion: SCHEMA_VERSION, appVersion: APP_VERSION, scope: year || 'all' },
        onProgress: (d, t) => { statusEl.textContent = `打包照片 ${d}/${t}…`; },
      });
      const name = backupFileName(new Date(), year);
      const now = new Date().toISOString();
      await setSetting('lastBackupAt', now);
      lastEl.textContent = fmtTime(now);
      remindEl.hidden = true;
      busy(false);
      const share = canShareFile(blob, name);
      resultEl.replaceChildren(
        h('p', { class: 'file-name' }, `✓ ${name}`),
        h('p', { class: 'hint', style: 'margin-top:0' }, `${n} 篇日記、${m} 張照片，${fmtSize(blob.size)}。請存到雲端硬碟或電腦，換手機時才能還原。`),
        h('div', { class: 'editor-actions' },
          h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: () => { downloadBlob(blob, name); toast(`已下載：${name}`); } }, '下載備份檔'),
          share ? h('button', { type: 'button', class: 'btn btn-soft btn-block', onclick: async () => { try { await shareFile(blob, name); } catch { toast('無法分享，請改用下載。'); } } }, '分享（存到雲端硬碟…）') : null));
      resultEl.hidden = false;
      window.__lastBackup = { name, size: blob.size, entryCount: n, imageCount: m }; // 給自動化測試使用
    } catch (e) {
      console.error(e);
      busy(false);
      toast('備份失敗。資料量很大時，請改用「依年份備份」。', 6000);
    }
  }

  // ── 還原 ──
  const restoreInput = h('input', { type: 'file', accept: '.zip,application/zip', class: 'visually-hidden', 'aria-label': '選擇備份檔', tabindex: '-1' });
  const restoreResult = h('div', { class: 'restore-result', role: 'status' });
  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files[0];
    restoreInput.value = '';
    if (!file) return;
    restoreResult.textContent = '檢查備份檔中…';
    busy(true, '');
    try {
      const JSZip = await getJSZip();
      const backup = await readBackup(JSZip, file);
      const current = await getAllEntries();
      const plan = planRestore(current, backup.entries);
      busy(false);
      const toWrite = [...plan.add, ...plan.replace.map((r) => r.incoming)];
      const lines = [
        `備份檔有 ${backup.entries.length} 篇日記、${backup.images.size} 張照片（${fmtTime(backup.manifest.createdAt)} 建立）。`,
        `・新增 ${plan.add.length} 篇`,
        plan.replace.length ? `・以備份中較新的版本取代 ${plan.replace.length} 篇` : '',
        plan.keep.length ? `・手機上較新的 ${plan.keep.length} 篇保留不動` : '',
        plan.unchanged ? `・相同的 ${plan.unchanged} 篇略過` : '',
      ].filter(Boolean);
      if (!toWrite.length) { restoreResult.textContent = `${lines.join('\n')}\n沒有需要還原的內容。`; return; }
      if (!(await confirmDialog(`${lines.join('\n')}\n\n要開始還原嗎？`, '開始還原'))) { restoreResult.textContent = '已取消還原。'; return; }

      busy(true, '還原中…');
      const images = [];
      const neededIds = [...new Set(toWrite.flatMap((e) => e.imageIds || []))];
      let i = 0;
      for (const id of neededIds) {
        const { meta, zipFile, zipThumb } = backup.images.get(id);
        const type = meta.mimeType || 'image/jpeg';
        const blob = new Blob([await zipFile.async('uint8array')], { type });
        const thumbnail = zipThumb ? new Blob([await zipThumb.async('uint8array')], { type: 'image/jpeg' }) : blob;
        images.push({ id, blob, thumbnail, mimeType: type, width: meta.width, height: meta.height, size: blob.size, createdAt: meta.createdAt || Date.now() });
        statusEl.textContent = `讀取照片 ${++i}/${neededIds.length}…`;
      }
      const deleteImageIds = plan.replace.flatMap(({ incoming, existing }) => (existing.imageIds || []).filter((id) => !(incoming.imageIds || []).includes(id)));
      await applyRestore({ entries: toWrite.map(normalizeEntry), images, deleteImageIds });
      busy(false);
      const conflicts = plan.replace.length + plan.keep.length;
      restoreResult.textContent = `✓ 還原完成：匯入 ${toWrite.length} 篇日記、${images.length} 張照片。${conflicts ? `\n有 ${conflicts} 篇與手機上的日記重複，已保留較新的版本。` : ''}`;
      window.__lastRestore = { entries: toWrite.length, images: images.length, conflicts };
      const s = await stats();
      countEls.entries.textContent = `${s.entryCount} 篇`;
      countEls.images.textContent = `${s.imageCount} 張`;
    } catch (e) {
      console.error(e);
      busy(false);
      restoreResult.textContent = e instanceof BackupError
        ? `無法還原：${e.message}\n現有的日記沒有任何改變。`
        : '還原失敗，現有的日記沒有任何改變。請確認備份檔完整後再試一次。';
    }
  });

  const lastEl = h('strong', {}, lastBackupAt ? fmtTime(lastBackupAt) : '尚未備份');
  const countEls = { entries: h('strong', {}, `${entryCount} 篇`), images: h('strong', {}, `${imageCount} 張`) };
  const needBackup = entryCount > 0 && (!lastBackupAt || Date.now() - new Date(lastBackupAt).getTime() > 30 * 86400000);
  const remindEl = h('div', { class: 'warn', hidden: !needBackup }, lastBackupAt ? '已經超過 30 天沒有備份，建議現在備份一次。' : '還沒有備份過，建議現在備份一次。');

  root.replaceChildren(
    h('div', { class: 'editor-bar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': '返回', html: ICONS.back }),
      h('strong', { style: 'color:var(--title);font-size:18px' }, '設定'),
      h('span', { style: 'width:44px' })),
    h('section', { class: 'card' },
      h('h2', {}, '我的日記'),
      h('div', { class: 'stat-row' }, h('span', {}, '日記總篇數'), countEls.entries),
      h('div', { class: 'stat-row' }, h('span', {}, '照片總張數'), countEls.images),
      row('預估使用容量', usage),
      row('持久化儲存', persisted ? '已啟用' : '尚未啟用')),
    await lockCard(root),
    h('section', { class: 'card backup-card' },
      h('h2', {}, '備份'),
      h('div', { class: 'stat-row' }, h('span', {}, '上次備份'), lastEl),
      remindEl,
      h('div', { class: 'editor-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-block backup-btn', disabled: !entryCount, onclick: () => doBackup() }, `備份全部日記（約 ${fmtSize(allEst)}）`),
        allEst > BIG_BACKUP ? h('div', { class: 'warn' }, '資料量很大，手機可能記憶體不足。建議改用下方的依年份備份。') : null,
        years.length ? h('div', { class: 'year-row' }, yearSelect, h('button', { type: 'button', class: 'btn btn-soft backup-btn', onclick: () => doBackup(yearSelect.value) }, '依年份備份')) : null,
        years.length ? yearEstEl : null),
      statusEl,
      resultEl),
    h('section', { class: 'card' },
      h('h2', {}, '還原'),
      h('p', { class: 'hint', style: 'margin:0 0 10px' }, '選擇之前備份的 ZIP 檔。已存在的日記會保留較新的版本，不會重複；還原失敗時，現有資料不會改變。'),
      h('button', { type: 'button', class: 'btn btn-ghost btn-block backup-btn', onclick: () => restoreInput.click() }, '選擇備份檔還原'),
      restoreInput,
      restoreResult),
    h('section', { class: 'card' },
      h('h2', {}, '資料保存說明'),
      h('p', { style: 'margin:0;font-size:14px;line-height:1.8' },
        '日記只儲存在這台裝置上。清除瀏覽器資料、移除網站資料或更換手機，都可能讓日記遺失。請定期備份，並把備份檔存到雲端硬碟或電腦。')),
    h('section', { class: 'card' },
      h('h2', {}, '關於'),
      row('App 版本', APP_VERSION)),
  );
  return null;
}

// ── 密碼鎖設定 ──
async function lockCard(root) {
  const lock = await getSetting('lock');
  const on = !!lock?.enabled;
  const rerender = () => renderSettings(root);
  const btn = (label, cls, onclick) => h('button', { type: 'button', class: `btn ${cls} btn-block lock-btn`, onclick }, label);

  async function enable() {
    const pin = await askNewPin('設定密碼');
    if (!pin) return;
    const qa = await askQuestion();
    if (!qa) { toast('已取消，密碼鎖沒有開啟。'); return; }
    await setSetting('lock', await createLock(pin, qa.question, qa.answer));
    toast('已開啟密碼鎖');
    rerender();
  }
  async function editPin() {
    if (!(await confirmCurrentPin(lock, '修改密碼'))) return;
    const pin = await askNewPin('設定新密碼');
    if (!pin) return;
    await setSetting('lock', await changePin(lock, pin));
    toast('已修改密碼');
  }
  async function editQuestion() {
    if (!(await confirmCurrentPin(lock, '修改提示問題'))) return;
    const qa = await askQuestion(lock.question);
    if (!qa) return;
    await setSetting('lock', await changeQuestion(lock, qa.question, qa.answer));
    toast('已修改提示問題');
    rerender();
  }
  async function disable() {
    if (!(await confirmCurrentPin(lock, '關閉密碼鎖'))) return;
    if (!(await confirmDialog('關閉後，打開 App 不需要密碼，任何拿到手機的人都能看到日記。確定要關閉嗎？', '關閉', { danger: true }))) return;
    await setSetting('lock', { enabled: false });
    toast('已關閉密碼鎖');
    rerender();
  }

  return h('section', { class: 'card' },
    h('h2', {}, '密碼鎖'),
    h('div', { class: 'stat-row' }, h('span', {}, '狀態'), h('strong', { class: 'lock-status' }, on ? '已開啟' : '未開啟')),
    on ? h('div', { class: 'stat-row' }, h('span', {}, '提示問題'), h('strong', {}, lock.question)) : null,
    h('p', { class: 'hint', style: 'margin:6px 0 10px' }, on
      ? '每次打開 App，或離開超過 1 分鐘再回來，都要輸入密碼。'
      : `開啟後，打開 App 要先輸入 ${PIN_LENGTH} 位數字密碼，否則只會看到空白畫面。`),
    h('div', { class: 'editor-actions' },
      ...(on
        ? [btn('修改密碼', 'btn-soft', editPin), btn('修改提示問題', 'btn-ghost', editQuestion), btn('關閉密碼鎖', 'btn-ghost', disable)]
        : [btn('開啟密碼鎖', 'btn-primary', enable)])),
    h('p', { class: 'hint', style: 'margin-top:10px' }, '密碼鎖會擋住畫面，但日記不會加密；匯出的 Word 與備份檔也沒有密碼，請妥善保管。'));
}
