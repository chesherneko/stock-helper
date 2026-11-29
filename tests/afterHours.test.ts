import { describe, expect, it } from "vitest";
import type { AfterHoursItem } from "@/types";
import {
  parseAfterHoursQuote,
  parseStoredAfterHours,
  parseUpList,
  pickAfterHoursTop,
  type Candidate,
} from "@/lib/briefing/afterHours";
import { parseStoredBriefing } from "@/lib/briefing/compose";

const item = (code: string, rate: number, market: AfterHoursItem["market"] = "KOSPI"): AfterHoursItem => ({
  stock_code: code,
  stock_name: code,
  market,
  price: 1000,
  change_rate: rate,
});

const samsung: Candidate = { stock_code: "005930", stock_name: "삼성전자", market: "KOSPI" };

describe("전일 상승 상위 후보 목록", () => {
  it("개별 주식만 남기고 영문 혼합 코드는 대문자로", () => {
    const json = {
      stocks: [
        { itemCode: "123450", stockName: "알파바이오", stockEndType: "stock" },
        { itemCode: "069500", stockName: "KODEX 200", stockEndType: "etf" },
        { itemCode: "0004v0", stockName: "새상장", stockEndType: "stock" },
        { itemCode: "999990", stockName: "테스트스팩1호", stockEndType: "stock" },
      ],
    };
    expect(parseUpList(json, "KOSDAQ")).toEqual([
      { stock_code: "123450", stock_name: "알파바이오", market: "KOSDAQ" },
      { stock_code: "0004V0", stock_name: "새상장", market: "KOSDAQ" },
    ]);
    expect(() => parseUpList({ error: 1 }, "KOSPI")).toThrow();
  });
});

describe("시간외 단일가", () => {
  it("시간외 가격을 정규장 종가와 비교해 등락률을 계산한다", () => {
    const json = {
      closePrice: "100,000",
      overMarketPriceInfo: { tradingSessionType: "AFTER_MARKET", overMarketStatus: "CLOSE", overPrice: "104,550" },
    };
    expect(parseAfterHoursQuote(json, samsung)).toEqual({ ...samsung, price: 104_550, change_rate: 4.55 });
  });

  it("시간외 정보가 없거나 장전 시간외면 null", () => {
    expect(parseAfterHoursQuote({ closePrice: "100" }, samsung)).toBeNull();
    expect(
      parseAfterHoursQuote({ closePrice: "100", overMarketPriceInfo: { tradingSessionType: "PRE_MARKET", overPrice: "110" } }, samsung),
    ).toBeNull();
    expect(
      parseAfterHoursQuote({ closePrice: "-", overMarketPriceInfo: { tradingSessionType: "AFTER_MARKET", overPrice: "110" } }, samsung),
    ).toBeNull();
  });

  it("상승 종목만 등락률 순 TOP 5", () => {
    const top = pickAfterHoursTop([
      item("A00001", 3),
      item("A00002", 9),
      item("A00003", -1),
      item("A00004", 0),
      item("B00001", 9, "KOSDAQ"),
      item("B00002", 5, "KOSDAQ"),
      item("B00003", 1, "KOSDAQ"),
      item("B00004", 2, "KOSDAQ"),
      item("A00002", 1), // 같은 종목 중복 → 처음 것만
    ]);
    expect(top.map((i) => i.stock_code)).toEqual(["A00002", "B00001", "B00002", "A00001", "B00004"]);
  });

  it("저장된 값 검증: 형식이 다르면 버리고 최대 5개", () => {
    expect(parseStoredAfterHours(undefined)).toEqual([]);
    expect(parseStoredAfterHours([item("A00001", 3), { stock_code: "bad" }, ...Array(6).fill(item("A00002", 1))])).toHaveLength(5);
  });

  it("시간외 칸이 없는 옛 브리핑도 빈 목록으로 읽힌다", () => {
    const b = parseStoredBriefing({ mood_level: "NEUTRAL", mood_one_line: "보합" }, "2026-11-27");
    expect(b?.after_hours_top).toEqual([]);
  });
});
