import type { OhlcvBar, PriceLevel, VolumeProfileBucket } from "@/types";

/** [Phase 3] 좌우 5봉 피벗 → ±1.5~2% 클러스터링 → 수평선 4~5개, 15~20구간 매물대 */
export type SupportResistanceFn = (bars: OhlcvBar[]) => PriceLevel[];
export type VolumeProfileFn = (bars: OhlcvBar[], buckets: number) => VolumeProfileBucket[];

export const PIVOT_WINDOW = 5;
