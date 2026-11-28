import type { FinancialPeriodRow, SignalLevel } from "@/types";

/**
 * [Phase 2] 규칙 기반 재무 신호등 (SPEC 기능 5).
 * - RED: 3년 연속 영업적자 / 자본잠식 징후 / 부채비율 300% 초과 + 영업적자
 * - YELLOW: 최근 영업적자 전환 또는 매출 급감
 * - GREEN: 영업이익 흑자 유지 + 안정적 부채·유동성
 */
export type FinancialSignalFn = (annual: FinancialPeriodRow[]) => {
  level: SignalLevel;
  reasons: string[];
};

export const SIGNAL_LABELS: Record<SignalLevel, string> = {
  GREEN: "🟢 재무 안정",
  YELLOW: "🟡 실적 부진",
  RED: "🔴 상폐·자금난 주의",
};
