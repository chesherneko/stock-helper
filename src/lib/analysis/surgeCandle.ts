import type { OhlcvBar } from "@/types";
import { LONG_BULL_BODY, LONG_BULL_VOLUME, VOLUME_AVG_DAYS, avgVolume, isLongBull } from "./candlePatterns";
import { round1 } from "@/lib/math";

/**
 * [급등 장대양봉] 전 거래일에 10% 이상 오르면서 장대양봉이 나온 종목 판정 (순수 함수).
 * - 기준일: 오늘(KST) 이전의 마지막 일봉. 장중이라 오늘 봉이 있어도 그 전날 봉을 봅니다.
 * - 급등: 기준일 종가가 그 전 거래일 종가보다 10% 이상 높음
 * - 장대양봉: candlePatterns.isLongBull 과 같은 규칙 (몸통 5% 이상 + 거래량 20일 평균 1.5배 이상)
 */
export const SURGE_MIN_PCT = 10;

export interface SurgeCandle {
  /** 기준일 YYYY-MM-DD */
  date: string;
  close: number;
  prev_close: number;
  /** 전 거래일 종가 대비 등락률 (%) */
  change_pct: number;
  /** 몸통 (종가-시가)/시가 (%) */
  body_pct: number;
  /** 기준일 거래량 ÷ 직전 20일 평균 거래량 (배) */
  volume_ratio: number;
}

/** 오늘(today, YYYY-MM-DD) 이전의 마지막 일봉 위치. 없으면 -1 */
export function baseBarIndex(bars: OhlcvBar[], today: string): number {
  for (let i = bars.length - 1; i >= 0; i--) if (bars[i].time < today) return i;
  return -1;
}

/** 기준일 봉이 급등 + 장대양봉이면 수치를, 아니면 null */
export function findSurgeCandle(bars: OhlcvBar[], today: string): SurgeCandle | null {
  const i = baseBarIndex(bars, today);
  if (i < 1) return null;
  const b = bars[i];
  const prev = bars[i - 1].close;
  if (prev <= 0) return null;
  const change = (b.close / prev - 1) * 100;
  if (change < SURGE_MIN_PCT || !isLongBull(bars, i)) return null;
  const avg = avgVolume(bars, i, VOLUME_AVG_DAYS) ?? 0;
  return {
    date: b.time,
    close: b.close,
    prev_close: prev,
    change_pct: round1(change),
    body_pct: round1(((b.close - b.open) / b.open) * 100),
    volume_ratio: avg > 0 ? round1(b.volume / avg) : 0,
  };
}

/** 화면·AI 에 함께 보여 줄 판정 기준 문구 */
export const SURGE_RULE_TEXT = `전 거래일에 ${SURGE_MIN_PCT}% 넘게 오르고, 몸통 ${LONG_BULL_BODY * 100}% 이상 + 거래량 20일 평균 ${LONG_BULL_VOLUME}배 이상인 장대양봉`;

/** AI 에 줄 코드 계산 사실 문장 */
export function surgeFacts(s: SurgeCandle, today_change_pct: number | null): string[] {
  const facts = [
    `${s.date} 종가 ${s.close.toLocaleString("ko-KR")}원, 전 거래일 종가 ${s.prev_close.toLocaleString("ko-KR")}원 대비 +${s.change_pct}%`,
    `${s.date} 몸통(시가→종가) +${s.body_pct}%, 거래량은 직전 20일 평균의 ${s.volume_ratio}배`,
  ];
  if (today_change_pct !== null) facts.push(`오늘 현재 등락률 ${today_change_pct > 0 ? "+" : ""}${today_change_pct}%`);
  return facts;
}
