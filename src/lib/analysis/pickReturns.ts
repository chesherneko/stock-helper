import { round2 } from "@/lib/math";

/**
 * [오늘의 후보] 사후 검증 수익률 — 모두 정규장 일봉 기준 (100% 코드).
 * 선정일 종가 · 다음 거래일 시가 · 3/5거래일 뒤 종가. 거래일은 받은 일봉 날짜로 세서 공휴일이 저절로 빠집니다.
 */

export interface DayPrice {
  time: string; // YYYY-MM-DD
  open: number;
  close: number;
}

export interface PickReturns {
  next_open: number | null;
  close_3d: number | null;
  close_5d: number | null;
  ret_3d: number | null;
  ret_5d: number | null;
  ret_open_3d: number | null;
  ret_open_5d: number | null;
}

const ret = (from: number | null, to: number | null) => (from && to ? round2(((to - from) / from) * 100) : null);

/** 선정일(pickDate) 종가 기준. 그 뒤 봉이 모자라면 해당 값은 null */
export function pickReturns(bars: DayPrice[], pickDate: string, entryClose: number): PickReturns {
  const after = [...bars].filter((b) => b.time > pickDate).sort((a, b) => a.time.localeCompare(b.time));
  const next_open = after[0]?.open ?? null;
  const close_3d = after[2]?.close ?? null;
  const close_5d = after[4]?.close ?? null;
  return {
    next_open,
    close_3d,
    close_5d,
    ret_3d: ret(entryClose, close_3d),
    ret_5d: ret(entryClose, close_5d),
    ret_open_3d: ret(next_open, close_3d),
    ret_open_5d: ret(next_open, close_5d),
  };
}

/** 지수 같은 기간 수익률 (선정일 종가 → N거래일 뒤 종가) */
export function benchReturn(days: { date: string; close: number }[], pickDate: string, n: number): number | null {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const base = sorted.find((d) => d.date === pickDate);
  const after = sorted.filter((d) => d.date > pickDate);
  return base && after[n - 1] ? ret(base.close, after[n - 1].close) : null;
}
