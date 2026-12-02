import "server-only";
import type { StockMaster, ThemeRankPayload, ThemeTag } from "@/types";
import { SEED_STOCKS } from "@/lib/data/seedStocks";

/**
 * Supabase 미설정 시 사용하는 데모용 인메모리 저장소.
 * 개발 서버의 핫 리로드에도 값이 유지되도록 globalThis 에 보관합니다.
 * (서버를 재시작하면 관심종목은 초기화됩니다.)
 */
export interface MemoryWatchRow {
  pin_hash: string;
  stock_code: string;
  sort_order: number;
  created_at: string;
  /** [Phase 6] 나만의 기준선·메모 (예전 행에는 없을 수 있음) */
  target_price?: number | null;
  stop_price?: number | null;
  memo?: string | null;
}

/** 캐시 테이블(stock_issue_cache, financial_cache, heatmap_cache)의 인메모리 대체 */
export interface MemoryCacheRow {
  payload: unknown;
  expires_at: string;
  updated_at: string;
}

interface MemoryDb {
  stocks: Map<string, StockMaster>;
  watchlists: MemoryWatchRow[];
  issueCache: Map<string, MemoryCacheRow>;
  financialCache: Map<string, MemoryCacheRow>;
  heatmapCache: Map<string, MemoryCacheRow>;
  /** [테마 순위] 종목코드 → 소속 테마 (stock_themes 대체) */
  themeMembers: Map<string, ThemeTag[]>;
  /** [테마 순위] 거래일 → 장 마감 순위 (theme_rank_daily 대체) */
  themeDaily: Map<string, ThemeRankPayload>;
  /** [공시·테마 레이더] 테이블별 행 (키 = 기본키). 값 모양은 repo/radar.ts 가 정함 */
  radar: Record<RadarTable, Map<string, Record<string, unknown>>>;
}

export type RadarTable = "dart_radar_scans" | "dart_radar_items" | "keyword_news_items" | "high_growth_stocks" | "radar_meta";

function emptyRadar(): MemoryDb["radar"] {
  return {
    dart_radar_scans: new Map(),
    dart_radar_items: new Map(),
    keyword_news_items: new Map(),
    high_growth_stocks: new Map(),
    radar_meta: new Map(),
  };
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
      issueCache: new Map(),
      financialCache: new Map(),
      heatmapCache: new Map(),
      themeMembers: new Map(),
      themeDaily: new Map(),
      radar: emptyRadar(),
    };
  }
  // 예전 버전에서 만들어진 객체(핫 리로드)에도 캐시 맵을 보충
  g.__stockHelperMemDb.issueCache ??= new Map();
  g.__stockHelperMemDb.financialCache ??= new Map();
  g.__stockHelperMemDb.heatmapCache ??= new Map();
  g.__stockHelperMemDb.themeMembers ??= new Map();
  g.__stockHelperMemDb.themeDaily ??= new Map();
  g.__stockHelperMemDb.radar ??= emptyRadar();
  return g.__stockHelperMemDb;
}
