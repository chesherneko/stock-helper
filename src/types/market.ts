import type { Market, Sector } from "./stock";

/** [Phase 3] 히트맵 / 거래대금 상위 */
export type HeatmapMarketFilter = "ALL" | Market;
export type HeatmapSizeBy = "trading_value" | "market_cap";

export interface StockQuote {
  stock_code: string;
  stock_name: string;
  market: Market;
  sector: Sector | string;
  price: number;
  change: number;
  change_rate: number; // %
  trading_value: number; // 원
  market_cap: number; // 원
}

export interface HeatmapPayload {
  cache_key: HeatmapMarketFilter;
  items: StockQuote[];
  as_of: string;
}
