import { describe, expect, it } from "vitest";
import { parseNaverMarketCap } from "@/lib/adapters/marketData";

describe("네이버 시가총액 읽기", () => {
  it("목록 형식(marketValueHangeul)", () => {
    expect(parseNaverMarketCap({ marketValueHangeul: "45조 1,234억원" })).toBe(45e12 + 1234e8);
  });
  it("종목 요약(integration) 형식의 totalInfos 시총", () => {
    expect(parseNaverMarketCap({ totalInfos: [{ code: "lastClosePrice", key: "전일", value: "1,000" }, { code: "marketValue", key: "시총", value: "1조 2,345억" }] })).toBe(1e12 + 2345e8);
  });
  it("없으면 null", () => {
    expect(parseNaverMarketCap({ stockName: "x" })).toBeNull();
  });
});
