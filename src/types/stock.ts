/** 시장 구분. UNKNOWN = seed:dart 가 거래소 목록 없이 넣어 아직 확인 못 한 종목 */
export type Market = "KOSPI" | "KOSDAQ" | "UNKNOWN";

export function marketLabel(m: Market): string {
  return m === "KOSPI" ? "코스피" : m === "KOSDAQ" ? "코스닥" : "시장 미확인";
}

/** 한국형 테마 섹터 (stock_master.custom_sector) */
export const SECTORS = [
  "반도체",
  "2차전지",
  "바이오",
  "방산·조선",
  "전력·로봇",
  "자동차",
  "금융·지주",
  "엔터·플랫폼",
  "IT·통신",
  "철강·화학·소재",
  "건설·기계",
  "유통·소비재",
  "기타",
] as const;
export type Sector = (typeof SECTORS)[number];

/** stock_master 테이블 행 */
export interface StockMaster {
  stock_code: string; // 6자리
  corp_code: string | null; // 8자리 (Phase 2 corpCode 매핑)
  stock_name: string;
  market: Market;
  custom_sector: Sector | string;
  updated_at?: string;
}

/** 검색 결과 항목 */
export type StockSearchItem = Pick<
  StockMaster,
  "stock_code" | "stock_name" | "market" | "custom_sector"
>;

/** 시세·순위 항목처럼 필드가 더 많은 객체에서 종목 선택에 필요한 4개만 골라냄 (selectStock 에 넘길 때) */
export function toStockItem(i: StockSearchItem): StockSearchItem {
  return { stock_code: i.stock_code, stock_name: i.stock_name, market: i.market, custom_sector: i.custom_sector };
}

/** 관심종목 항목 (watchlists ⨝ stock_master) */
export interface WatchlistItem extends StockSearchItem {
  sort_order: number;
  created_at: string;
  /** [Phase 6] 나만의 기준선 (원). 없으면 null */
  target_price: number | null;
  stop_price: number | null;
  /** [Phase 6] 한 줄 메모 (최대 120자) */
  memo: string | null;
}

/** [Phase 6] PATCH /api/watchlist 본문: 기준선·메모 수정, 순서 이동, 또는 전체 순서(끌어다 놓기) */
export interface WatchlistPatchBody {
  stock_code?: string;
  /** 끌어다 놓기로 정한 전체 순서 (종목코드 목록, 지금 담긴 종목과 똑같아야 함) */
  order?: string[];
  /** 값을 보낸 항목만 바꿈. null = 지우기 */
  target_price?: number | null;
  stop_price?: number | null;
  memo?: string | null;
  /** 바로 위/아래 종목과 순서를 맞바꿈 */
  direction?: "up" | "down";
}

export const WATCHLIST_MEMO_MAX = 120;

/** 데이터 저장소 종류: 실제 Supabase 또는 데모용 서버 메모리 */
export type DataSource = "supabase" | "memory";

export interface SearchResponse {
  items: StockSearchItem[];
  source: DataSource;
}

export interface WatchlistResponse {
  items: WatchlistItem[];
  max: number;
  source: DataSource;
}

export interface ApiErrorBody {
  error: string;
  code:
    | "INVALID_PIN_HASH"
    | "INVALID_STOCK_CODE"
    | "INVALID_INPUT"
    | "STOCK_NOT_FOUND"
    | "DUPLICATE"
    | "LIMIT_EXCEEDED"
    | "NOT_IMPLEMENTED"
    | "UPSTREAM_UNAVAILABLE"
    | "SERVER_ERROR";
}
