import type { HeatmapMarketFilter, OhlcvBar, StockQuote } from "@/types";
import { NotImplementedError } from "./notImplemented";

/**
 * [Phase 3] 시세 데이터 어댑터 (KRX / Yahoo Finance 등 교체 가능).
 * 구현체는 이 인터페이스만 맞추면 됩니다.
 */
export interface MarketDataAdapter {
  getTopQuotes(market: HeatmapMarketFilter, limit: number): Promise<StockQuote[]>;
  getDailyBars(stockCode: string, days: number): Promise<OhlcvBar[]>;
}

export const marketDataAdapter: MarketDataAdapter = {
  async getTopQuotes() {
    throw new NotImplementedError("시세(상위 종목) 조회", 3);
  },
  async getDailyBars() {
    throw new NotImplementedError("일봉 OHLCV 조회", 3);
  },
};
