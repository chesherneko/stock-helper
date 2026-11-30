import { describe, expect, it } from "vitest";
import { classifyGrowthDisclosure } from "@/lib/analysis/growthDisclosures";
import { parseNaverMarketCap } from "@/lib/adapters/marketData";

describe("고성장주 최근 공시 종류 나누기", () => {
  it("공시 레이더 후보(큰 계약·자사주 등)는 눈여겨볼 공시", () => {
    expect(classifyGrowthDisclosure("단일판매ㆍ공급계약체결", "012450")).toBe("NOTABLE");
    expect(classifyGrowthDisclosure("주요사항보고서(자기주식취득결정)", "012450")).toBe("NOTABLE");
  });
  it("정기보고서·잠정실적은 실적·정기보고", () => {
    expect(classifyGrowthDisclosure("분기보고서 (2026.09)", "012450")).toBe("EARNINGS");
    expect(classifyGrowthDisclosure("연결재무제표기준영업(잠정)실적(공정공시)", "012450")).toBe("EARNINGS");
  });
  it("임원·주요주주 소유 보고는 지분 변동", () => {
    expect(classifyGrowthDisclosure("임원ㆍ주요주주특정증권등소유상황보고서", "012450")).toBe("STAKE");
    expect(classifyGrowthDisclosure("주식등의대량보유상황보고서(일반)", "012450")).toBe("STAKE");
  });
  it("그 밖은 기타", () => {
    expect(classifyGrowthDisclosure("기업설명회(IR)개최(안내공시)", "012450")).toBe("OTHER");
  });
});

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
