import type { ChartRange, OhlcvBar } from "@/types";

/**
 * [Phase 6] 차트 기간 · 주봉 전환 — 순수 함수 (외부 요청 없이 이미 받은 일봉만 사용)
 */

export interface TimeframeSpec {
  /** 일봉 / 주봉 */
  unit: "day" | "week";
  /** 화면에 보여줄 개월 수 (null = 받은 이력 전체) */
  months: number | null;
  /** 해설에 쓰는 기간 이름 (예: "6개월", "전체 기간") */
  periodLabel: string;
}

export const TIMEFRAMES: Record<ChartRange, TimeframeSpec> = {
  "3m": { unit: "day", months: 3, periodLabel: "3개월" }, // 약 65봉
  "6m": { unit: "day", months: 6, periodLabel: "6개월" }, // 약 130봉 (기본)
  "1y": { unit: "day", months: 12, periodLabel: "1년" }, // 약 250봉
  weekly: { unit: "week", months: null, periodLabel: "전체 기간" },
};

export const DEFAULT_RANGE: ChartRange = "6m";
export const CHART_RANGE_VALUES: readonly ChartRange[] = ["3m", "6m", "1y", "weekly"];

export function parseRange(raw: string | null | undefined): ChartRange {
  const v = (raw ?? "").toLowerCase();
  if (v === "week" || v === "w") return "weekly";
  return (CHART_RANGE_VALUES as readonly string[]).includes(v) ? (v as ChartRange) : DEFAULT_RANGE;
}

/** "YYYY-MM-DD" 가 속한 주의 월요일 날짜 (UTC 로 계산 → 시간대 영향 없음) */
export function weekKey(time: string): string {
  const d = new Date(`${time}T00:00:00Z`);
  const dow = d.getUTCDay(); // 0=일 … 6=토
  d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
  return d.toISOString().slice(0, 10);
}

/**
 * 일봉 → 주봉 (월~금 한 주 단위)
 * open = 그 주 첫 거래일 시가, high = 주간 최고가, low = 주간 최저가,
 * close = 마지막 거래일 종가, volume = 주간 거래량 합.
 * time 은 그 주 첫 거래일 (차트 축에 실제 거래일로 표시).
 */
export function toWeeklyBars(daily: OhlcvBar[]): OhlcvBar[] {
  const sorted = [...daily].sort((a, b) => a.time.localeCompare(b.time));
  const weeks: OhlcvBar[] = [];
  let key = "";
  for (const b of sorted) {
    const k = weekKey(b.time);
    const cur = weeks[weeks.length - 1];
    if (k !== key || !cur) {
      key = k;
      weeks.push({ ...b });
      continue;
    }
    cur.high = Math.max(cur.high, b.high);
    cur.low = Math.min(cur.low, b.low);
    cur.close = b.close;
    cur.volume += b.volume;
  }
  return weeks;
}

/** 선택한 기간에 맞춰 지표 계산용 전체 봉(일봉 또는 주봉)을 돌려줌 */
export function barsForRange(daily: OhlcvBar[], range: ChartRange): OhlcvBar[] {
  return TIMEFRAMES[range].unit === "week" ? toWeeklyBars(daily) : daily;
}

const NTH = ["첫째", "둘째", "셋째", "넷째", "다섯째"];

/**
 * 주봉 날짜 → "2026년 2월 첫째 주".
 * 그 주(월~일)의 목요일이 속한 달을 기준으로 셉니다 (달력의 일반적인 주차 규칙).
 * 예) 3/30(월)~4/5(일) 주는 목요일이 4/2 → "4월 첫째 주"
 */
export function weekOfMonthLabel(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dow = d.getUTCDay(); // 0=일
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1) + 3);
  const n = Math.ceil(thursday.getUTCDate() / 7);
  return `${thursday.getUTCFullYear()}년 ${thursday.getUTCMonth() + 1}월 ${NTH[n - 1] ?? `${n}째`} 주`;
}
