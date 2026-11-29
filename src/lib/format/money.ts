/** 금액·비율 표시 도우미 (서버·브라우저 공용, 계산은 모두 코드로) */

const EOK = 100_000_000; // 1억
const JO = 1_000_000_000_000; // 1조

/** 원 → 억원 (반올림 정수) */
export function toEok(won: number | null | undefined): number | null {
  if (won === null || won === undefined || !Number.isFinite(won)) return null;
  return Math.round(won / EOK);
}

/** 억원 숫자를 1,234 형태로 (음수는 "-" 표기) */
export function formatEok(won: number | null | undefined): string {
  const v = toEok(won);
  if (v === null) return "-";
  return v.toLocaleString("ko-KR");
}

/** 원 → "1조 2,345억" / "345억" / "-12억" 처럼 짧게 */
export function formatKrwShort(won: number | null | undefined): string {
  if (won === null || won === undefined || !Number.isFinite(won)) return "-";
  const sign = won < 0 ? "-" : "";
  const abs = Math.abs(won);
  if (abs >= JO) {
    const jo = Math.floor(abs / JO);
    const eok = Math.round((abs - jo * JO) / EOK);
    return eok > 0 ? `${sign}${jo.toLocaleString("ko-KR")}조 ${eok.toLocaleString("ko-KR")}억` : `${sign}${jo.toLocaleString("ko-KR")}조`;
  }
  if (abs >= EOK) return `${sign}${Math.round(abs / EOK).toLocaleString("ko-KR")}억`;
  if (abs >= 10_000) return `${sign}${Math.round(abs / 10_000).toLocaleString("ko-KR")}만`;
  return `${sign}${abs.toLocaleString("ko-KR")}`;
}

/** 12.345 → "+12.3%" */
export function formatPercent(v: number | null | undefined, withSign = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "-";
  const s = v.toFixed(1);
  return withSign && v > 0 ? `+${s}%` : `${s}%`;
}

/** [Phase 7] 주식 수 → "+12.3만주" / "-4,500주" / "+1.2억주" (부호 항상 표시) */
export function formatShares(qty: number | null | undefined): string {
  if (qty === null || qty === undefined || !Number.isFinite(qty)) return "-";
  const sign = qty > 0 ? "+" : qty < 0 ? "-" : "";
  const abs = Math.abs(qty);
  if (abs >= EOK) return `${sign}${(abs / EOK).toFixed(1)}억주`;
  if (abs >= 10_000) return `${sign}${(abs / 10_000).toFixed(1)}만주`;
  return `${sign}${abs.toLocaleString("ko-KR")}주`;
}
