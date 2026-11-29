import { describe, expect, it } from "vitest";
import { mapKindIndustryToSector, parseKindTable } from "@/lib/adapters/krxKind";

describe("KIND 업종 → 섹터", () => {
  it("주요제품 키워드를 업종보다 먼저 본다", () => {
    expect(mapKindIndustryToSector("특수 목적용 기계 제조업", "반도체 검사장비")).toBe("반도체");
    expect(mapKindIndustryToSector("특수 목적용 기계 제조업", "2차전지 조립 장비")).toBe("2차전지");
    expect(mapKindIndustryToSector("특수 목적용 기계 제조업", "굴착기")).toBe("건설·기계");
  });

  it("제품이 없으면 업종으로 분류한다", () => {
    expect(mapKindIndustryToSector("반도체 제조업")).toBe("반도체");
    expect(mapKindIndustryToSector("의약품 제조업")).toBe("바이오");
    expect(mapKindIndustryToSector("자동차용 엔진 및 자동차 제조업")).toBe("자동차");
    expect(mapKindIndustryToSector("소프트웨어 개발 및 공급업")).toBe("IT·통신");
    expect(mapKindIndustryToSector("1차 철강 제조업")).toBe("철강·화학·소재");
  });

  it("지주회사는 제품보다 먼저 금융·지주", () => {
    expect(mapKindIndustryToSector("회사 본부 및 경영 컨설팅 서비스업", "반도체 소재")).toBe("금융·지주");
    expect(mapKindIndustryToSector("기타 전문 서비스업", "지주회사")).toBe("금융·지주");
  });

  it("아무것도 맞지 않으면 기타", () => {
    expect(mapKindIndustryToSector("")).toBe("기타");
    expect(mapKindIndustryToSector("알 수 없는 업종", "알 수 없는 제품")).toBe("기타");
  });
});

describe("KIND 상장법인 표 파싱", () => {
  const html = `
    <table>
      <tr><th>회사명</th><th>시장구분</th><th>종목코드</th><th>업종</th><th>주요제품</th></tr>
      <tr><td>삼성전자</td><td>유가</td><td>5930</td><td>통신 및 방송 장비 제조업</td><td>IM, CE, DS</td></tr>
      <tr><td>새상장&amp;주식</td><td>코스닥</td><td>4v0</td><td>소프트웨어 개발 및 공급업</td><td>앱</td></tr>
      <tr><td>잘못된코드</td><td>코스닥</td><td>12-34</td><td></td><td></td></tr>
      <tr><td></td><td>코스닥</td><td>000001</td><td></td><td></td></tr>
    </table>`;

  it("종목코드를 6자리로 0 채우고, 영문 혼합 코드는 대문자로", () => {
    const rows = parseKindTable(html, "KOSDAQ");
    expect(rows).toEqual([
      { stock_code: "005930", stock_name: "삼성전자", market: "KOSDAQ", industry: "통신 및 방송 장비 제조업", products: "IM, CE, DS" },
      { stock_code: "0004V0", stock_name: "새상장&주식", market: "KOSDAQ", industry: "소프트웨어 개발 및 공급업", products: "앱" },
    ]);
  });

  it("머리글이 없으면 형식 오류", () => {
    expect(() => parseKindTable("<table><tr><td>안내</td></tr></table>", "KOSPI")).toThrow(/형식/);
  });
});
