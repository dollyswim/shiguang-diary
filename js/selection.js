// 首頁多篇選取的狀態，以及交給匯出頁的日記清單（只存在記憶體，重新整理後清除）
export const selection = { active: false, ids: new Set() };
export const exportRequest = { ids: [] };

export function requestExport(ids) {
  exportRequest.ids = [...ids];
  location.hash = '#/export';
}
