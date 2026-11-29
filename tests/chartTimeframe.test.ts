import { describe, expect, it } from "vitest";
import type { OhlcvBar } from "@/types";
import { barsForRange, parseRange, toWeeklyBars, weekKey, weekOfMonthLabel } from "@/lib/analysis/chartTimeframe";

const d = (time: string, open: number, high: number, low: number, close: number, volume: number): OhlcvBar => ({
  time,
  open,
  high,
  low,
  close,
  volume,
});

describe("일봉 → 주봉", () => {
  it("그 주의 월요일을 주 키로 쓴다 (일요일은 앞 주)", () => {
    expect(weekKey("2026-11-25")).toBe("2026-11-23"); // 수
    expect(weekKey("2026-11-23")).toBe("2026-11-23"); // 월
    expect(weekKey("2026-11-29")).toBe("2026-11-23"); // 일
    expect(weekKey("2027-01-01")).toBe("2026-12-28"); // 해를 넘는 주
  });

  it("시가=첫날 시가, 고가=최고, 저가=최저, 종가=마지막날 종가, 거래량=합", () => {
    const daily = [
      d("2026-11-24", 100, 110, 95, 105, 10),
      d("2026-11-23", 98, 102, 97, 100, 5), // 순서가 섞여 들어와도 정렬
      d("2026-11-27", 106, 120, 104, 118, 20),
      d("2026-11-30", 118, 119, 90, 92, 7),
    ];
    expect(toWeeklyBars(daily)).toEqual([d("2026-11-23", 98, 120, 95, 118, 35), d("2026-11-30", 118, 119, 90, 92, 7)]);
  });

  it("입력 배열을 바꾸지 않는다", () => {
    const daily = [d("2026-11-23", 1, 2, 1, 2, 1), d("2026-11-24", 2, 3, 1, 3, 1)];
    const copy = structuredClone(daily);
    toWeeklyBars(daily);
    expect(daily).toEqual(copy);
  });

  it("기간 값 해석과 주봉 선택", () => {
    expect(parseRange("1Y")).toBe("1y");
    expect(parseRange("w")).toBe("weekly");
    expect(parseRange("abc")).toBe("6m");
    expect(parseRange(null)).toBe("6m");
    const daily = [d("2026-11-23", 1, 2, 1, 2, 1), d("2026-11-24", 2, 3, 1, 3, 1)];
    expect(barsForRange(daily, "3m")).toBe(daily);
    expect(barsForRange(daily, "weekly")).toHaveLength(1);
  });

  it("주차 이름은 목요일이 속한 달 기준", () => {
    expect(weekOfMonthLabel(2026, 3, 30)).toBe("2026년 4월 첫째 주");
    expect(weekOfMonthLabel(2026, 11, 23)).toBe("2026년 11월 넷째 주");
  });
});
