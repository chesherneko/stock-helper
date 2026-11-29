import type { AnalystReportItem, FlowSummary, InvestorDay, InvestorFlowSummary, OhlcvBar } from "@/types";
import { recentDays, summarizeFlow } from "./investorFlow";

/**
 * [종목 정보] 주요 정보 · 수급 · 애널리스트 카드의 순수 계산 (외부 요청 없음, 테스트 대상).
 * 화면에 보이는 비율·위치·연속 일수·괴리율은 모두 이 파일에서 만듭니다.
 */

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function finite(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/** 52주 가격 위치(%) — 최저가 0, 최고가 100. 범위를 벗어나면 0~100 으로 자름 */
export function position52wPct(price: number | null, low: number | null, high: number | null): number | null {
  if (!finite(price) || !finite(low) || !finite(high) || high <= low) return null;
  return round1(Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100)));
}

/** 52주 최고가 대비 현재가(%) — 예: -12.4 */
export function fromHighPct(price: number | null, high: number | null): number | null {
  if (!finite(price) || !finite(high) || high <= 0) return null;
  return round1(((price - high) / high) * 100);
}

/** 평균 목표주가 대비 현재가 괴리율(%) = (목표가 − 현재가) / 현재가 × 100 */
export function upsidePct(targetAvg: number | null, price: number | null): number | null {
  if (!finite(targetAvg) || !finite(price) || price <= 0 || targetAvg <= 0) return null;
  return round1(((targetAvg - price) / price) * 100);
}

/** 컨센서스 점수(1.0~5.0) → 5단계 투자의견 */
export function opinionLabel(score: number | null): string | null {
  if (!finite(score) || score < 1 || score > 5) return null;
  if (score >= 4.5) return "강력매수";
  if (score >= 3.5) return "매수";
  if (score >= 2.5) return "중립";
  if (score >= 1.5) return "비중축소";
  return "매도";
}

/** 증권사별 목표가 중 최고·최저 (0 이하·결측 제외) */
export function targetRange(reports: Pick<AnalystReportItem, "targetPrice">[]): { high: number | null; low: number | null } {
  const v = reports.map((r) => r.targetPrice).filter((p): p is number => finite(p) && p > 0);
  return v.length ? { high: Math.max(...v), low: Math.min(...v) } : { high: null, low: null };
}

/**
 * 최근 1년(달력 365일) 일봉에서 최고가·최저가가 나온 날짜.
 * 일봉 마지막 날을 기준으로 잡습니다. 일봉이 20개 미만이면 날짜를 비워 둡니다.
 */
export function extremes52wDates(bars: OhlcvBar[] | null): { highDate: string | null; lowDate: string | null } {
  if (!bars || bars.length < 20) return { highDate: null, lowDate: null };
  const last = bars.at(-1)!.time;
  const from = new Date(new Date(`${last}T00:00:00Z`).getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const window = bars.filter((b) => b.time > from);
  let hi = window[0];
  let lo = window[0];
  for (const b of window) {
    if (b.high >= hi.high) hi = b;
    if (b.low <= lo.low) lo = b;
  }
  return { highDate: hi?.time ?? null, lowDate: lo?.time ?? null };
}

/** 연속 일수에 방향 부호를 붙임 (순매수 +, 순매도 −, 보합 0) */
export function signedStreak(s: FlowSummary | null): number {
  if (!s || s.direction === "FLAT") return 0;
  return s.direction === "BUY" ? s.streak : -s.streak;
}

/** 칩 1개 문구 (예: "외국인 4일 연속 순매수", "기관 순매도 전환") */
export function flowPhrase(s: FlowSummary | null, who: FlowSummary["who"]): string {
  if (!s || s.direction === "FLAT") return `${who} 보합`;
  const word = s.direction === "BUY" ? "순매수" : "순매도";
  if (s.streak >= 2) return `${who} ${s.streak}일 연속 ${word}`;
  if (s.switched) return `${who} ${word} 전환`;
  return `${who} ${word}`;
}

/** "2026-11-27" → "11/27" */
export function toMonthDay(iso: string): string {
  const m = iso.match(/^\d{4}-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}/${m[2]}` : iso;
}

/**
 * 투자자별 순매수(최신이 앞, 날짜 섞여도 됨) → 최근 5거래일 막대(오래된 → 최신) + 연속 일수 + 1줄 요약.
 * 연속 일수 계산은 기존 수급 칩(investorFlow.ts)과 같은 규칙을 씁니다. 하루치도 없으면 null.
 */
export function buildInvestorFlowSummary(days: InvestorDay[]): InvestorFlowSummary | null {
  const recent = recentDays(days);
  if (recent.length === 0) return null;
  const foreign = summarizeFlow(recent, "외국인");
  const institution = summarizeFlow(recent, "기관");
  return {
    days: [...recent].reverse().map((d) => ({
      date: toMonthDay(d.date),
      foreignNet: d.foreign,
      institutionNet: d.institution,
    })),
    foreignStreakDays: signedStreak(foreign),
    institutionStreakDays: signedStreak(institution),
    summaryLine: `${flowPhrase(foreign, "외국인")} · ${flowPhrase(institution, "기관")}`,
  };
}
