import type { OhlcvBar, PriceLevel, VolumeProfile, VolumeProfileBucket } from "@/types";

/**
 * [Phase 3] 수평 지지·저항 & 매물대 (모두 코드 계산)
 * 1) 좌우 5봉 피벗 고점·저점 추출
 * 2) 가격 차이 ±2% 안에 2번 이상 모인 가격대를 묶어 주요 수평선 최대 5개
 * 3) 현재가보다 위 = 저항, 아래 = 지지
 * 4) 6개월 최고가~최저가를 18구간으로 나눠 가격대별 누적 거래량(매물대)
 */

export const PIVOT_WINDOW = 5;
export const CLUSTER_TOLERANCE = 0.02;
export const MIN_TOUCHES = 2;
export const MAX_LEVELS = 5;
export const PROFILE_BUCKETS = 18;

export interface Pivot {
  index: number;
  price: number;
  type: "HIGH" | "LOW";
}

/** 좌우 window 봉보다 높은(낮은) 봉. 같은 값이 이어지면 첫 봉만 인정 */
export function findPivots(bars: OhlcvBar[], window = PIVOT_WINDOW): Pivot[] {
  const pivots: Pivot[] = [];
  for (let i = window; i < bars.length - window; i++) {
    let isHigh = true;
    let isLow = true;
    for (let j = i - window; j <= i + window; j++) {
      if (j === i) continue;
      const before = j < i;
      if (before ? bars[j].high >= bars[i].high : bars[j].high > bars[i].high) isHigh = false;
      if (before ? bars[j].low <= bars[i].low : bars[j].low < bars[i].low) isLow = false;
      if (!isHigh && !isLow) break;
    }
    if (isHigh) pivots.push({ index: i, price: bars[i].high, type: "HIGH" });
    if (isLow) pivots.push({ index: i, price: bars[i].low, type: "LOW" });
  }
  return pivots;
}

/** 한국거래소 호가 단위 (2023년 개편 기준) */
export function tickSize(price: number): number {
  if (price < 2_000) return 1;
  if (price < 5_000) return 5;
  if (price < 20_000) return 10;
  if (price < 50_000) return 50;
  if (price < 200_000) return 100;
  if (price < 500_000) return 500;
  return 1_000;
}

export function roundToTick(price: number): number {
  const t = tickSize(price);
  return Math.round(price / t) * t;
}

interface Cluster {
  prices: number[];
  lastIndex: number;
}

/** 가격순으로 훑으며 묶음 평균 대비 tolerance 이내면 같은 가격대로 묶기 */
export function clusterPivots(pivots: Pivot[], tolerance = CLUSTER_TOLERANCE): Cluster[] {
  const sorted = [...pivots].sort((a, b) => a.price - b.price);
  const clusters: Cluster[] = [];
  for (const p of sorted) {
    const c = clusters[clusters.length - 1];
    if (c) {
      const mean = c.prices.reduce((s, v) => s + v, 0) / c.prices.length;
      if (Math.abs(p.price - mean) / mean <= tolerance) {
        c.prices.push(p.price);
        c.lastIndex = Math.max(c.lastIndex, p.index);
        continue;
      }
    }
    clusters.push({ prices: [p.price], lastIndex: p.index });
  }
  return clusters;
}

/** 주요 수평선 (현재가에서 가까운 순 정렬 후 1차·2차… 이름 붙임) */
export function supportResistanceLevels(bars: OhlcvBar[], lastClose: number): PriceLevel[] {
  if (bars.length < PIVOT_WINDOW * 2 + 1 || lastClose <= 0) return [];
  const clusters = clusterPivots(findPivots(bars))
    .filter((c) => c.prices.length >= MIN_TOUCHES)
    // 많이 닿은 가격대 우선, 같으면 최근에 닿은 가격대 우선
    .sort((a, b) => b.prices.length - a.prices.length || b.lastIndex - a.lastIndex)
    .slice(0, MAX_LEVELS);

  const levels = clusters.map((c) => {
    const price = roundToTick(c.prices.reduce((s, v) => s + v, 0) / c.prices.length);
    return {
      price,
      kind: price > lastClose ? ("RESISTANCE" as const) : ("SUPPORT" as const),
      touches: c.prices.length,
      distance_pct: round1(((price - lastClose) / lastClose) * 100),
    };
  });

  // 같은 가격으로 반올림된 선은 하나로
  const unique = levels.filter((l, i) => levels.findIndex((x) => x.price === l.price) === i);
  const res = unique.filter((l) => l.kind === "RESISTANCE").sort((a, b) => a.price - b.price);
  const sup = unique.filter((l) => l.kind === "SUPPORT").sort((a, b) => b.price - a.price);
  return [
    ...res.map((l, i) => ({ ...l, label: `${i + 1}차 저항` })),
    ...sup.map((l, i) => ({ ...l, label: `${i + 1}차 지지` })),
  ];
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * 매물대: 각 봉의 거래량을 그 봉의 저가~고가에 걸친 구간들에 겹친 길이만큼 나눠 쌓습니다.
 * (종가 한 점에 몰아넣는 것보다 실제 거래된 가격대를 더 잘 반영)
 */
export function volumeProfile(bars: OhlcvBar[], bucketCount = PROFILE_BUCKETS): VolumeProfile | null {
  if (!bars.length || bucketCount <= 0) return null;
  const lo = Math.min(...bars.map((b) => b.low));
  const hi = Math.max(...bars.map((b) => b.high));
  if (!(hi > lo)) return null;
  const step = (hi - lo) / bucketCount;
  const buckets: VolumeProfileBucket[] = Array.from({ length: bucketCount }, (_, i) => ({
    price_from: lo + step * i,
    price_to: i === bucketCount - 1 ? hi : lo + step * (i + 1),
    volume: 0,
  }));
  for (const b of bars) {
    if (b.volume <= 0) continue;
    const range = b.high - b.low;
    if (range <= 0) {
      const idx = Math.min(bucketCount - 1, Math.floor((b.close - lo) / step));
      buckets[idx].volume += b.volume;
      continue;
    }
    const first = Math.max(0, Math.floor((b.low - lo) / step));
    const last = Math.min(bucketCount - 1, Math.floor((b.high - lo) / step));
    for (let i = first; i <= last; i++) {
      const overlap = Math.min(b.high, buckets[i].price_to) - Math.max(b.low, buckets[i].price_from);
      if (overlap > 0) buckets[i].volume += (b.volume * overlap) / range;
    }
  }
  let maxIndex = 0;
  buckets.forEach((bk, i) => {
    bk.volume = Math.round(bk.volume);
    bk.price_from = roundToTick(bk.price_from);
    bk.price_to = roundToTick(bk.price_to);
    if (bk.volume > buckets[maxIndex].volume) maxIndex = i;
  });
  return { buckets, max_index: maxIndex };
}
