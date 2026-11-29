/** localStorage 키 & 안전한 접근 (사생활 보호 모드 등에서 예외가 나도 앱이 죽지 않도록) */
export const STORAGE_KEYS = {
  pinHash: "stock-helper:pin-hash",
  largeText: "stock-helper:large-text",
  theme: "stock-helper:theme",
  /** [Phase 6] 장중 2분 자동 갱신 ("1" = 켬, 기본 꺼짐) */
  autoRefresh: "stock-helper:auto-refresh",
} as const;

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* 무시 */
  }
}
