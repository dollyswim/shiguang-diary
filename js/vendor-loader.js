// 載入 vendor 目錄裡的傳統 script（例如 JSZip 的 UMD 版），同一個檔案只載入一次
const loaded = new Map();

export function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = () => resolve();
      el.onerror = () => { loaded.delete(src); reject(new Error(`無法載入 ${src}`)); };
      document.head.append(el);
    }));
  }
  return loaded.get(src);
}
