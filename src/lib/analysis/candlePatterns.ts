import type { ChartMarker, OhlcvBar } from "@/types";
import { DOWN_COLOR, UP_COLOR } from "./chartColors";

/**
 * [Phase 3] 핵심 캔들 패턴 (비율 규칙, 코드 판별)
 * - 망치형: 하락 흐름 중, 아래꼬리 ≥ 몸통×2, 위꼬리 ≤ 몸통×0.5 (또는 전체 길이의 10% 이하)
 * - 장대양봉: 몸통(종가-시가)/시가 ≥ 5% 그리고 거래량 ≥ 직전 20일 평균 × 1.5
 * - 상승 장악형: 전날 음봉을 오늘 양봉 몸통이 완전히 감쌈
 * - 하락 장악형: 전날 양봉을 오늘 음봉 몸통이 완전히 감쌈
 */
export type CandlePattern = "HAMMER" | "LONG_BULL" | "BULLISH_ENGULFING" | "BEARISH_ENGULFING";

export const PATTERN_LABEL: Record<CandlePattern, string> = {
  HAMMER: "망치형",
  LONG_BULL: "장대양봉",
  BULLISH_ENGULFING: "상승 장악형",
  BEARISH_ENGULFING: "하락 장악형",
};

export const LONG_BULL_BODY = 0.05;
export const LONG_BULL_VOLUME = 1.5;
export const VOLUME_AVG_DAYS = 20;

export interface PatternHit {
  time: string;
  pattern: CandlePattern;
  bars_ago: number;
}

/** bars[end] 직전 days 일 평균 거래량 (자료가 모자라면 null) */
export function avgVolume(bars: OhlcvBar[], end: number, days: number): number | null {
  const start = end - days;
  if (start < 0) return null;
  let sum = 0;
  for (let i = start; i < end; i++) sum += bars[i].volume;
  return sum / days;
}

export function isHammer(bars: OhlcvBar[], i: number): boolean {
  const b = bars[i];
  const range = b.high - b.low;
  if (range <= 0 || i < 5) return false;
  const body = Math.abs(b.close - b.open);
  const lowerShadow = Math.min(b.open, b.close) - b.low;
  const upperShadow = b.high - Math.max(b.open, b.close);
  const downtrend = bars[i - 1].close < bars[i - 5].close;
  return (
    downtrend &&
    body > 0 &&
    body / range >= 0.05 && // 거의 십자형(도지)은 제외
    lowerShadow >= body * 2 &&
    (upperShadow <= body * 0.5 || upperShadow <= range * 0.1)
  );
}

export function isLongBull(bars: OhlcvBar[], i: number): boolean {
  const b = bars[i];
  if (b.open <= 0 || b.close <= b.open) return false;
  const avg = avgVolume(bars, i, VOLUME_AVG_DAYS);
  if (avg === null || avg <= 0) return false;
  return (b.close - b.open) / b.open >= LONG_BULL_BODY && b.volume >= avg * LONG_BULL_VOLUME;
}

export function isBullishEngulfing(bars: OhlcvBar[], i: number): boolean {
  if (i < 1) return false;
  const p = bars[i - 1];
  const c = bars[i];
  return (
    p.close < p.open &&
    c.close > c.open &&
    c.open <= p.close &&
    c.close >= p.open &&
    c.close - c.open > p.open - p.close
  );
}

export function isBearishEngulfing(bars: OhlcvBar[], i: number): boolean {
  if (i < 1) return false;
  const p = bars[i - 1];
  const c = bars[i];
  return (
    p.close > p.open &&
    c.close < c.open &&
    c.open >= p.close &&
    c.close <= p.open &&
    c.open - c.close > p.close - p.open
  );
}

/** 하루에 여러 패턴이 겹치면 의미가 큰 순서(장대양봉 > 장악형 > 망치형)로 하나만 */
export function detectCandlePatterns(bars: OhlcvBar[], fromIndex = 0): PatternHit[] {
  const hits: PatternHit[] = [];
  for (let i = Math.max(0, fromIndex); i < bars.length; i++) {
    const pattern: CandlePattern | null = isLongBull(bars, i)
      ? "LONG_BULL"
      : isBullishEngulfing(bars, i)
        ? "BULLISH_ENGULFING"
        : isBearishEngulfing(bars, i)
          ? "BEARISH_ENGULFING"
          : isHammer(bars, i)
            ? "HAMMER"
            : null;
    if (pattern) hits.push({ time: bars[i].time, pattern, bars_ago: bars.length - 1 - i });
  }
  return hits;
}

export function patternMarkers(hits: PatternHit[]): ChartMarker[] {
  return hits.map((h) => {
    const bearish = h.pattern === "BEARISH_ENGULFING";
    return {
      time: h.time,
      position: bearish ? "aboveBar" : "belowBar",
      shape: bearish ? "arrowDown" : h.pattern === "HAMMER" ? "circle" : "arrowUp",
      color: bearish ? DOWN_COLOR : UP_COLOR,
      text: PATTERN_LABEL[h.pattern],
    };
  });
}
