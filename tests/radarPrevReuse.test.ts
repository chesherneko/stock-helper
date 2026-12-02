import { describe, expect, it } from "vitest";
import { listedBeforeDayEnd } from "@/lib/services/radarDart";
import { prevWeekday } from "@/lib/time/kst";
import type { ScanRow } from "@/lib/repo/radar";

const scan = (updated_at: string) => ({ target_date: "20261127", updated_at }) as ScanRow;

describe("전일 공시: 오늘 화면에서 훑은 기록 이어 쓰기", () => {
  it("그날 안(KST)에 마지막으로 훑었으면 하루가 끝난 뒤 한 번 더 커서 뒤만 훑음", () => {
    expect(listedBeforeDayEnd(scan("2026-11-27T06:30:00Z"))).toBe(true); // 15:30 KST
    expect(listedBeforeDayEnd(scan("2026-11-27T14:59:59Z"))).toBe(true); // 23:59 KST
  });
  it("자정 뒤에 훑었으면 다시 부르지 않음", () => {
    expect(listedBeforeDayEnd(scan("2026-11-27T15:00:00Z"))).toBe(false); // 11/28 00:00 KST
    expect(listedBeforeDayEnd(scan("2026-11-30T00:10:00Z"))).toBe(false);
  });
  it("월요일의 전일은 금요일 (오늘 화면이 쓰던 같은 날짜 기록)", () => {
    expect(prevWeekday("20261130")).toBe("20261127");
  });
});
