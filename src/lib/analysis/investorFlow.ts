import type { FlowDirection, FlowSummary, InvestorDay } from "@/types";

/**
 * [Phase 7] 외국인·기관 최근 거래일 수급 요약 (순수 함수).
 * 입력 days 는 최신일이 앞. 순매수 수량이 0 이면 그날은 보합으로 봅니다.
 */
export const FLOW_DAYS = 5;

export function directionOf(qty: number): FlowDirection {
  if (!Number.isFinite(qty) || qty === 0) return "FLAT";
  return qty > 0 ? "BUY" : "SELL";
}

/** 최신일부터 날짜 내림차순 · 중복 날짜 제거 · 최대 FLOW_DAYS 개 */
export function recentDays(days: InvestorDay[], limit = FLOW_DAYS): InvestorDay[] {
  const byDate = new Map<string, InvestorDay>();
  for (const d of days) if (/^\d{4}-\d{2}-\d{2}$/.test(d.date) && !byDate.has(d.date)) byDate.set(d.date, d);
  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

export function summarizeFlow(days: InvestorDay[], who: FlowSummary["who"]): FlowSummary | null {
  const recent = recentDays(days);
  if (recent.length === 0) return null;
  const qty = recent.map((d) => (who === "외국인" ? d.foreign : d.institution));
  const total = qty.reduce((s, v) => s + (Number.isFinite(v) ? v : 0), 0);
  const direction = directionOf(qty[0]);
  if (direction === "FLAT") {
    return { who, direction, streak: 0, switched: false, label: `${who} 변화 없음`, total };
  }

  let streak = 0;
  while (streak < qty.length && directionOf(qty[streak]) === direction) streak++;
  const prev = qty.length > 1 ? directionOf(qty[1]) : "FLAT";
  const switched = streak === 1 && prev !== "FLAT" && prev !== direction;
  const word = direction === "BUY" ? "매수" : "매도";

  let label: string;
  if (streak >= 2) label = `${who} ${streak}일 연속 ${word}`;
  else if (switched) label = `${who} 순${word} 전환`;
  else label = `${who} 순${word}`;
  return { who, direction, streak, switched, label, total };
}
