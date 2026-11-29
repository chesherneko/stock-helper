import { describe, expect, it } from "vitest";
import type { FinancialPeriodRow } from "@/types";
import {
  evaluateFinancialSignal,
  isFinancialCompany,
  normalizeAccountName,
  normalizeAnnualReports,
  normalizeQuarterReport,
  parseAmount,
  type DartReport,
} from "@/lib/analysis/financialSignal";

const EOK = 100_000_000;

function annual(year: number, v: Partial<FinancialPeriodRow>): FinancialPeriodRow {
  return {
    period: String(year),
    label: `${year}년`,
    kind: "annual",
    revenue: null,
    operating_income: null,
    net_income: null,
    total_assets: null,
    total_liabilities: null,
    total_equity: null,
    cash_and_equivalents: null,
    ...v,
  };
}

function quarter(year: number, q: number, v: Partial<FinancialPeriodRow>): FinancialPeriodRow {
  return { ...annual(year, v), period: `${year}Q${q}`, label: `${year}년 ${q}분기`, kind: "quarter" };
}

describe("계정 정규화", () => {
  it("로마 숫자·전각 괄호·공백을 정리한다", () => {
    expect(normalizeAccountName("Ⅰ. 매출액 ")).toBe("매출액");
    expect(normalizeAccountName("영업이익（손실）")).toBe("영업이익(손실)");
    expect(normalizeAccountName("현금 및 현금성 자산")).toBe("현금및현금성자산");
  });

  it("금액 문자열을 숫자로, 빈 값은 null 로", () => {
    expect(parseAmount("1,234,567")).toBe(1234567);
    expect(parseAmount("-1,000")).toBe(-1000);
    expect(parseAmount("-")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });

  it("사업보고서 1건에서 당기·전기·전전기 3개년을 오래된 순으로 뽑는다 (account_id 우선, 없으면 한글명)", () => {
    const rep: DartReport = {
      bsns_year: 2025,
      reprt_code: "11011",
      rows: [
        { sj_div: "IS", account_id: "ifrs-full_Revenue", account_nm: "수익", thstrm_amount: "300", frmtrm_amount: "200", bfefrmtrm_amount: "100" },
        { sj_div: "IS", account_nm: "영업이익(손실)", thstrm_amount: "30", frmtrm_amount: "-20", bfefrmtrm_amount: "10" },
        { sj_div: "BS", account_nm: "부채 총계", thstrm_amount: "50", frmtrm_amount: "60", bfefrmtrm_amount: "70" },
        { sj_div: "BS", account_nm: "자본총계", thstrm_amount: "100", frmtrm_amount: "90", bfefrmtrm_amount: "80" },
      ],
    };
    const rows = normalizeAnnualReports([rep]);
    expect(rows.map((r) => r.period)).toEqual(["2023", "2024", "2025"]);
    expect(rows[2]).toMatchObject({ revenue: 300, operating_income: 30, total_liabilities: 50, total_equity: 100 });
    expect(rows[1].operating_income).toBe(-20);
  });

  it("분기보고서는 분기 행으로, 사업보고서는 분기 행에서 제외", () => {
    const rows = [{ sj_div: "IS", account_nm: "영업이익", thstrm_amount: "5" }];
    expect(normalizeQuarterReport({ bsns_year: 2026, reprt_code: "11014", rows })).toMatchObject({
      period: "2026Q3",
      label: "2026년 3분기",
      kind: "quarter",
      operating_income: 5,
    });
    expect(normalizeQuarterReport({ bsns_year: 2026, reprt_code: "11011", rows })).toBeNull();
  });

  it("연결(CFS)·개별(OFS) 어느 쪽 행이 와도 같은 형식으로 정규화된다", () => {
    const cfs: DartReport = {
      bsns_year: 2025,
      reprt_code: "11011",
      rows: [{ sj_div: "CIS", account_id: "dart_OperatingIncomeLoss", account_nm: "영업이익", thstrm_amount: "7" }],
    };
    const ofs: DartReport = {
      bsns_year: 2025,
      reprt_code: "11011",
      rows: [{ sj_div: "IS", account_nm: "영업손익", thstrm_amount: "7" }],
    };
    expect(normalizeAnnualReports([cfs])[0].operating_income).toBe(7);
    expect(normalizeAnnualReports([ofs])[0].operating_income).toBe(7);
  });
});

describe("신호등 판정", () => {
  it("흑자 + 부채비율 안정 → GREEN", () => {
    const r = evaluateFinancialSignal({
      annual: [
        annual(2024, { revenue: 1000 * EOK, operating_income: 100 * EOK }),
        annual(2025, { revenue: 1100 * EOK, operating_income: 120 * EOK, total_liabilities: 50 * EOK, total_equity: 100 * EOK }),
      ],
      quarterly: [],
      isFinancial: false,
    });
    expect(r?.level).toBe("GREEN");
    expect(r?.metrics.debt_ratio).toBe(50);
    expect(r?.metrics.revenue_yoy).toBe(10);
  });

  it("최근 분기 영업적자 → YELLOW", () => {
    const r = evaluateFinancialSignal({
      annual: [annual(2025, { operating_income: 10 * EOK, total_liabilities: 1, total_equity: 10 })],
      quarterly: [quarter(2026, 3, { operating_income: -1 * EOK })],
      isFinancial: false,
    });
    expect(r?.level).toBe("YELLOW");
  });

  it("매출 20% 이상 급감 → YELLOW", () => {
    const r = evaluateFinancialSignal({
      annual: [annual(2024, { revenue: 100, operating_income: 10 }), annual(2025, { revenue: 79, operating_income: 5 })],
      quarterly: [],
      isFinancial: false,
    });
    expect(r?.level).toBe("YELLOW");
    expect(r?.metrics.revenue_yoy).toBe(-21);
  });

  it("3년 연속 영업적자 → RED", () => {
    const r = evaluateFinancialSignal({
      annual: [2023, 2024, 2025].map((y) => annual(y, { operating_income: -1 })),
      quarterly: [],
      isFinancial: false,
    });
    expect(r?.level).toBe("RED");
    expect(r?.metrics.consecutive_operating_loss_years).toBe(3);
  });

  it("자본총계 0 이하 → RED (자본잠식)", () => {
    const r = evaluateFinancialSignal({
      annual: [annual(2025, { operating_income: 1, total_liabilities: 100, total_equity: -5 })],
      quarterly: [],
      isFinancial: false,
    });
    expect(r?.level).toBe("RED");
    expect(r?.metrics.capital_impairment).toBe(true);
  });

  it("부채비율 300% 초과 + 최근 적자 → RED, 흑자면 YELLOW", () => {
    const base = { total_liabilities: 400, total_equity: 100 };
    expect(
      evaluateFinancialSignal({ annual: [annual(2025, { ...base, operating_income: -1 })], quarterly: [], isFinancial: false })?.level,
    ).toBe("RED");
    expect(
      evaluateFinancialSignal({ annual: [annual(2025, { ...base, operating_income: 1 })], quarterly: [], isFinancial: false })?.level,
    ).toBe("YELLOW");
  });

  it("금융주는 부채비율 기준을 적용하지 않는다", () => {
    expect(isFinancialCompany("KB금융", "기타")).toBe(true);
    expect(isFinancialCompany("삼성전자", "금융·지주")).toBe(true);
    expect(isFinancialCompany("삼성전자", "반도체")).toBe(false);
    const r = evaluateFinancialSignal({
      annual: [annual(2025, { operating_income: 10, total_liabilities: 1500, total_equity: 100 })],
      quarterly: [],
      isFinancial: true,
    });
    expect(r?.level).toBe("GREEN");
    expect(r?.metrics.is_financial_company).toBe(true);
  });

  it("영업이익 데이터가 전혀 없으면 null", () => {
    expect(evaluateFinancialSignal({ annual: [annual(2025, { revenue: 1 })], quarterly: [], isFinancial: false })).toBeNull();
  });
});
