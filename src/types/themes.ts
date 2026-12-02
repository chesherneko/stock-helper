import type { Market } from "./stock";

/** [테마 순위] 당일(실시간) / 전일(직전 거래일 장 마감, 저장된 값) */
export type ThemeRankDay = "today" | "prev";

/** 테마 1개 소속 (네이버 금융 테마 분류) */
export interface ThemeTag {
  theme_no: string;
  theme_name: string;
}

/** 테마 순위 안의 종목 1개 (코드로 수집한 실제 값) */
export interface ThemeRankStock {
  stock_code: string;
  stock_name: string;
  market: Market;
  /** 앱 업종 분류 (stock_master, 없으면 '기타') */
  custom_sector: string;
  price: number;
  /** 등락률(%) */
  change_pct: number;
}

/** 테마 1개: 기준 이상 오른 종목 수가 많은 순 */
export interface ThemeRankGroup extends ThemeTag {
  count: number;
  /** 테마 안 종목 등락률 평균(%) */
  avg_change_pct: number;
  /** 등락률 높은 순 */
  stocks: ThemeRankStock[];
}

export interface ThemeRankPayload {
  /** 순위의 거래일 (KST YYYY-MM-DD) */
  trade_date: string;
  /** 기준 등락률(%) */
  min_change_pct: number;
  /** 기준 이상 오른 종목 수 */
  rising_count: number;
  /** 그중 테마가 있는 종목 수 */
  tagged_count: number;
  themes: ThemeRankGroup[];
  /** 계산 시각 (ISO) */
  updated_at: string;
  /** 장 마감 뒤 값이라 더 바뀌지 않으면 true */
  final: boolean;
}

/** GET /api/themes/rank 응답. 전일 결과가 아직 없으면 rank: null + notices */
export interface ThemeRankResponse {
  day: ThemeRankDay;
  rank: ThemeRankPayload | null;
  /** 외부 장애로 마지막 정상 결과를 보여 주는 중 */
  stale: boolean;
  notices: string[];
}
