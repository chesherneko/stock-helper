import { describe, expect, it } from "vitest";
import {
  detectCandlePatterns,
  isBearishEngulfing,
  isBullishEngulfing,
  isHammer,
  isLongBull,
  patternMarkers,
} from "@/lib/analysis/candlePatterns";
import { bar } from "./helpers";

describe("캔들 패턴", () => {
  it("상승 장악형: 전날 음봉을 오늘 양봉 몸통이 감쌈", () => {
    const bars = [bar(0, 100, 101, 94, 95), bar(1, 94, 103, 93, 102)];
    expect(isBullishEngulfing(bars, 1)).toBe(true);
    expect(isBearishEngulfing(bars, 1)).toBe(false);
  });

  it("하락 장악형: 전날 양봉을 오늘 음봉 몸통이 감쌈", () => {
    const bars = [bar(0, 95, 101, 94, 100), bar(1, 101, 102, 93, 94)];
    expect(isBearishEngulfing(bars, 1)).toBe(true);
    expect(isBullishEngulfing(bars, 1)).toBe(false);
  });

  it("장대양봉: 몸통 5% 이상 + 거래량이 20일 평균의 1.5배 이상", () => {
    const base = Array.from({ length: 20 }, (_, i) => bar(i, 100, 101, 99, 100, 100));
    expect(isLongBull([...base, bar(20, 100, 107, 100, 106, 200)], 20)).toBe(true);
    expect(isLongBull([...base, bar(20, 100, 107, 100, 106, 140)], 20)).toBe(false); // 거래량 부족
    expect(isLongBull([...base, bar(20, 100, 104, 100, 103, 300)], 20)).toBe(false); // 몸통 3%
    expect(isLongBull([...base.slice(0, 10), bar(10, 100, 107, 100, 106, 900)], 10)).toBe(false); // 20일 평균 없음
  });

  it("망치형: 하락 흐름 중 아래꼬리가 몸통의 2배 이상", () => {
    const hammer = bar(5, 100, 101.2, 97, 101);
    const down = [110, 108, 106, 104, 102].map((c, i) => bar(i, c + 1, c + 1, c, c));
    expect(isHammer([...down, hammer], 5)).toBe(true);
    const up = [90, 92, 94, 96, 98].map((c, i) => bar(i, c - 1, c, c - 1, c));
    expect(isHammer([...up, hammer], 5)).toBe(false); // 상승 흐름에서는 아님
  });

  it("여러 패턴이 겹치면 장대양봉을 우선하고, 표시는 국내 색상 규칙을 따른다", () => {
    const base = Array.from({ length: 19 }, (_, i) => bar(i, 100, 101, 99, 100, 100));
    const bars = [...base, bar(19, 101, 101, 94, 95, 100), bar(20, 94, 103, 93, 102, 400)];
    expect(isBullishEngulfing(bars, 20)).toBe(true);
    expect(detectCandlePatterns(bars, 20)).toEqual([{ time: bars[20].time, pattern: "LONG_BULL", bars_ago: 0 }]);

    const markers = patternMarkers([
      { time: "2026-01-01", pattern: "BEARISH_ENGULFING", bars_ago: 1 },
      { time: "2026-01-02", pattern: "HAMMER", bars_ago: 0 },
    ]);
    expect(markers[0]).toMatchObject({ position: "aboveBar", color: "#1E88E5", text: "하락 장악형" });
    expect(markers[1]).toMatchObject({ position: "belowBar", shape: "circle", color: "#E53935", text: "망치형" });
  });
});
