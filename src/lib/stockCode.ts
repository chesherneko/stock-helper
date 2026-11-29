/**
 * 종목코드 규칙 (서버·시드 스크립트·어댑터 공용, 순수 함수).
 * 2024년부터 새로 상장하는 종목은 영문이 섞인 코드(예: 0004V0)를 받으므로 숫자 6자리만 허용하면 안 됩니다.
 * 비교·저장은 항상 대문자로 맞춘 값으로 합니다.
 */
export const STOCK_CODE_RE = /^[0-9A-Z]{6}$/;

/** 앞뒤 공백 제거 + 대문자. 형식 검사는 하지 않음 */
export function normalizeStockCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toUpperCase() : "";
}

export function isStockCode(raw: unknown): boolean {
  return STOCK_CODE_RE.test(normalizeStockCode(raw));
}
