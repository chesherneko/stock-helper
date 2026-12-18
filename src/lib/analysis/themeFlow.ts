import type { ThemeStage } from "@/types";
import { round2 } from "@/lib/math";

/**
 * [오늘의 후보] 테마 순환매 추적 — 100% 코드.
 *  1) 테마 하루 성적: 소속 종목 시세 → 상승 비율·중앙값 등락률·거래대금 합
 *  2) 하루 점수(0~100): 상승 비율 40 + 중앙값 등락률 30 + 거래대금(자기 10일 평균 대비) 30.
 *     평균 대신 중앙값·비율을 써서 종목 수 많은 포괄 테마가 순위를 독식하지 않게 하고, 5종목 미만 테마는 뺍니다.
 *  3) 최근 기록으로 단계 판정: 초기 유입 · 확산 · 피로/과열 · 이탈
 */

/** 이 수보다 종목이 적은 테마는 점수를 매기지 않음 */
export const THEME_MIN_MEMBERS = 5;
/** 그날 점수 상위 몇 개를 "상위권"으로 볼지 */
export const THEME_TOP_N = 15;
/** 단계 판정에 필요한 최소 기록(오늘 포함 거래일 수) */
export const THEME_MIN_HISTORY = 5;
/** 이만큼(%) 이상 오른 종목을 "강한 종목"으로 셈 */
export const STRONG_PCT = 5;

export interface ThemeMemberQuote {
  stock_code: string;
  change_pct: number;
  trading_value: number;
}

export interface ThemeDayStat {
  trade_date: string;
  theme_no: string;
  theme_name: string;
  member_count: number;
  rise_count: number;
  fall_count: number;
  rise_ratio: number;
  median_change_pct: number;
  avg_change_pct: number;
  trading_value: number;
  strong_count: number;
  tv_ratio: number | null;
  score: number | null;
  rank: number | null;
  leader_codes: string[];
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 테마 소속 종목 시세 → 하루 성적 (점수·순위는 rankThemeDays 가 채움) */
export function themeDayStat(
  trade_date: string,
  theme: { theme_no: string; theme_name: string },
  members: ThemeMemberQuote[],
): ThemeDayStat {
  const changes = members.map((m) => m.change_pct).filter(Number.isFinite);
  const rise = changes.filter((c) => c > 0).length;
  const fall = changes.filter((c) => c < 0).length;
  const leaders = [...members]
    .filter((m) => Number.isFinite(m.change_pct))
    .sort((a, b) => b.change_pct - a.change_pct || b.trading_value - a.trading_value)
    .slice(0, 3)
    .map((m) => m.stock_code);
  return {
    trade_date,
    theme_no: theme.theme_no,
    theme_name: theme.theme_name,
    member_count: changes.length,
    rise_count: rise,
    fall_count: fall,
    rise_ratio: changes.length ? round2(rise / changes.length) : 0,
    median_change_pct: round2(median(changes)),
    avg_change_pct: changes.length ? round2(changes.reduce((s, c) => s + c, 0) / changes.length) : 0,
    trading_value: Math.round(members.reduce((s, m) => s + (Number.isFinite(m.trading_value) ? m.trading_value : 0), 0)),
    strong_count: changes.filter((c) => c >= STRONG_PCT).length,
    tv_ratio: null,
    score: null,
    rank: null,
    leader_codes: leaders,
  };
}

/** 하루 점수 0~100. tvRatio 를 모르면(기록 없음) 1배로 봄 */
export function themeDayScore(s: Pick<ThemeDayStat, "rise_ratio" | "median_change_pct" | "member_count">, tvRatio: number | null): number | null {
  if (s.member_count < THEME_MIN_MEMBERS) return null;
  const breadth = clamp01(s.rise_ratio) * 40;
  // 중앙값 −3% → 0점, +5% → 만점
  const strength = clamp01((s.median_change_pct + 3) / 8) * 30;
  // 거래대금 평소의 0.5배 → 0점, 2.5배 → 만점
  const money = clamp01(((tvRatio ?? 1) - 0.5) / 2) * 30;
  return round2(breadth + strength + money);
}

/**
 * 그날 모든 테마에 거래대금 배수·점수·순위를 채움.
 * tvHistory: 테마번호 → 직전 거래일들의 거래대금 (최근 10개까지 씀)
 */
export function rankThemeDays(stats: ThemeDayStat[], tvHistory: Map<string, number[]>): ThemeDayStat[] {
  const scored = stats.map((s) => {
    const past = (tvHistory.get(s.theme_no) ?? []).slice(-10).filter((v) => v > 0);
    const tv_ratio = past.length >= 3 ? round2(s.trading_value / (past.reduce((a, b) => a + b, 0) / past.length)) : null;
    return { ...s, tv_ratio, score: themeDayScore(s, tv_ratio), rank: null as number | null };
  });
  const ranked = scored
    .filter((s) => s.score !== null)
    .sort((a, b) => b.score! - a.score! || b.trading_value - a.trading_value || a.theme_name.localeCompare(b.theme_name, "ko"));
  ranked.forEach((s, i) => (s.rank = i + 1));
  return scored;
}

/** 단계 판정 입력: 하루 기록 (오래된 → 오늘) */
export interface ThemeHistoryDay {
  trade_date: string;
  rank: number | null;
  rise_ratio: number;
  median_change_pct: number;
  avg_change_pct: number;
  tv_ratio: number | null;
  trading_value: number;
}

export interface ThemeStageResult {
  stage: ThemeStage;
  /** 오늘까지 상위권 연속 일수 */
  streak_days: number;
  /** 오늘 이전 5거래일 중 상위권이었던 날 수 */
  top_days_5d: number;
  /** 오늘 포함 5거래일 평균 등락률 누적 (%) */
  cum_change_5d: number | null;
}

const inTop = (d: ThemeHistoryDay, topN: number) => d.rank !== null && d.rank <= topN;

/**
 * 최근 기록 → 단계.
 *  - 피로·과열: 상위권 6일 이상 연속, 또는 5일 누적 +25% 이상, 또는 거래대금은 5일 중 최고인데 상승 비율이 3일째 줄어듦
 *  - 초기 유입: 오늘 상위권 + 앞 5일 중 상위권 2일 이하 + 거래대금 평소 1.5배 이상 + 5일 누적 +15% 미만
 *  - 확산: 오늘 상위권 + 앞 5일 중 3일 이상 상위권 + 상승 비율 60% 이상이거나 어제보다 늘어남
 *  - 이탈: 앞 5일 중 상위권이었는데 오늘은 밖 + 중앙값 등락률 음수
 *  기록이 THEME_MIN_HISTORY 일 미만이면 WARMUP.
 */
export function classifyThemeStage(history: ThemeHistoryDay[], topN = THEME_TOP_N): ThemeStageResult {
  const days = [...history].sort((a, b) => a.trade_date.localeCompare(b.trade_date));
  const today = days[days.length - 1];
  if (!today) return { stage: "NONE", streak_days: 0, top_days_5d: 0, cum_change_5d: null };

  let streak = 0;
  for (let i = days.length - 1; i >= 0 && inTop(days[i], topN); i--) streak++;
  const prev5 = days.slice(-6, -1);
  const topDays = prev5.filter((d) => inTop(d, topN)).length;
  const last5 = days.slice(-5);
  const cum = last5.length ? round2((last5.reduce((p, d) => p * (1 + d.avg_change_pct / 100), 1) - 1) * 100) : null;
  const base = { streak_days: streak, top_days_5d: topDays, cum_change_5d: cum };

  if (days.length < THEME_MIN_HISTORY) return { stage: "WARMUP", ...base };

  if (inTop(today, topN)) {
    const tvPeak = last5.every((d) => d.trading_value <= today.trading_value);
    const r = days.slice(-3).map((d) => d.rise_ratio);
    const breadthFading = r.length === 3 && r[2] < r[1] && r[1] < r[0];
    if (streak >= 6 || (cum ?? 0) >= 25 || (tvPeak && breadthFading)) return { stage: "FATIGUE", ...base };
    if (topDays <= 2 && (today.tv_ratio ?? 0) >= 1.5 && (cum ?? 0) < 15) return { stage: "INFLOW", ...base };
    const yesterday = days[days.length - 2];
    if (topDays >= 3 && (today.rise_ratio >= 0.6 || (yesterday && today.rise_ratio > yesterday.rise_ratio))) {
      return { stage: "SPREAD", ...base };
    }
    return { stage: "NONE", ...base };
  }
  if (topDays >= 1 && today.median_change_pct < 0) return { stage: "EXIT", ...base };
  return { stage: "NONE", ...base };
}

/** 단계별 테마 점수 (최종 100점 중 20점) */
export const THEME_STAGE_POINTS: Record<ThemeStage, number> = {
  INFLOW: 20,
  SPREAD: 14,
  WARMUP: 10,
  NONE: 6,
  FATIGUE: 0,
  EXIT: 0,
};
