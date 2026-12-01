// 日記編輯頁：日期、標題、內文、0～2 張照片，自動儲存
import { h, ICONS, toast, confirmDialog } from '../ui.js';
import { getEntry, getImage, saveEntry, deleteEntry } from '../db.js';
import { newEntry, isBlank, isValidDate, swapPair, MAX_PHOTOS } from '../diary.js';
import { compressImage, ImageReadError } from '../image.js';
import { formatDiaryDate } from '../export/naming.js';
import { releaseThumb } from './home.js';

const AUTOSAVE_MS = 800;
let persistAsked = false;

export async function renderEditor(root, { id } = {}) {
  // ── 狀態 ──
  let isNew = true;
  let draft = newEntry();
  if (id) {
    const found = await getEntry(id);
    if (!found) {
      root.replaceChildren(h('p', { class: 'empty' }, '找不到這篇日記，可能已經刪除。'), h('a', { class: 'btn btn-ghost btn-block', href: '#/' }, '回到首頁'));
      return null;
    }
    draft = { ...found };
    isNew = false;
  }
  let persistedImageIds = [...(draft.imageIds || [])];
  // photos：{ id, url, pending }，pending 為尚未寫入資料庫的照片資料
  const photos = [];
  for (const imgId of persistedImageIds) {
    const rec = await getImage(imgId);
    if (rec) photos.push({ id: imgId, url: URL.createObjectURL(rec.blob), pending: null });
  }
  let dirty = false;
  let deleted = false;
  let timer = null;
  let chain = Promise.resolve();

  // ── 畫面 ──
  const statusEl = h('div', { class: 'save-status', role: 'status' });
  const setStatus = (text, error = false) => { statusEl.textContent = text; statusEl.classList.toggle('error', error); };

  const weekdayEl = h('span');
  const updateWeekday = () => { weekdayEl.textContent = formatDiaryDate(draft.diaryDate).split('　')[1] || ''; };
  const dateInput = h('input', {
    type: 'date', value: draft.diaryDate, 'aria-label': '日記日期', required: true,
    onchange: () => {
      if (isValidDate(dateInput.value)) { draft.diaryDate = dateInput.value; updateWeekday(); changed(); }
      else dateInput.value = draft.diaryDate;
    },
  });
  updateWeekday();

  const titleInput = h('input', {
    class: 'title-input', type: 'text', placeholder: '標題（選填）', value: draft.title, maxlength: 100, 'aria-label': '標題',
    oninput: () => { draft.title = titleInput.value; changed(); },
  });
  const contentInput = h('textarea', {
    class: 'content-input', placeholder: '今天，有什麼想留下的片刻？', 'aria-label': '內文',
    oninput: () => { draft.content = contentInput.value; grow(); changed(); },
  });
  contentInput.value = draft.content || '';
  const grow = () => { contentInput.style.height = 'auto'; contentInput.style.height = `${contentInput.scrollHeight}px`; };

  const fileInput = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'visually-hidden', 'aria-hidden': 'true', tabindex: '-1' });
  let replaceIndex = -1;
  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (!files.length) return;
    const target = replaceIndex;
    replaceIndex = -1;
    const room = target >= 0 ? 1 : MAX_PHOTOS - photos.length;
    if (target < 0 && files.length > room) toast(`每篇最多 ${MAX_PHOTOS} 張照片，只加入前 ${room} 張。`);
    setStatus('照片處理中…');
    for (const file of files.slice(0, Math.max(0, room))) {
      try {
        const rec = await compressImage(file);
        const photo = { id: crypto.randomUUID(), url: URL.createObjectURL(rec.blob), pending: { ...rec, createdAt: Date.now() } };
        if (target >= 0 && photos[target]) {
          URL.revokeObjectURL(photos[target].url);
          photos[target] = photo;
        } else if (photos.length < MAX_PHOTOS) {
          photos.push(photo);
        }
      } catch (e) {
        toast(e instanceof ImageReadError ? e.message : '照片處理失敗，請換一張試試。', 5000);
      }
    }
    setStatus('');
    renderPhotos();
    changed();
  });

  const photoSection = h('section', { class: 'photos', 'aria-label': '照片' });
  const renderPhotos = () => {
    const grid = h('div', { class: 'photo-grid' });
    photos.forEach((p, i) => {
      grid.append(h('figure', { class: 'polaroid', style: 'margin:0' },
        h('img', { src: p.url, alt: `第 ${i + 1} 張照片` }),
        h('div', { class: 'photo-actions' },
          h('button', { type: 'button', class: 'btn btn-soft btn-small', onclick: () => { replaceIndex = i; fileInput.multiple = false; fileInput.click(); } }, '替換'),
          h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => removePhoto(i) }, '刪除'))));
    });
    if (photos.length < MAX_PHOTOS) {
      grid.append(h('button', { type: 'button', class: 'add-photo', onclick: () => { replaceIndex = -1; fileInput.multiple = true; fileInput.click(); } },
        h('strong', {}, '＋'), `新增照片（${photos.length}/${MAX_PHOTOS}）`));
    }
    photoSection.replaceChildren(grid);
    if (photos.length === 2) {
      photoSection.append(h('div', { class: 'swap-row' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => { const s = swapPair(photos); photos.splice(0, 2, ...s); renderPhotos(); changed(); } }, '⇄ 交換順序')));
    }
  };
  const removePhoto = async (i) => {
    if (!(await confirmDialog('要移除這張照片嗎？'))) return;
    const [p] = photos.splice(i, 1);
    if (p) URL.revokeObjectURL(p.url);
    renderPhotos();
    changed();
  };
  renderPhotos();

  root.replaceChildren(
    h('div', { class: 'editor' },
      h('div', { class: 'editor-bar' },
        h('a', { class: 'icon-btn', href: '#/', 'aria-label': '返回', html: ICONS.back }),
        statusEl),
      h('article', { class: 'paper' },
        h('div', { class: 'date-row' }, dateInput, weekdayEl),
        titleInput,
        contentInput,
        photoSection,
        fileInput),
      h('div', { class: 'editor-actions' },
        h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: exportWord }, '匯出 Word'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-block', onclick: removeEntry }, '刪除這篇日記')),
      h('p', { class: 'hint' }, '內容會自動儲存在這台裝置上。')));
  requestAnimationFrame(grow);
  if (isNew) titleInput.focus({ preventScroll: true });

  // ── 自動儲存 ──
  function changed() {
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(save, AUTOSAVE_MS);
  }

  async function doSave() {
    clearTimeout(timer);
    if (!dirty || deleted) return;
    const imageIds = photos.map((p) => p.id);
    const entry = { ...draft, imageIds, updatedAt: Date.now() };
    if (isNew && isBlank(entry)) { dirty = false; setStatus(''); return; } // 空白新日記不建立
    const savingPhotos = photos.filter((p) => p.pending);
    const newImages = savingPhotos.map((p) => ({ id: p.id, ...p.pending }));
    const removedImageIds = persistedImageIds.filter((x) => !imageIds.includes(x));
    dirty = false;
    setStatus('儲存中…');
    try {
      await saveEntry(entry, { newImages, removedImageIds });
      savingPhotos.forEach((p) => { p.pending = null; });
      persistedImageIds = imageIds;
      removedImageIds.forEach(releaseThumb);
      draft.updatedAt = entry.updatedAt;
      if (isNew) {
        isNew = false;
        if (location.hash === '#/new') history.replaceState(null, '', `#/entry/${draft.id}`);
      }
      const t = new Date();
      setStatus(`已儲存 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`);
      if (!persistAsked) { persistAsked = true; navigator.storage?.persist?.().catch(() => {}); }
    } catch (e) {
      console.error(e);
      dirty = true;
      setStatus('儲存失敗，請稍後再試（內容仍在畫面上）', true);
    }
  }
  // 依序執行，避免兩次儲存同時進行
  function save() { chain = chain.then(doSave, doSave); return chain; }

  const onHidden = () => { if (document.visibilityState === 'hidden') save(); };
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', save);

  // ── 匯出與刪除 ──
  async function exportWord() {
    await save();
    if (isNew) { toast('先寫點內容，才能匯出喔。'); return; }
    try {
      const { exportEntries } = await import('../export/export-file.js');
      toast('正在產生 Word 檔…');
      const name = await exportEntries([{ ...draft, imageIds: persistedImageIds }]);
      toast(`已匯出：${name}`);
    } catch (e) {
      console.error(e);
      toast('匯出失敗，日記內容沒有受到影響。請再試一次。', 5000);
    }
  }

  async function removeEntry() {
    if (!(await confirmDialog('確定要刪除這篇日記嗎？刪除後無法復原。'))) return;
    deleted = true;
    clearTimeout(timer);
    try {
      if (!isNew) {
        await chain; // 等進行中的儲存結束，避免刪除後又被寫回
        await deleteEntry(draft.id);
        persistedImageIds.forEach(releaseThumb);
      }
      toast('已刪除');
      location.hash = '#/';
    } catch (e) {
      console.error(e);
      deleted = false;
      toast('刪除失敗，請再試一次。', 5000);
    }
  }

  // 離開頁面時：先把未儲存的內容存好，再釋放資源
  return async () => {
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', save);
    await save();
    photos.forEach((p) => URL.revokeObjectURL(p.url));
  };
}
