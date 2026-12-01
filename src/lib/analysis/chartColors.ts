/** 국내 증시 색상 표준 (SPEC 1.2) + 차트 보조선 색 */
export const UP_COLOR = "#E53935";
export const DOWN_COLOR = "#1E88E5";
export const FLAT_COLOR = "#6B7280";

/** 이동평균선: 빨강·파랑과 헷갈리지 않는 색 */
export const MA_COLORS: Record<number, string> = {
  5: "#F59E0B", // 주황
  20: "#10B981", // 초록
  60: "#8B5CF6", // 보라
  120: "#64748B", // 회청
};

export const BB_COLORS = { middle: "#F59E0B", band: "#8B5CF6" };
export const LEVEL_COLORS = { RESISTANCE: UP_COLOR, SUPPORT: DOWN_COLOR };

/** 하단 보조지표: 스토캐스틱 %K(진한 주황) · %D(보라 점선), RSI(청록) */
export const OSC_COLORS = {
  stochK: "#EA580C",
  stochD: "#8B5CF6",
  rsi: "#0891B2",
  /** 50 중립선 */
  mid: "#9CA3AF",
};
