import type { OhlcvBar } from "@/types";

/** 2026-01-01 부터 i 일째 날짜 (주말 구분 없음, 테스트용) */
export function dayOf(i: number): string {
  return new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
}

export function bar(i: number, open: number, high: number, low: number, close: number, volume = 100): OhlcvBar {
  return { time: dayOf(i), open, high, low, close, volume };
}

/** 종가 목록 → 시가=고가=저가=종가 인 봉 */
export function flatBars(closes: number[]): OhlcvBar[] {
  return closes.map((c, i) => bar(i, c, c, c, c));
}
