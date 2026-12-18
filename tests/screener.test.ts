import { describe, expect, it } from "vitest";
import type { OhlcvBar } from "@/types";
import {
  THEME_STAGE_POINTS,
  classifyThemeStage,
  rankThemeDays,
  themeDayScore,
  themeDayStat,
  type ThemeHistoryDay,
} from "@/lib/analysis/themeFlow";
import { MAX_PICKS, indexFacts, judgeMarketLight, type IndexDay } from "@/lib/analysis/marketLight";
import {
  CUT,
  chartCut,
  chartFacts,
  chartParts,
  codeCautions,
  disclosureCut,
  growthPoints,
  isCommonStockName,
  quarterVerdict,
  quoteCut,
  selectPicks,
  stage1Parts,
  type FinalCandidate,
  type UniverseQuote,
} from "@/lib/analysis/screenerRules";
import { isNoiseTitle, pickCompanyNews } from "@/lib/analysis/noiseNews";
import { benchReturn, pickReturns } from "@/lib/analysis/pickReturns";
import { latestFundamental } from "@/lib/analysis/highGrowth";
import { parseMobileStockQuotes } from "@/lib/adapters/marketData";
import { parseIndexDays } from "@/lib/adapters/marketIndex";

const quote = (over: Partial<UniverseQuote> = {}): UniverseQuote => ({
  stock_code: "005930",
  stock_name: "테스트전자",
  market: "KOSPI",
  close: 10000,
  change_pct: 5,
  volume: 1_000_000,
  trading_value: 300e8,
  market_cap: 5000e8,
  trade_stopped: false,
  ...over,
});

/** 날짜 n개 (2026-10-01 부터 하루씩) */
const dates = (n: number) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));

describe("테마 흐름", () => {
  it("하루 성적: 상승 비율·중앙값·강한 종목 수·대장 3종목", () => {
    const s = themeDayStat("2026-12-18", { theme_no: "1", theme_name: "로봇" }, [
      { stock_code: "A", change_pct: 10, trading_value: 100 },
      { stock_code: "B", change_pct: 3, trading_value: 50 },
      { stock_code: "C", change_pct: -1, trading_value: 10 },
      { stock_code: "D", change_pct: 0, trading_value: 10 },
    ]);
    expect(s.rise_ratio).toBe(0.5);
    expect(s.median_change_pct).toBe(1.5);
    expect(s.strong_count).toBe(1);
    expect(s.leader_codes).toEqual(["A", "B", "D"]);
    expect(s.trading_value).toBe(170);
  });

  it("종목 5개 미만 테마는 점수 없음, 거래대금 기록이 3일 미만이면 배수 없이 1배로 계산", () => {
    expect(themeDayScore({ rise_ratio: 1, median_change_pct: 5, member_count: 4 }, null)).toBeNull();
    expect(themeDayScore({ rise_ratio: 1, median_change_pct: 5, member_count: 10 }, 2.5)).toBe(100);
    expect(themeDayScore({ rise_ratio: 0, median_change_pct: -3, member_count: 10 }, 0.5)).toBe(0);
    const mk = (no: string, ratio: number) => ({
      ...themeDayStat("2026-12-18", { theme_no: no, theme_name: `테마${no}` }, Array.from({ length: 6 }, (_, i) => ({ stock_code: `${no}${i}`, change_pct: i < ratio * 6 ? 2 : -1, trading_value: 100 }))),
    });
    const ranked = rankThemeDays([mk("1", 0.3), mk("2", 1)], new Map([["2", [50, 50]]]));
    expect(ranked.find((s) => s.theme_no === "2")!.rank).toBe(1);
    expect(ranked.find((s) => s.theme_no === "2")!.tv_ratio).toBeNull();
  });

  const day = (date: string, over: Partial<ThemeHistoryDay> = {}): ThemeHistoryDay => ({
    trade_date: date,
    rank: null,
    rise_ratio: 0.4,
    median_change_pct: 0,
    avg_change_pct: 0,
    tv_ratio: 1,
    trading_value: 100,
    ...over,
  });

  it("기록이 5거래일 미만이면 WARMUP", () => {
    const d = dates(3);
    expect(classifyThemeStage(d.map((x) => day(x, { rank: 1 }))).stage).toBe("WARMUP");
  });

  it("처음 상위권 + 거래대금 1.5배 + 누적 15% 미만 → 초기 유입", () => {
    const d = dates(6);
    const h = d.map((x, i) => (i === 5 ? day(x, { rank: 2, tv_ratio: 2, avg_change_pct: 4, trading_value: 300 }) : day(x)));
    const r = classifyThemeStage(h);
    expect(r.stage).toBe("INFLOW");
    expect(r.streak_days).toBe(1);
  });

  it("앞 5일 중 3일 이상 상위권 + 상승 비율 60% 이상 → 확산", () => {
    const d = dates(6);
    const h = d.map((x, i) => day(x, { rank: i >= 2 ? 5 : null, rise_ratio: i === 5 ? 0.7 : 0.5, avg_change_pct: 1, trading_value: i === 5 ? 90 : 100 }));
    expect(classifyThemeStage(h).stage).toBe("SPREAD");
  });

  it("상위권 6일 연속 → 피로·과열", () => {
    const d = dates(7);
    expect(classifyThemeStage(d.map((x) => day(x, { rank: 3, avg_change_pct: 1 }))).stage).toBe("FATIGUE");
  });

  it("5일 누적 +25% 이상 → 피로·과열", () => {
    const d = dates(6);
    const h = d.map((x, i) => day(x, { rank: i >= 4 ? 1 : null, avg_change_pct: i >= 1 ? 6 : 0, tv_ratio: 2 }));
    expect(classifyThemeStage(h).stage).toBe("FATIGUE");
  });

  it("최근 상위권이었는데 오늘 밖 + 중앙값 음수 → 이탈", () => {
    const d = dates(6);
    const h = d.map((x, i) => (i === 5 ? day(x, { median_change_pct: -1.2 }) : day(x, { rank: i === 4 ? 2 : null })));
    expect(classifyThemeStage(h).stage).toBe("EXIT");
  });

  it("단계 점수: 유입이 가장 높고 피로·이탈은 0", () => {
    expect(THEME_STAGE_POINTS.INFLOW).toBe(20);
    expect(THEME_STAGE_POINTS.WARMUP).toBe(10);
    expect(THEME_STAGE_POINTS.FATIGUE).toBe(0);
  });
});

describe("시장 신호등", () => {
  const series = (n: number, f: (i: number) => number): IndexDay[] =>
    dates(n).map((date, i) => ({ date, close: f(i), change_pct: i ? ((f(i) - f(i - 1)) / f(i - 1)) * 100 : 0 }));

  it("두 지수 모두 오르는 20일선 위 → 초록, 최대 8개", () => {
    const up = series(70, (i) => 1000 + i * 5);
    const r = judgeMarketLight([indexFacts("코스피", up)!, indexFacts("코스닥", up)!]);
    expect(r.light).toBe("GREEN");
    expect(MAX_PICKS[r.light]).toBe(8);
  });

  it("60일선 아래에서 20일선이 꺾이면 빨강", () => {
    const down = series(70, (i) => 2000 - i * 5);
    const up = series(70, (i) => 1000 + i * 5);
    expect(judgeMarketLight([indexFacts("코스피", up)!, indexFacts("코스닥", down)!]).light).toBe("RED");
  });

  it("하루 −3% 이하면 빨강, 지수가 하나뿐이면 초록이 될 수 없음", () => {
    const up = series(70, (i) => 1000 + i * 5);
    const crash = [...up.slice(0, -1), { ...up[69], close: up[68].close * 0.96, change_pct: -4 }];
    expect(judgeMarketLight([indexFacts("코스피", up)!, indexFacts("코스닥", crash)!]).light).toBe("RED");
    expect(judgeMarketLight([indexFacts("코스피", up)!]).light).toBe("YELLOW");
    expect(judgeMarketLight([]).light).toBe("YELLOW");
  });

  it("25일보다 짧으면 근거를 만들지 않음", () => {
    expect(indexFacts("코스피", series(20, () => 1000))).toBeNull();
  });
});

describe("감별 규칙", () => {
  it("0단계 지뢰 컷", () => {
    expect(quoteCut(quote(), undefined)).toBeNull();
    expect(quoteCut(quote({ trading_value: CUT.MIN_TRADING_VALUE - 1 }), undefined)).toBe("거래대금 부족");
    expect(quoteCut(quote({ market_cap: 900e8 }), undefined)).toBe("시가총액 작음");
    expect(quoteCut(quote({ change_pct: 22 }), undefined)).toBe("상한가 근접");
    expect(quoteCut(quote({ change_pct: -4 }), undefined)).toBe("하락");
    expect(quoteCut(quote({ trade_stopped: true }), undefined)).toBe("거래정지");
    expect(quoteCut(quote({ stock_name: "테스트전자우" }), undefined)).toBe("보통주 아님");
    expect(quoteCut(quote(), { base_year: 2025, loss_latest: true, op_growth_pct: null })).toBe("영업적자");
    expect(isCommonStockName("현대차2우B")).toBe(false);
    expect(isCommonStockName("우리기술")).toBe(true);
  });

  it("1단계: 거래대금과 회전율을 반씩 (초대형주가 거래대금 점수만 높고 회전율은 낮음)", () => {
    const big = quote({ stock_code: "A", trading_value: 4000e8, market_cap: 1000_000e8 });
    const small = quote({ stock_code: "B", trading_value: 150e8, market_cap: 1500e8 });
    const [pBig, pSmall] = stage1Parts([
      { quote: big, themeStage: "NONE" },
      { quote: small, themeStage: "INFLOW", fundamental: { base_year: 2025, loss_latest: false, op_growth_pct: 40 } },
    ]);
    expect(pBig.trading_value).toBe(10);
    expect(pBig.turnover).toBe(0);
    expect(pSmall.turnover).toBe(10);
    expect(pSmall.theme).toBe(20);
    expect(pSmall.annual_growth).toBe(10);
  });

  it("실적 점수: +30% 만점, 흑자 전환 5점, 적자 0점", () => {
    expect(growthPoints(30, true)).toBe(10);
    expect(growthPoints(15, true)).toBe(5);
    expect(growthPoints(null, true)).toBe(5);
    expect(growthPoints(50, false)).toBe(0);
  });

  const bars = (n: number, last: Partial<OhlcvBar> = {}): OhlcvBar[] => {
    const d = dates(n);
    const out = d.map((time) => ({ time, open: 1000, high: 1010, low: 990, close: 1000, volume: 1000 }));
    out[n - 1] = { ...out[n - 1], ...last };
    return out;
  };

  it("2단계: 거래량 2~6배 만점, 10배 이상 0점, 긴 윗꼬리 감점", () => {
    const f = chartFacts(bars(70, { open: 1000, close: 1060, high: 1065, low: 995, volume: 3000 }), dates(70)[69])!;
    expect(f.vol_ratio).toBe(3);
    expect(f.change_pct).toBe(6);
    expect(chartParts(f).volume).toBe(12);
    expect(chartCut(f)).toBeNull();
    const climax = chartFacts(bars(70, { close: 1050, high: 1150, volume: 12000 }), dates(70)[69])!;
    const p = chartParts(climax);
    expect(p.volume).toBe(0);
    expect(climax.shadow_ratio).toBeGreaterThan(0.5);
    expect(p.shadow).toBe(0);
  });

  it("2단계: 마지막 봉이 그날이 아니면 판단하지 않음, 이격 과열·5일 급등은 컷", () => {
    expect(chartFacts(bars(70), "2030-01-01")).toBeNull();
    const hot = bars(70, { close: 1400, high: 1400, open: 1300, volume: 3000 });
    const f = chartFacts(hot, dates(70)[69])!;
    expect(chartCut(f)).toBe("상한가 근접");
  });

  it("3단계: 유상증자·CB·리픽싱 공시는 컷, 공급계약은 통과", () => {
    expect(disclosureCut([{ report_nm: "주요사항보고서(유상증자결정)", rcept_dt: "20261201" }])).toContain("유상증자");
    expect(disclosureCut([{ report_nm: "전환가액의조정", rcept_dt: "20261111" }])).toContain("전환가액");
    expect(disclosureCut([{ report_nm: "주요사항보고서(전환사채권발행결정)", rcept_dt: "20260801" }])).toContain("전환사채");
    expect(disclosureCut([{ report_nm: "단일판매ㆍ공급계약체결", rcept_dt: "20261201" }])).toBeNull();
  });

  it("3단계: 분기 적자 전환은 컷, 증가율 점수", () => {
    expect(quarterVerdict(-10, 20).cut).toBe("최근 분기 적자 전환");
    expect(quarterVerdict(130, 100)).toEqual({ cut: null, points: 10, yoy: 30 });
    expect(quarterVerdict(null, null).points).toBe(0);
  });

  const cand = (code: string, score: number, theme: string | null, over: Partial<FinalCandidate> = {}): FinalCandidate => ({
    stock_code: code,
    change_pct: 10,
    score,
    earnings_points: 5,
    primary_theme_no: theme,
    theme_leader_change: 15,
    ...over,
  });

  it("최종 선택: 60점 미만 제외, 테마당 2개, 후발주 칸 먼저, 모자라면 덜 뽑음", () => {
    const picks = selectPicks(
      [
        cand("A", 90, "t1"),
        cand("B", 88, "t1"),
        cand("C", 87, "t1"),
        cand("D", 70, "t2", { change_pct: 4, earnings_points: 15 }),
        cand("E", 59, "t3"),
      ],
      8,
    );
    expect(picks.map((p) => p.stock_code)).toEqual(["A", "B", "D"]);
    expect(picks.find((p) => p.stock_code === "D")!.slot).toBe("LAGGARD");
  });

  it("신호등이 빨강이면 최대 3개", () => {
    const picks = selectPicks(["A", "B", "C", "D", "E"].map((c, i) => cand(c, 90 - i, `t${i}`)), MAX_PICKS.RED);
    expect(picks).toHaveLength(3);
  });

  it("코드 기본 주의 문장은 항상 1줄 이상, 최대 3줄", () => {
    const f = chartFacts(bars(70, { close: 1150, high: 1200, volume: 9000 }), dates(70)[69])!;
    const lines = codeCautions({ quote: quote(), chart: f, theme: null, annual: null, quarter_yoy: null, score: 70 }, "YELLOW");
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThanOrEqual(3);
    const calm = chartFacts(bars(70, { close: 1030, high: 1032, volume: 2500 }), dates(70)[69])!;
    expect(codeCautions({ quote: quote(), chart: calm, theme: null, annual: null, quarter_yoy: 10, score: 70 }, "GREEN")).toHaveLength(1);
  });
});

describe("뉴스 잡음 거르기", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const n = (title: string, daysAgo: number) => ({
    title,
    press: "한국경제",
    url: `https://example.com/${encodeURIComponent(title)}`,
    published_at: new Date(now - daysAgo * 86_400_000).toISOString(),
  });

  it("정치·거시 기사와 7일 넘은 기사는 버리고 회사 재료 기사를 앞에", () => {
    const out = pickCompanyNews(
      [
        n("테스트전자, 트럼프 관세 영향은", 1),
        n("테스트전자 주가 강세", 1),
        n("테스트전자 3분기 영업이익 2배", 2),
        n("테스트전자 대규모 수주", 20),
      ],
      ["테스트전자"],
      now,
    );
    expect(out.map((x) => x.title)).toEqual(["테스트전자 3분기 영업이익 2배", "테스트전자 주가 강세"]);
    expect(isNoiseTitle("이재명 대통령 반도체 발언")).toBe(true);
    expect(isNoiseTitle("테스트전자 공급계약 체결")).toBe(false);
  });
});

describe("사후 검증 수익률", () => {
  it("정규장 일봉으로 다음 날 시가·3·5거래일 종가", () => {
    const b = [
      { time: "2026-12-18", open: 100, close: 100 },
      { time: "2026-12-21", open: 102, close: 103 },
      { time: "2026-12-22", open: 103, close: 104 },
      { time: "2026-12-23", open: 104, close: 110 },
    ];
    const r = pickReturns(b, "2026-12-18", 100);
    expect(r.next_open).toBe(102);
    expect(r.ret_3d).toBe(10);
    expect(r.ret_open_3d).toBe(7.84);
    expect(r.ret_5d).toBeNull();
    expect(benchReturn([{ date: "2026-12-18", close: 1000 }, { date: "2026-12-21", close: 1010 }], "2026-12-18", 1)).toBe(1);
  });
});

describe("수집 파서·실적표", () => {
  it("네이버 종목 목록 → 시세 (원 단위, ETF 제외, 거래정지 표시)", () => {
    const rows = parseMobileStockQuotes({
      stocks: [
        {
          stockEndType: "stock",
          itemCode: "031980",
          stockName: "피에스케이홀딩스",
          closePriceRaw: "146300",
          fluctuationsRatio: "4.72",
          compareToPreviousPrice: { name: "RISING" },
          accumulatedTradingVolumeRaw: "133716",
          accumulatedTradingValueRaw: "19639000000",
          marketValueRaw: "3154578388500",
          tradeStopType: { name: "HALTED" },
          stockExchangeType: { code: "KQ" },
          localTradedAt: "2026-12-18T11:34:22+09:00",
        },
        { stockEndType: "etf", itemCode: "252670", stockName: "KODEX", stockExchangeType: { code: "KS" } },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ market: "KOSDAQ", close: 146300, trading_value: 19639000000, trade_stopped: true, trade_date: "2026-12-18" });
  });

  it("지수 일별 종가 파서", () => {
    const days = parseIndexDays([{ localTradedAt: "2026-12-18", closePrice: "5,162.82", fluctuationsRatio: "0.18", compareToPreviousPrice: { name: "RISING" } }]);
    expect(days).toEqual([{ date: "2026-12-18", close: 5162.82, change_pct: 0.18 }]);
  });

  it("전 종목 실적표: 최근 연도 적자·증가율", () => {
    const latest = { CFS: new Map([[2025, 120], [2024, 100], [2023, 80]]) };
    const f = latestFundamental(latest, undefined, 2025)!;
    expect(f).toMatchObject({ fs_div: "CFS", op_growth_pct: 20, loss_latest: false });
    expect(latestFundamental({ OFS: new Map([[2025, -5], [2024, 10]]) }, undefined, 2025)!.loss_latest).toBe(true);
    expect(latestFundamental(undefined, undefined, 2025)).toBeNull();
  });
});
