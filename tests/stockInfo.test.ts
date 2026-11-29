import { describe, expect, it } from "vitest";
import type { FinancialPeriodRow, InvestorDay } from "@/types";
import {
  buildDividendHistory,
  buildPerformanceSeries,
  buildQuarterIncome,
  computeBalanceComposition,
  operatingTurnLabel,
  previousPeriod,
  ruleBasedCompanyIntro,
  topicParticle,
  type DartReport,
} from "@/lib/analysis/financialSignal";
import {
  buildInvestorFlowSummary,
  extremes52wDates,
  fromHighPct,
  opinionLabel,
  position52wPct,
  targetRange,
  upsidePct,
} from "@/lib/analysis/overviewCalc";
import { numOrNull, parseIntegration, parseKeyInfo, parseWiseReport } from "@/lib/adapters/naverOverview";
import { bar } from "./helpers";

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

/** 분기 보고서: [3개월, 누적, 전년 동기 3개월, 전년 누적] (억원) */
function qReport(
  year: number,
  reprt: DartReport["reprt_code"],
  rev: [number, number, number, number],
  op: [number, number, number, number],
): DartReport {
  const row = (id: string, nm: string, v: [number, number, number, number]) => ({
    sj_div: "IS",
    account_id: id,
    account_nm: nm,
    thstrm_amount: String(v[0] * EOK),
    thstrm_add_amount: String(v[1] * EOK),
    frmtrm_q_amount: String(v[2] * EOK),
    frmtrm_add_amount: String(v[3] * EOK),
  });
  return {
    bsns_year: year,
    reprt_code: reprt,
    rows: [row("ifrs-full_Revenue", "매출액", rev), row("dart_OperatingIncomeLoss", "영업이익", op)],
  };
}

describe("실적 시계열", () => {
  const reports = [
    qReport(2026, "11014", [120, 330, 100, 280], [12, 25, -5, 5]),
    qReport(2026, "11012", [110, 210, 95, 180], [8, 13, 4, 10]),
    qReport(2026, "11013", [100, 100, 85, 85], [5, 5, 6, 6]),
  ];
  const years = [annual(2024, { revenue: 330 * EOK, operating_income: 2 * EOK }), annual(2025, { revenue: 400 * EOK, operating_income: 20 * EOK })];

  it("4분기는 연간 − 3분기 누적으로 채워 최근 4개 분기를 만든다", () => {
    const q = buildQuarterIncome(reports, years);
    expect(q.map((p) => p.period)).toEqual(["2025Q4", "2026Q1", "2026Q2", "2026Q3"]);
    expect(q[0].revenue).toBe(120 * EOK); // 400 − 280
    expect(q[0].operating_income).toBe(15 * EOK); // 20 − 5
  });

  it("영업이익률·전년 동기·직전 분기 증감률을 코드로 계산", () => {
    const s = buildPerformanceSeries(reports, years)!;
    const last = s.quarterly.at(-1)!;
    expect(last.operatingMargin).toBe(10);
    expect(last.yoyRevenuePct).toBe(20);
    expect(last.yoyOpPct).toBeNull(); // 전년 동기 적자 → 비율 대신 흑자 전환
    expect(last.qoqRevenuePct).toBe(9.1);
    expect(s.summaryLine).toBe("2026년 3분기 매출 전년 동기 대비 +20.0% · 영업이익 흑자 전환");
    expect(s.annual.at(-1)!.yoyRevenuePct).toBe(21.2);
  });

  it("흑자·적자 전환 문구", () => {
    expect(operatingTurnLabel(-1, 3)).toBe("영업이익 적자 전환");
    expect(operatingTurnLabel(-1, -3)).toBe("영업적자 지속");
    expect(operatingTurnLabel(12, 10)).toBe("영업이익 +20.0%");
    expect(previousPeriod("2026Q1")).toBe("2025Q4");
  });
});

describe("자산 = 자본 + 부채", () => {
  it("가장 최근 재무상태표 기준 비율", () => {
    const b = computeBalanceComposition([
      annual(2025, { total_assets: 100, total_liabilities: 60, total_equity: 40 }),
      { ...annual(2026, { total_assets: 200, total_liabilities: 50, total_equity: 150 }), period: "2026Q3", kind: "quarter" },
    ])!;
    expect(b).toMatchObject({ equityRatioPct: 75, liabilityRatioPct: 25, isCapitalImpaired: false });
  });

  it("자본잠식이면 부채가 자산보다 큼", () => {
    const b = computeBalanceComposition([annual(2025, { total_assets: 100, total_liabilities: 130, total_equity: -30 })])!;
    expect(b).toMatchObject({ equityRatioPct: -30, liabilityRatioPct: 130, isCapitalImpaired: true });
  });
});

describe("배당 3개년", () => {
  const rows = [
    { se: "주당 현금배당금(원)", stock_knd: "보통주", thstrm: "1,668", frmtrm: "1,446", lwfr: "1,444" },
    { se: "주당 현금배당금(원)", stock_knd: "우선주", thstrm: "1,669", frmtrm: "1,447", lwfr: "1,445" },
    { se: "현금배당수익률(%)", stock_knd: "보통주", thstrm: "1.50", frmtrm: "2.70", lwfr: "1.90" },
    { se: "(연결)현금배당성향(%)", stock_knd: "-", thstrm: "25.10", frmtrm: "29.20", lwfr: "67.80" },
  ];

  it("보통주 기준으로 오래된 → 최근, 추세 배지", () => {
    const d = buildDividendHistory({ bsns_year: 2025, rows }, 12)!;
    expect(d.years.map((y) => [y.year, y.dps])).toEqual([[2023, 1444], [2024, 1446], [2025, 1668]]);
    expect(d.years[2]).toMatchObject({ yieldPct: 1.5, payoutPct: 25.1 });
    expect(d).toMatchObject({ hasDividend: true, trend: "UP", baseMonth: 12 });
  });

  it("3년 모두 배당이 없으면 hasDividend false", () => {
    const d = buildDividendHistory({ bsns_year: 2025, rows: [{ se: "주당 현금배당금(원)", stock_knd: "보통주", thstrm: "-", frmtrm: "0", lwfr: "-" }] }, 12)!;
    expect(d).toMatchObject({ hasDividend: false, trend: null });
  });
});

describe("기업 소개 기본 문장", () => {
  it("받침에 맞는 조사", () => {
    expect(topicParticle("삼성전자")).toBe("는");
    expect(topicParticle("에스켐")).toBe("은");
    expect(topicParticle("NAVER")).toBe("은(는)");
  });

  it("업종과 매출로 2줄", () => {
    expect(
      ruleBasedCompanyIntro({ stockName: "에스켐", sector: "IT·통신", establishedYear: 2001, latestAnnual: annual(2025, { revenue: 300 * EOK }) }),
    ).toEqual(["에스켐은 IT·통신 업종으로 분류된 회사예요.", "2025년에 매출 300억원을 올렸어요."]);
  });
});

describe("52주 · 목표가 계산", () => {
  it("위치와 고점 대비", () => {
    expect(position52wPct(150, 100, 200)).toBe(50);
    expect(position52wPct(250, 100, 200)).toBe(100);
    expect(position52wPct(150, 200, 200)).toBeNull();
    expect(fromHighPct(175, 200)).toBe(-12.5);
  });

  it("괴리율·투자의견·목표가 범위", () => {
    expect(upsidePct(458_182, 179_500)).toBe(155.3);
    expect(opinionLabel(4)).toBe("매수");
    expect(opinionLabel(4.6)).toBe("강력매수");
    expect(opinionLabel(null)).toBeNull();
    expect(targetRange([{ targetPrice: 300 }, { targetPrice: null }, { targetPrice: 690 }])).toEqual({ high: 690, low: 300 });
  });

  it("최근 1년 최고·최저 날짜", () => {
    const bars = Array.from({ length: 30 }, (_, i) => bar(i, 100, i === 7 ? 150 : 110, i === 20 ? 80 : 90, 100));
    expect(extremes52wDates(bars)).toEqual({ highDate: "2026-01-08", lowDate: "2026-01-21" });
    expect(extremes52wDates(bars.slice(0, 5))).toEqual({ highDate: null, lowDate: null });
  });
});

describe("수급 1줄 요약", () => {
  const days: InvestorDay[] = [
    { date: "2026-11-27", foreign: 10, institution: -5 },
    { date: "2026-11-26", foreign: 20, institution: 7 },
    { date: "2026-11-25", foreign: 5, institution: 3 },
    { date: "2026-11-24", foreign: 1, institution: 1 },
    { date: "2026-11-23", foreign: -4, institution: 1 },
  ];
  it("오래된 → 최신 막대 + 부호 있는 연속 일수", () => {
    const s = buildInvestorFlowSummary(days)!;
    expect(s.days.map((d) => d.date)).toEqual(["11/23", "11/24", "11/25", "11/26", "11/27"]);
    expect(s).toMatchObject({ foreignStreakDays: 4, institutionStreakDays: -1, summaryLine: "외국인 4일 연속 순매수 · 기관 순매도 전환" });
  });
  it("하루치도 없으면 null", () => expect(buildInvestorFlowSummary([])).toBeNull());
});

describe("네이버 파서", () => {
  it("숫자 표기", () => {
    expect(numOrNull("5.64배")).toBe(5.64);
    expect(numOrNull("-247원")).toBe(-247);
    expect(numOrNull("+2,554,942")).toBe(2554942);
    expect(numOrNull("N/A")).toBeNull();
  });

  it("integration 주요 정보 · 수급 · 동종업종 · 컨센서스", () => {
    const j = parseIntegration(
      {
        totalInfos: [
          { code: "marketValue", value: "1,049조 4,070억" },
          { code: "accumulatedTradingValue", value: "0.16억" },
          { code: "per", value: "N/A" },
          { code: "pbr", value: "1.93배" },
          { code: "foreignRate", value: "45.84%" },
          { code: "highPriceOf52Weeks", value: "380,000" },
          { code: "dividend", value: "5,913원" },
        ],
        dealTrendInfos: [{ bizdate: "20261127", foreignerPureBuyQuant: "+2,554,942", organPureBuyQuant: "-948,317" }],
        industryCompareInfo: [
          { itemCode: "000660", stockName: "SK하이닉스", stockEndType: "stock", closePrice: "1,111,000", fluctuationsRatio: "5.51", compareToPreviousPrice: { code: "5" }, marketValue: "785,253,792" },
          { itemCode: "005930", stockName: "삼성전자", closePrice: "1", fluctuationsRatio: "1", marketValue: "1" },
        ],
        consensusInfo: { recommMean: "4.00", priceTargetMean: "458,182" },
      },
      "005930",
    );
    expect(j.keyInfo).toMatchObject({ marketCapEok: 10_494_070, tradingValueEok: 0.2, per: null, pbr: 1.93, foreignRate: 45.84, high52w: 380_000, dps: 5913 });
    expect(j.investorDays).toEqual([{ date: "2026-11-27", foreign: 2554942, institution: -948317 }]);
    expect(j.peers).toEqual([{ stockCode: "000660", stockName: "SK하이닉스", price: 1_111_000, changeRate: -5.51, marketCapEok: 7_852_538 }]);
    expect(j.consensus).toEqual({ score: 4, targetAvg: 458_182 });
  });

  it("주요 정보 목록이 아니면 null", () => expect(parseKeyInfo(null)).toBeNull());

  it("wisereport 업종 PER · 발행주식수 · 컨센서스 · 증권사별 목표가", () => {
    const html = `
      <dt>WICS : 반도체와반도체장비</dt><dt class="line-left">업종PER <b class="num">5.84</b></dt>
      <table class="gHead" id="cTB11"><tr><th scope="row">52Weeks 최고/최저</th><td class="num">374,500원 / 99,900원</td></tr>
      <tr><th scope="row">발행주식수/유동비율</th><td class="num">5,846,278,608주 / 74.97%</td></tr></table>
      <table id="cTB15"><tr><td rowspan="2"><span>4.00</span></td><th>투자의견</th></tr>
      <tr><td><b>4.00</b></td><td>458,182</td><td>45,515</td><td>3.93</td><td>22</td></tr></table>
      <table id="cTB24"><tbody>
      <tr><td>대신</td><td>26/11/24</td><td>500,000</td><td>500,000</td><td>0.00</td><td>Buy</td><td>Buy</td></tr>
      <tr><td>DB</td><td>26/09/07</td><td>360,000</td><td>360,000</td><td>0.00</td><td>Buy</td><td>Buy</td></tr>
      </tbody></table>`;
    const w = parseWiseReport(html);
    expect(w).toMatchObject({ industryName: "반도체와반도체장비", industryPer: 5.84, listedShares: 5_846_278_608, high52w: 374_500, low52w: 99_900 });
    expect(w.consensus).toEqual({ score: 4, targetAvg: 458_182, analystCount: 22 });
    expect(w.reports[0]).toEqual({ broker: "대신", date: "2026-11-24", targetPrice: 500_000, opinion: "Buy" });
  });

  it("의견이 없는 중소형주는 컨센서스 null · 목록 비어 있음", () => {
    const w = parseWiseReport(`<table id="cTB15"><tr><td></td><td>최근3개월 이내에 제시된 의견이 없습니다</td></tr></table>
      <table id="cTB24"><tr><td colspan="7">최근 3개월 이내에 제시된 의견이 없습니다.</td></tr></table>`);
    expect(w.consensus).toBeNull();
    expect(w.reports).toEqual([]);
  });
});

describe("증감률 예외", () => {
  it("흑자 → 적자 전환은 비율 대신 null", async () => {
    const { changePct } = await import("@/lib/analysis/financialSignal");
    expect(changePct(-20, 22)).toBeNull();
    expect(changePct(3, -5)).toBeNull();
    expect(changePct(110, 100)).toBe(10);
  });
});

describe("매출구성 파서", () => {
  it("chartData1 과 기준월을 읽고 0 이하 항목은 뺀다", async () => {
    const { parseRevenueMix } = await import("@/lib/adapters/naverOverview");
    const html = `<h6>주요제품 매출구성(2026 / 06)</h6><script>var chartData1 = [["DX(가전, 스마트폰 등)",32.97],["DS(반도체 등)",68.52],["기타",-8.88]];</script>`;
    expect(parseRevenueMix(html)).toEqual({
      asOf: "2026년 6월",
      items: [
        { name: "DS(반도체 등)", pct: 68.52 },
        { name: "DX(가전, 스마트폰 등)", pct: 32.97 },
      ],
    });
    expect(parseRevenueMix("<p>없음</p>")).toBeNull();
    expect(parseRevenueMix("var chartData1 = [];")).toBeNull();
  });
});
