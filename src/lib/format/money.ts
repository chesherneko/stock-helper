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

// ─────────────────────────────────────────────────────────────
// 화면 표시용 (값이 없으면 "—")
// ─────────────────────────────────────────────────────────────

/** 12345.6 → "12,346원" */
export function won(v: number | null | undefined): string {
  return v === null || v === undefined || !Number.isFinite(v) ? "—" : `${Math.round(v).toLocaleString("ko-KR")}원`;
}

/** 원 → "19조 5,253억" */
export function krw(v: number | null | undefined): string {
  return v === null || v === undefined ? "—" : formatKrwShort(v);
}

/** 억원 → "1,049조 4,070억원" / "182억원" / "0.2억원" */
export function eokText(eok: number | null | undefined): string {
  if (eok === null || eok === undefined || !Number.isFinite(eok)) return "—";
  if (Math.abs(eok) < 1) return `${eok.toFixed(1)}억원`;
  return `${formatKrwShort(eok * 1e8)}원`;
}

/** 억원 → 좁은 표용 "1,049조" / "7,889억" */
export function eokCompact(eok: number | null | undefined): string {
  if (eok === null || eok === undefined || !Number.isFinite(eok)) return "—";
  if (Math.abs(eok) >= 10_000) return `${Math.round(eok / 10_000).toLocaleString("ko-KR")}조`;
  return `${Math.round(eok).toLocaleString("ko-KR")}억`;
}

/** 12.34 → "+12.3%" (sign=false 면 부호 없이), 값이 없으면 "—" */
export function pct(v: number | null | undefined, sign = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${sign && v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}
