/** [Phase 5] 관심종목·상세 헤더용 현재가 (금액 단위: 원) */
export interface StockQuote {
  stock_code: string;
  price: number;
  change_pct: number;
  /** 장 마감 저장값(snapshot)에서 온 경우만 있음 (네이버 개별 시세에는 거래대금이 없음) */
  trading_value: number | null;
  /** naver: 개별 실시간 시세 · snapshot: 받지 못해 대신 쓴 마지막 장 마감 값 */
  source: "snapshot" | "naver";
  /** 이 값을 받은 시각 (ISO) */
  as_of: string;
}

export interface QuotesResponse {
  /** 요청한 종목코드 → 시세. 받지 못한 종목은 null */
  quotes: Record<string, StockQuote | null>;
  notices: string[];
  updated_at: string;
}

/** [Phase 7] 투자자별 하루 순매수 수량 (주, 매도 우위면 음수) */
export interface InvestorDay {
  /** YYYY-MM-DD (최신이 앞) */
  date: string;
  foreign: number;
  institution: number;
}

export type FlowDirection = "BUY" | "SELL" | "FLAT";

/** [Phase 7] 코드로 계산한 수급 요약 칩 1개 */
export interface FlowSummary {
  who: "외국인" | "기관";
  direction: FlowDirection;
  /** 최신일부터 같은 방향이 이어진 거래일 수 (FLAT 이면 0) */
  streak: number;
  /** 어제와 방향이 바뀌었으면 true (예: 매도 → 매수) */
  switched: boolean;
  /** 칩 문구 (예: "외국인 3일 연속 매수", "기관 순매도 전환") */
  label: string;
  /** 조회한 기간 순매수 합계 (주) */
  total: number;
}

/** GET /api/stocks/[code]/investors 응답. 받지 못하면 days: [] 이고 화면은 칩을 숨김 */
export interface InvestorFlowResponse {
  stock_code: string;
  days: InvestorDay[];
  foreign: FlowSummary | null;
  institution: FlowSummary | null;
  updated_at: string;
  notices: string[];
}
