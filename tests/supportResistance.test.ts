import { describe, expect, it } from "vitest";
import type { OhlcvBar } from "@/types";
import {
  clusterPivots,
  findPivots,
  roundToTick,
  supportResistanceLevels,
  tickSize,
  volumeProfile,
} from "@/lib/analysis/supportResistance";
import { bar } from "./helpers";

/** 12봉 주기 삼각파: 6·18·30번 봉이 고점(고가 11,050), 12·24번 봉이 저점(저가 8,950) */
function zigzag(n = 40): OhlcvBar[] {
  return Array.from({ length: n }, (_, i) => {
    const phase = i % 12;
    const tri = phase <= 6 ? phase / 3 - 1 : 1 - (phase - 6) / 3;
    const p = 10_000 + 1_000 * tri;
    return bar(i, p - 20, p + 50, p - 50, p + 20);
  });
}

describe("호가 단위", () => {
  it("가격대별 호가 단위", () => {
    expect(tickSize(1_500)).toBe(1);
    expect(tickSize(4_999)).toBe(5);
    expect(tickSize(15_000)).toBe(10);
    expect(tickSize(30_000)).toBe(50);
    expect(tickSize(150_000)).toBe(100);
    expect(tickSize(300_000)).toBe(500);
    expect(tickSize(800_000)).toBe(1_000);
  });

  it("호가 단위로 반올림", () => {
    expect(roundToTick(71_234)).toBe(71_200);
    expect(roundToTick(12_345)).toBe(12_350);
  });
});

describe("피벗 · 지지·저항", () => {
  it("좌우 5봉 기준 피벗 고점·저점을 찾는다", () => {
    const pivots = findPivots(zigzag());
    expect(pivots.filter((p) => p.type === "HIGH").map((p) => p.index)).toEqual([6, 18, 30]);
    expect(pivots.filter((p) => p.type === "LOW").map((p) => p.index)).toEqual([12, 24]);
  });

  it("±2% 안의 피벗을 하나로 묶는다", () => {
    const clusters = clusterPivots([
      { index: 1, price: 100, type: "LOW" },
      { index: 5, price: 101.5, type: "LOW" },
      { index: 9, price: 120, type: "HIGH" },
    ]);
    expect(clusters).toHaveLength(2);
    expect(clusters[0].prices).toEqual([100, 101.5]);
    expect(clusters[0].lastIndex).toBe(5);
  });

  it("현재가 위는 저항, 아래는 지지로 이름을 붙인다", () => {
    const levels = supportResistanceLevels(zigzag(), 10_020);
    expect(levels).toEqual([
      { price: 11_050, kind: "RESISTANCE", touches: 3, distance_pct: 10.3, label: "1차 저항" },
      { price: 8_950, kind: "SUPPORT", touches: 2, distance_pct: -10.7, label: "1차 지지" },
    ]);
  });

  it("봉이 너무 적으면 빈 배열", () => {
    expect(supportResistanceLevels(zigzag(8), 10_000)).toEqual([]);
  });
});

describe("매물대", () => {
  it("거래량을 가격 구간에 겹친 길이만큼 나눠 쌓는다", () => {
    const bars = [bar(0, 100, 200, 100, 150, 1_000), bar(1, 150, 150, 150, 150, 500)];
    const vp = volumeProfile(bars, 2)!;
    expect(vp.buckets.map((b) => b.volume)).toEqual([500, 1_000]);
    expect(vp.max_index).toBe(1);
    expect(vp.buckets.reduce((s, b) => s + b.volume, 0)).toBe(1_500);
  });

  it("가격 폭이 없으면 null", () => {
    expect(volumeProfile([bar(0, 100, 100, 100, 100)])).toBeNull();
  });
});
