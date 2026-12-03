// 密碼鎖畫面：鎖定畫面、數字鍵盤、忘記密碼、設定頁用的輸入視窗
import { h, toast } from './ui.js';
import { getSetting, setSetting } from './db.js';
import { PIN_LENGTH, PRESET_QUESTIONS, verifyPin, verifyAnswer, changePin, lockoutSeconds } from './lock-core.js';

const FAIL_KEY = 'lockFailures';

/**
 * 數字鍵盤
 * @param {object} o
 * @param {string} o.title
 * @param {string} o.subtitle
 * @param {(pin: string) => Promise<string|true>} o.onComplete  回傳 true 表示通過；回傳文字表示錯誤訊息
 * @param {() => Promise<number>} o.waitSeconds  目前需等待的秒數（連續輸錯時）
 */
export function pinPad({ title, subtitle = '', onComplete, waitSeconds = async () => 0 }) {
  let value = '';
  let busy = false;
  const dots = h('div', { class: 'pin-dots', 'aria-hidden': 'true' }, ...Array.from({ length: PIN_LENGTH }, () => h('span')));
  const msg = h('p', { class: 'pin-msg', role: 'alert' });
  const subEl = h('p', { class: 'pin-sub' }, subtitle);
  // 隱藏的輸入框：讓實體鍵盤、螢幕閱讀器與自動化測試也能輸入
  const input = h('input', {
    class: 'pin-input', type: 'password', inputmode: 'numeric', autocomplete: 'off', maxlength: PIN_LENGTH,
    'aria-label': title,
    oninput: () => { input.value = input.value.replace(/\D/g, '').slice(0, PIN_LENGTH); set(input.value); },
  });
  const render = () => dots.querySelectorAll('span').forEach((d, i) => d.classList.toggle('on', i < value.length));
  const set = async (v) => {
    if (busy) return;
    value = v;
    input.value = v;
    render();
    if (value.length < PIN_LENGTH) return;
    const wait = await waitSeconds();
    if (wait > 0) { msg.textContent = `輸入錯誤太多次，請 ${wait} 秒後再試。`; set(''); return; }
    busy = true;
    const res = await onComplete(value);
    busy = false;
    if (res !== true) {
      msg.textContent = res || '';
      el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
      value = ''; input.value = ''; render();
    }
  };
  const key = (label, onclick, extra = {}) => h('button', { type: 'button', class: 'pin-key', onclick, ...extra }, label);
  const keys = h('div', { class: 'pin-keys' },
    ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => key(n, () => value.length < PIN_LENGTH && set(value + n))),
    h('span'),
    key('0', () => value.length < PIN_LENGTH && set(`${value}0`)),
    key('⌫', () => set(value.slice(0, -1)), { 'aria-label': '刪除一位' }));
  const el = h('div', { class: 'pin-pad' }, h('h2', { class: 'pin-title' }, title), subEl, dots, msg, input, keys);
  return {
    el,
    focus: () => input.focus({ preventScroll: true }),
    reset: (newTitle, newSub = '') => {
      el.querySelector('.pin-title').textContent = newTitle;
      subEl.textContent = newSub;
      msg.textContent = '';
      value = ''; input.value = ''; render();
    },
    setMessage: (t) => { msg.textContent = t; },
  };
}

// ── 連續輸錯的等待（記在資料庫，重新整理也不會歸零） ──
async function failureWait() {
  const f = (await getSetting(FAIL_KEY)) || { count: 0, at: 0 };
  const sec = lockoutSeconds(f.count);
  return Math.max(0, Math.ceil((f.at + sec * 1000 - Date.now()) / 1000));
}
async function recordFailure() {
  const f = (await getSetting(FAIL_KEY)) || { count: 0, at: 0 };
  await setSetting(FAIL_KEY, { count: f.count + 1, at: Date.now() });
}
const clearFailures = () => setSetting(FAIL_KEY, { count: 0, at: 0 });

/** 驗證密碼（含輸錯次數控管），給鎖定畫面與設定頁共用 */
async function checkPin(lock, pin) {
  if (await verifyPin(lock, pin)) { await clearFailures(); return true; }
  await recordFailure();
  const wait = await failureWait();
  return wait > 0 ? `密碼錯誤。輸入錯誤太多次，請 ${wait} 秒後再試。` : '密碼錯誤，請再試一次。';
}

/** 讓使用者輸入兩次新密碼，回傳新密碼 */
function newPinFlow(container, { title = '設定新密碼', onDone }) {
  let first = '';
  const pad = pinPad({
    title, subtitle: `請輸入 ${PIN_LENGTH} 位數字`,
    onComplete: async (pin) => {
      if (!first) { first = pin; pad.reset('再輸入一次', '確認新密碼'); return true; }
      if (pin !== first) { first = ''; pad.reset(title, `請輸入 ${PIN_LENGTH} 位數字`); return '兩次輸入不一樣，請重新設定。'; }
      await onDone(pin);
      return true;
    },
  });
  container.replaceChildren(pad.el);
  pad.focus();
}

/**
 * 顯示鎖定畫面，解鎖後 resolve。
 * 鎖定期間 #app 內容已清空，只看得到這個畫面。
 */
export function showLockScreen(lock) {
  return new Promise((resolve) => {
    const body = h('div', { class: 'lock-body' });
    const screen = h('div', { id: 'lock-screen', class: 'lock-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': '拾光日記已上鎖' },
      h('div', { class: 'lock-brand' }, h('img', { src: 'icons/mark.svg', width: 56, height: 56, alt: '' }), h('div', {}, '拾光日記')),
      body);
    const done = () => { screen.remove(); document.body.classList.remove('locked'); resolve(); };

    const showPin = () => {
      const pad = pinPad({
        title: '請輸入密碼', waitSeconds: failureWait,
        onComplete: async (pin) => { const r = await checkPin(lock, pin); if (r === true) done(); return r; },
      });
      body.replaceChildren(pad.el, h('button', { type: 'button', class: 'link-btn', onclick: showForgot }, '忘記密碼？'));
      pad.focus();
    };

    const showForgot = () => {
      const answer = h('input', { type: 'text', class: 'lock-answer', 'aria-label': '提示答案', placeholder: '輸入答案', autocomplete: 'off' });
      const msg = h('p', { class: 'pin-msg', role: 'alert' });
      const submit = async () => {
        const wait = await failureWait();
        if (wait > 0) { msg.textContent = `輸入錯誤太多次，請 ${wait} 秒後再試。`; return; }
        if (!(await verifyAnswer(lock, answer.value))) { await recordFailure(); msg.textContent = '答案不正確。'; return; }
        await clearFailures();
        newPinFlow(body, {
          onDone: async (pin) => {
            const updated = await changePin(lock, pin);
            await setSetting('lock', updated);
            Object.assign(lock, updated);
            toast('已重設密碼');
            done();
          },
        });
      };
      body.replaceChildren(h('div', { class: 'lock-forgot' },
        h('h2', { class: 'pin-title' }, '忘記密碼'),
        h('p', { class: 'pin-sub' }, '回答設定密碼時的提示問題，就能重設密碼。'),
        h('p', { class: 'lock-question' }, lock.question),
        answer, msg,
        h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: submit }, '確認'),
        h('button', { type: 'button', class: 'link-btn', onclick: showPin }, '返回輸入密碼')));
      answer.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
      answer.focus();
    };

    document.body.classList.add('locked');
    document.body.append(screen);
    showPin();
  });
}

// ── 設定頁使用：浮出的視窗 ──
function sheet(title, onCancel) {
  const content = h('div', { class: 'sheet-content' });
  const el = h('div', { class: 'sheet-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'sheet' },
      h('div', { class: 'sheet-head' }, h('strong', {}, title), h('button', { type: 'button', class: 'link-btn', onclick: () => { el.remove(); onCancel(); } }, '取消')),
      content));
  document.body.append(el);
  return { content, close: () => el.remove() };
}

/** 驗證目前密碼，成功回傳 true，取消回傳 false */
export function confirmCurrentPin(lock, title) {
  return new Promise((resolve) => {
    const s = sheet(title, () => resolve(false));
    const pad = pinPad({
      title: '請輸入目前的密碼', waitSeconds: failureWait,
      onComplete: async (pin) => { const r = await checkPin(lock, pin); if (r === true) { s.close(); resolve(true); } return r; },
    });
    s.content.append(pad.el);
    pad.focus();
  });
}

/** 輸入兩次新密碼，回傳新密碼或 null */
export function askNewPin(title = '設定密碼') {
  return new Promise((resolve) => {
    const s = sheet(title, () => resolve(null));
    newPinFlow(s.content, { onDone: async (pin) => { s.close(); resolve(pin); } });
  });
}

/** 設定提示問題與答案，回傳 { question, answer } 或 null */
export function askQuestion(current = '') {
  return new Promise((resolve) => {
    const s = sheet('提示問題', () => resolve(null));
    const custom = h('input', { type: 'text', class: 'lock-answer', placeholder: '自己出一個問題', 'aria-label': '自訂提示問題', maxlength: 40 });
    const isPreset = !current || PRESET_QUESTIONS.includes(current);
    const select = h('select', { class: 'select', 'aria-label': '提示問題' },
      ...PRESET_QUESTIONS.map((q) => h('option', { value: q, selected: q === current }, q)),
      h('option', { value: '__custom', selected: !isPreset }, '自己出題…'));
    if (!isPreset) custom.value = current;
    custom.hidden = isPreset;
    select.addEventListener('change', () => { custom.hidden = select.value !== '__custom'; if (!custom.hidden) custom.focus(); });
    const answer = h('input', { type: 'text', class: 'lock-answer', placeholder: '答案（請記住，忘記密碼時要用）', 'aria-label': '提示答案', maxlength: 40, autocomplete: 'off' });
    const msg = h('p', { class: 'pin-msg', role: 'alert' });
    s.content.append(
      h('p', { class: 'pin-sub' }, '忘記密碼時，回答這個問題就能重設。答案不分大小寫與空白。'),
      select, custom, answer, msg,
      h('button', {
        type: 'button', class: 'btn btn-primary btn-block',
        onclick: () => {
          const question = select.value === '__custom' ? custom.value.trim() : select.value;
          if (!question) { msg.textContent = '請輸入提示問題。'; return; }
          if (!answer.value.trim()) { msg.textContent = '請輸入答案。'; return; }
          s.close();
          resolve({ question, answer: answer.value });
        },
      }, '儲存'));
  });
}
