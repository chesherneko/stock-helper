import type { Market, Sector } from "./stock";

/** [Phase 3] 히트맵 / 거래대금 상위 */
export type HeatmapMarketFilter = "ALL" | "KOSPI" | "KOSDAQ";
export type HeatmapSizeBy = "trading_value" | "market_cap";

export const HEATMAP_MARKETS: readonly HeatmapMarketFilter[] = ["ALL", "KOSPI", "KOSDAQ"];

/** 시장 목록에서 받은 종목 1개 스냅샷 (금액 단위: 원) */
export interface MarketSnapshotItem {
  stock_code: string;
  stock_name: string;
  market: Exclude<Market, "UNKNOWN">;
  price: number;
  change_pct: number;
  trading_value: number;
  market_cap: number;
}

/** stock_master 와 조인해 섹터를 붙인 히트맵 타일 */
export interface HeatmapItem extends MarketSnapshotItem {
  custom_sector: Sector | string;
}

/** 900px 미만 축약 뷰용 섹터 대표 타일 */
export interface SectorSummary {
  sector: string;
  count: number;
  avg_change_pct: number;
  total_trading_value: number;
  total_market_cap: number;
  /** 색 포화 기준(%) — 코스피 5, 코스닥 10, 섞이면 종목 평균 */
  saturation_pct: number;
}

export interface HeatmapPayload {
  market: HeatmapMarketFilter;
  items: HeatmapItem[];
  sectors: SectorSummary[];
  /** 거래대금 상위 정렬 리스트 ([오늘 돈 몰리는 곳]) */
  top_trading: HeatmapItem[];
  updated_at: string;
}

export interface HeatmapResponse extends HeatmapPayload {
  cached: boolean;
  /** 외부 시세 장애로 마지막 정상 결과를 보여주는 중 */
  stale: boolean;
  expires_at: string | null;
  notices: string[];
}

/** [Phase 5] 관심종목·상세 헤더용 현재가 (금액 단위: 원) */
export interface StockQuote {
  stock_code: string;
  price: number;
  change_pct: number;
  /** 히트맵 스냅샷에서 온 경우만 있음 (네이버 개별 시세에는 거래대금이 없음) */
  trading_value: number | null;
  source: "heatmap" | "naver";
  /** 이 값을 받은 시각 (ISO) */
  as_of: string;
}

export interface QuotesResponse {
  /** 요청한 종목코드 → 시세. 받지 못한 종목은 null */
  quotes: Record<string, StockQuote | null>;
  notices: string[];
  updated_at: string;
}
