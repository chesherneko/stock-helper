import "server-only";
import type { StockMaster } from "@/types";
import { SEED_STOCKS } from "@/lib/data/seedStocks";

/**
 * Supabase 미설정 시 사용하는 데모용 인메모리 저장소.
 * 개발 서버의 핫 리로드에도 값이 유지되도록 globalThis 에 보관합니다.
 * (서버를 재시작하면 관심종목은 초기화됩니다.)
 */
interface MemoryWatchRow {
  pin_hash: string;
  stock_code: string;
  sort_order: number;
  created_at: string;
}

interface MemoryDb {
  stocks: Map<string, StockMaster>;
  watchlists: MemoryWatchRow[];
}

const g = globalThis as unknown as { __stockHelperMemDb?: MemoryDb };

export function memDb(): MemoryDb {
  if (!g.__stockHelperMemDb) {
    const now = new Date().toISOString();
    g.__stockHelperMemDb = {
      stocks: new Map(
        SEED_STOCKS.map((s) => [s.stock_code, { ...s, corp_code: null, updated_at: now }]),
      ),
      watchlists: [],
    };
  }
  return g.__stockHelperMemDb;
}
