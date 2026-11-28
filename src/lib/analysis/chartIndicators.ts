import type { LinePoint, OhlcvBar } from "@/types";

/** [Phase 3] 이동평균(5·20·60·120), 볼린저 밴드(20, ±2σ) 계산 함수 시그니처 */
export type MovingAverageFn = (bars: OhlcvBar[], period: number) => LinePoint[];
export type BollingerFn = (
  bars: OhlcvBar[],
  period?: number,
  k?: number,
) => { upper: LinePoint[]; middle: LinePoint[]; lower: LinePoint[] };

export const MA_PERIODS = [5, 20, 60, 120] as const;
