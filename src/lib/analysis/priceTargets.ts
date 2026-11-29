/**
 * [Phase 6] 나만의 기준선(목표가·손절가) 판정 — 순수 함수 (화면·차트가 함께 씀)
 */

export interface TargetCheck {
  /** 현재가가 목표가 이상 */
  targetHit: boolean;
  /** 현재가가 손절가 이하 */
  stopHit: boolean;
  /** 현재가 → 목표가까지 % (목표가 없으면 null) */
  targetGapPct: number | null;
  /** 현재가 → 손절가까지 % (손절가 없으면 null) */
  stopGapPct: number | null;
}

function gap(price: number, level: number | null | undefined): number | null {
  if (!level || !(price > 0)) return null;
  return Math.round(((level - price) / price) * 1000) / 10;
}

export function checkTargets(
  price: number | null | undefined,
  target: number | null | undefined,
  stop: number | null | undefined,
): TargetCheck {
  const p = price ?? 0;
  return {
    targetHit: p > 0 && !!target && p >= target,
    stopHit: p > 0 && !!stop && p <= stop,
    targetGapPct: gap(p, target),
    stopGapPct: gap(p, stop),
  };
}

/** 목표가 쪽 쉬운 문장: "11.4% 더 오르면 도달" / "도달 (현재가가 2.1% 위)" */
export function describeTarget(c: TargetCheck): string | null {
  if (c.targetGapPct === null) return null;
  if (c.targetHit) {
    return c.targetGapPct === 0 ? "도달" : `도달 (현재가가 ${Math.abs(c.targetGapPct).toFixed(1)}% 위)`;
  }
  return `${c.targetGapPct.toFixed(1)}% 더 오르면 도달`;
}

/** 손절가 쪽 쉬운 문장: "5.3% 더 내리면 이탈" / "이탈 (현재가가 1.2% 아래)" */
export function describeStop(c: TargetCheck): string | null {
  if (c.stopGapPct === null) return null;
  if (c.stopHit) {
    return c.stopGapPct === 0 ? "닿음" : `이탈 (현재가가 ${Math.abs(c.stopGapPct).toFixed(1)}% 아래)`;
  }
  return `${Math.abs(c.stopGapPct).toFixed(1)}% 더 내리면 이탈`;
}

/** +4.2% / -2.8% / 0.0% */
export function formatGap(v: number): string {
  const s = Math.abs(v).toFixed(1);
  return v > 0 ? `+${s}%` : v < 0 ? `-${s}%` : `${s}%`;
}
