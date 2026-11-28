import type { ChartMarker, OhlcvBar } from "@/types";

/** [Phase 3] 망치형, 장대양봉, 상승/하락 장악형 감지 */
export type CandlePattern = "HAMMER" | "LONG_BULL" | "BULLISH_ENGULFING" | "BEARISH_ENGULFING";
export type CandlePatternFn = (bars: OhlcvBar[]) => (ChartMarker & { pattern: CandlePattern })[];
