/**
 * [종목 정보] 탭 — GET /api/stocks/[code]/overview 응답 (장중·일간 변동 데이터, 서버 메모리 3분 캐시).
 * 금액 단위는 필드 주석을 따릅니다. 모든 비율·위치·괴리율은 코드(overviewCalc.ts)로 계산합니다.
 */

export interface StockQuoteSummary {
  price: number;
  change: number;
  changeRate: number;
  marketCap: number | null; // 억원
  tradingValue: number | null; // 억원
  per: number | null;
  pbr: number | null;
  eps: number | null;
  listedShares: number | null;
  foreignExhaustionRate: number | null; // %
  high52w: number | null;
  high52wDate: string | null;
  low52w: number | null;
  low52wDate: string | null;
  position52wPct: number | null; // 0 ~ 100 (코드 계산)
  /** 52주 최고가 대비 현재가 (%) — 예: -12.4 (코드 계산) */
  fromHigh52wPct: number | null;
}

export interface InvestorFlowDay {
  date: string; // MM/DD
  foreignNet: number; // 주
  institutionNet: number; // 주
}

export interface InvestorFlowSummary {
  days: InvestorFlowDay[]; // 최근 5거래일 (오래된 순 → 최신 순)
  foreignStreakDays: number; // 양수: 연속 순매수, 음수: 연속 순매도
  institutionStreakDays: number;
  summaryLine: string; // 코드 생성 1줄 요약
}

export interface PeerStockItem {
  stockCode: string;
  stockName: string;
  isCurrent: boolean;
  price: number | null;
  changeRate: number | null;
  marketCap: number | null; // 억원
  per: number | null;
}

export interface PeerComparison {
  industryName: string | null;
  industryPer: number | null;
  currentPer: number | null;
  peers: PeerStockItem[]; // 최대 5개 (현재 종목 포함)
  source: "naver_peer" | "sector_fallback";
}

export interface AnalystReportItem {
  broker: string;
  targetPrice: number | null;
  opinion: string | null;
  date: string; // YYYY-MM-DD
}

export interface AnalystConsensus {
  opinionScore: number | null; // 1.0 ~ 5.0
  opinionLabel: string | null; // 강력매수 / 매수 / 중립 / 비중축소 / 매도
  analystCount: number;
  targetPriceAvg: number | null;
  targetPriceHigh: number | null;
  targetPriceLow: number | null;
  upsidePct: number | null; // 코드 계산: (평균목표가 - 현재가) / 현재가 * 100
  reports: AnalystReportItem[]; // 최대 5건
}

export interface OverviewDividendFallback {
  dividendYield: number | null; // %
  dps: number | null; // 원
}

/** 주요제품 매출구성 (FnGuide, 네이버 기업정보 '기업개요') */
export interface RevenueMixItem {
  name: string;
  pct: number; // 발표된 구성비(%) 그대로
}

export interface RevenueMix {
  /** 예: "2026년 6월" */
  asOf: string | null;
  items: RevenueMixItem[]; // 비중 큰 순, 0 이하 항목(내부거래 조정 등)은 뺌
}

export interface StockOverviewResponse {
  stockCode: string;
  stockName: string;
  fetchedAt: string;
  stale: boolean;
  quote: StockQuoteSummary | null;
  investorFlow: InvestorFlowSummary | null;
  peers: PeerComparison | null;
  analyst: AnalystConsensus | null;
  dividendFallback: OverviewDividendFallback | null;
  revenueMix: RevenueMix | null;
  notices: string[];
}
