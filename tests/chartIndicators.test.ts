import { describe, expect, it } from "vitest";
import { bandBreaks, bollinger, findCrosses, maAlignment, sma } from "@/lib/analysis/chartIndicators";
import { flatBars } from "./helpers";

describe("이동평균", () => {
  it("단순이동평균은 앞쪽 period-1 개를 건너뛴다", () => {
    const bars = flatBars([1, 2, 3, 4, 5]);
    expect(sma(bars, 3).map((p) => p.value)).toEqual([2, 3, 4]);
    expect(sma(bars, 3)[0].time).toBe(bars[2].time);
    expect(sma(bars, 0)).toEqual([]);
  });

  it("골든크로스·데드크로스를 찾는다", () => {
    const bars = flatBars([10, 10, 10, 10, 20, 20, 5, 5]);
    const events = findCrosses(bars, sma(bars, 1), sma(bars, 3));
    expect(events.map((e) => [e.kind, e.time])).toEqual([
      ["GOLDEN", bars[4].time],
      ["DEAD", bars[6].time],
    ]);
    expect(events[1].bars_ago).toBe(1);
  });

  it("정배열·역배열·혼조", () => {
    expect(maAlignment([50, 40, 30, 20]).alignment).toBe("BULL");
    expect(maAlignment([20, 30, 40, 50]).alignment).toBe("BEAR");
    expect(maAlignment([50, 30, 40, 20]).alignment).toBe("MIXED");
    // 120일선이 아직 없으면 나머지 3개로 판단
    expect(maAlignment([50, 40, 30, undefined])).toEqual({ alignment: "BULL", used: 3 });
    expect(maAlignment([50, 40, undefined, undefined])).toEqual({ alignment: "MIXED", used: 2 });
  });
});

describe("볼린저 밴드", () => {
  it("중심선 ± 2 모표준편차", () => {
    const bars = flatBars([2, 4, 4, 4, 5, 5, 7, 9]); // 평균 5, 모표준편차 2
    const bb = bollinger(bars, 8, 2);
    expect(bb.middle).toEqual([{ time: bars[7].time, value: 5 }]);
    expect(bb.upper[0].value).toBe(9);
    expect(bb.lower[0].value).toBe(1);
  });

  it("상단 돌파·하단 이탈은 연속 구간의 첫날만", () => {
    const closes = [...Array<number>(20).fill(100), 130, 131, 100, 60];
    const bars = flatBars(closes);
    const events = bandBreaks(bars, bollinger(bars));
    expect(events.map((e) => [e.kind, e.time])).toEqual([
      ["BREAK_UP", bars[20].time],
      ["BREAK_DOWN", bars[23].time],
    ]);
  });
});
