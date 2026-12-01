import { describe, expect, it } from "vitest";
import { baseBarIndex, findSurgeCandle, surgeFacts } from "@/lib/analysis/surgeCandle";
import { bar, dayOf } from "./helpers";

/** 20일 동안 100원·거래량 100으로 잔잔하다가 21번째 날(i=20)에 last 봉 */
function withLast(open: number, close: number, volume: number) {
  const base = Array.from({ length: 20 }, (_, i) => bar(i, 100, 101, 99, 100, 100));
  return [...base, bar(20, open, Math.max(open, close) + 1, Math.min(open, close) - 1, close, volume)];
}

describe("급등 장대양봉", () => {
  const today = dayOf(21); // 마지막 봉(i=20)이 "전 거래일"

  it("전 거래일 +12%, 몸통 +7%, 거래량 3배면 찾음", () => {
    const hit = findSurgeCandle(withLast(105, 112, 300), today);
    expect(hit).toEqual({
      date: dayOf(20),
      close: 112,
      prev_close: 100,
      change_pct: 12,
      body_pct: 6.7,
      volume_ratio: 3,
    });
  });

  it("10% 미만 상승은 장대양봉이어도 제외", () => {
    expect(findSurgeCandle(withLast(100, 109, 300), today)).toBeNull();
  });

  it("갭 상승으로 10% 넘게 올라도 몸통이 5% 미만이면 제외", () => {
    expect(findSurgeCandle(withLast(110, 113, 300), today)).toBeNull();
  });

  it("거래량이 평소 1.5배에 못 미치면 제외", () => {
    expect(findSurgeCandle(withLast(100, 115, 140), today)).toBeNull();
  });

  it("장중이라 오늘 봉이 있어도 그 전날 봉으로 판정", () => {
    const bars = [...withLast(100, 115, 300), bar(21, 115, 116, 110, 111, 50)];
    expect(baseBarIndex(bars, today)).toBe(20);
    expect(findSurgeCandle(bars, today)?.date).toBe(dayOf(20));
  });

  it("AI 에 줄 사실 문장에 수치가 모두 들어감", () => {
    const hit = findSurgeCandle(withLast(105, 112, 300), today)!;
    const facts = surgeFacts(hit, -2.5);
    expect(facts.join(" ")).toContain("+12%");
    expect(facts.join(" ")).toContain("3배");
    expect(facts.at(-1)).toBe("오늘 현재 등락률 -2.5%");
  });
});
