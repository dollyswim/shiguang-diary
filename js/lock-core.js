// 密碼鎖的純邏輯（不碰 DOM，方便單元測試）
// 注意：這是「畫面鎖」，用來擋住拿到手機的人；日記資料本身沒有加密。
// 密碼與提示答案都只存 PBKDF2-SHA256 雜湊（加鹽），不存原文。

export const PIN_LENGTH = 6;
export const RELOCK_AFTER_MS = 60 * 1000; // 離開 App 超過 1 分鐘回來要重新輸入
const ITERATIONS = 150000;

export const PRESET_QUESTIONS = [
  '第一隻寵物的名字？',
  '小學的校名？',
  '最喜歡的一本書？',
  '媽媽的出生地？',
];

export const isValidPin = (pin) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(String(pin));

/** 提示答案比對時忽略大小寫、全形半形空白與前後空白 */
export function normalizeAnswer(s) {
  return String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));

export function randomSalt() {
  return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function hashSecret(secret, saltHex, iterations = ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(bits);
}

/** 建立密碼鎖設定（存進 settings 的 lock） */
export async function createLock(pin, question, answer) {
  if (!isValidPin(pin)) throw new Error(`密碼必須是 ${PIN_LENGTH} 位數字`);
  if (!String(question || '').trim()) throw new Error('請設定提示問題');
  if (!normalizeAnswer(answer)) throw new Error('請輸入提示答案');
  const pinSalt = randomSalt();
  const answerSalt = randomSalt();
  return {
    enabled: true,
    iterations: ITERATIONS,
    pinSalt,
    pinHash: await hashSecret(pin, pinSalt),
    question: String(question).trim(),
    answerSalt,
    answerHash: await hashSecret(normalizeAnswer(answer), answerSalt),
    updatedAt: Date.now(),
  };
}

/** 只換密碼，保留提示問題 */
export async function changePin(lock, pin) {
  if (!isValidPin(pin)) throw new Error(`密碼必須是 ${PIN_LENGTH} 位數字`);
  const pinSalt = randomSalt();
  return { ...lock, pinSalt, pinHash: await hashSecret(pin, pinSalt, lock.iterations || ITERATIONS), updatedAt: Date.now() };
}

/** 只換提示問題與答案 */
export async function changeQuestion(lock, question, answer) {
  if (!String(question || '').trim() || !normalizeAnswer(answer)) throw new Error('請填寫提示問題與答案');
  const answerSalt = randomSalt();
  return { ...lock, question: String(question).trim(), answerSalt, answerHash: await hashSecret(normalizeAnswer(answer), answerSalt, lock.iterations || ITERATIONS), updatedAt: Date.now() };
}

export async function verifyPin(lock, pin) {
  if (!lock?.pinHash || !isValidPin(pin)) return false;
  return (await hashSecret(pin, lock.pinSalt, lock.iterations || ITERATIONS)) === lock.pinHash;
}

export async function verifyAnswer(lock, answer) {
  if (!lock?.answerHash || !normalizeAnswer(answer)) return false;
  return (await hashSecret(normalizeAnswer(answer), lock.answerSalt, lock.iterations || ITERATIONS)) === lock.answerHash;
}

/** 連續輸錯的等待秒數：前 5 次不用等，之後 30、60、120…秒，最多 15 分鐘 */
export function lockoutSeconds(failures) {
  if (failures < 5) return 0;
  return Math.min(900, 30 * 2 ** (failures - 5));
}
