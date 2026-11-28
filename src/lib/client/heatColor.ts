/**
 * 국내 표준 발산형 히트맵 색: 진한 파랑 → 회색(보합 #6B7280) → 진한 빨강.
 * saturationPct 에서 색이 가장 진해집니다 (코스피 5%, 코스닥 10%).
 */
const GRAY = [0x6b, 0x72, 0x80];
const UP = [0xe5, 0x39, 0x35]; // #E53935
const UP_DEEP = [0xb7, 0x1c, 0x1c];
const DOWN = [0x1e, 0x88, 0xe5]; // #1E88E5
const DOWN_DEEP = [0x0d, 0x47, 0xa1];

function mix(a: number[], b: number[], t: number): string {
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export function heatColor(changePct: number, saturationPct: number): string {
  if (!Number.isFinite(changePct) || changePct === 0 || saturationPct <= 0) return mix(GRAY, GRAY, 0);
  const t = Math.min(1, Math.abs(changePct) / saturationPct);
  const [base, deep] = changePct > 0 ? [UP, UP_DEEP] : [DOWN, DOWN_DEEP];
  return t <= 0.5 ? mix(GRAY, base, t / 0.5) : mix(base, deep, (t - 0.5) / 0.5);
}

export const SATURATION_PCT = { KOSPI: 5, KOSDAQ: 10 } as const;
