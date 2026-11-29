import { describe, expect, it } from "vitest";
import type { InvestorDay } from "@/types";
import { recentDays, summarizeFlow } from "@/lib/analysis/investorFlow";
import { parseNaverFrgnHtml, parseNaverTrend } from "@/lib/adapters/marketData";

/** 최신일이 앞: foreign/institution 순매수 수량 목록 → InvestorDay[] */
function days(foreign: number[], institution: number[] = foreign.map(() => 0)): InvestorDay[] {
  return foreign.map((f, i) => ({ date: `2026-11-${String(28 - i).padStart(2, "0")}`, foreign: f, institution: institution[i] }));
}

describe("수급 연속 일수", () => {
  it("같은 방향이 이어지면 N일 연속", () => {
    const s = summarizeFlow(days([100, 50, 10, -5, 7]), "외국인")!;
    expect(s).toMatchObject({ direction: "BUY", streak: 3, switched: false, label: "외국인 3일 연속 매수", total: 162 });
  });

  it("어제와 방향이 바뀌면 전환", () => {
    const s = summarizeFlow(days([0, 0, 0], [-30, 20, 10]), "기관")!;
    expect(s).toMatchObject({ direction: "SELL", streak: 1, switched: true, label: "기관 순매도 전환" });
  });

  it("어제가 0 이면 전환이 아니라 그냥 순매수", () => {
    expect(summarizeFlow(days([5, 0, -3]), "외국인")!.label).toBe("외국인 순매수");
  });

  it("오늘이 0 이면 변화 없음", () => {
    expect(summarizeFlow(days([0, 10]), "외국인")).toMatchObject({ direction: "FLAT", streak: 0, label: "외국인 변화 없음" });
  });

  it("5거래일만 보고, 날짜가 섞이거나 겹쳐도 최신순으로 정리", () => {
    const mixed: InvestorDay[] = [
      ...days([1, 1, 1, 1, 1, 1, 1]).reverse(),
      { date: "2026-11-28", foreign: -999, institution: 0 }, // 같은 날 중복 → 처음 것만
    ];
    const r = recentDays(mixed);
    expect(r).toHaveLength(5);
    expect(r[0]).toMatchObject({ date: "2026-11-28", foreign: 1 });
    expect(summarizeFlow(mixed, "외국인")!.label).toBe("외국인 5일 연속 매수");
  });

  it("데이터가 없으면 null", () => {
    expect(summarizeFlow([], "기관")).toBeNull();
  });
});

describe("네이버 투자자 동향 파싱", () => {
  it("모바일 JSON (문자열 숫자, 부호 포함)", () => {
    const json = [
      { bizdate: "20261127", foreignerPureBuyQuant: "-1,234", organPureBuyQuant: "+5,678" },
      { bizdate: "20261128", foreignerPureBuyQuant: "+2,000", organPureBuyQuant: "0" },
      { bizdate: "20261126", foreignerPureBuyQuant: "-", organPureBuyQuant: "1" }, // 값 없음 → 제외
    ];
    expect(parseNaverTrend(json)).toEqual([
      { date: "2026-11-28", foreign: 2000, institution: 0 },
      { date: "2026-11-27", foreign: -1234, institution: 5678 },
    ]);
    expect(() => parseNaverTrend({ message: "error" })).toThrow();
  });

  it("frgn.naver HTML 표 (기관 6번째, 외국인 7번째 열)", () => {
    const row = (date: string, inst: string, frgn: string) =>
      `<tr><td><span>${date}</span></td><td>71,000</td><td>500</td><td>+0.71%</td><td>10,000,000</td>` +
      `<td><span class="tah p11 red01">${inst}</span></td><td><span>${frgn}</span></td><td>3,000,000,000</td><td>50.1%</td></tr>`;
    const html = `<table class="type2"><tr><th>날짜</th></tr>${row("2026.11.28", "+12,345", "-6,789")}${row("2026.11.27", "-1", "+2")}</table>`;
    expect(parseNaverFrgnHtml(html)).toEqual([
      { date: "2026-11-28", foreign: -6789, institution: 12345 },
      { date: "2026-11-27", foreign: 2, institution: -1 },
    ]);
  });
});
