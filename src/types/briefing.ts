/** [Phase 4] 아침 1분 장전 브리핑 — morning_briefings.payload */
export type MoodLevel = "POSITIVE" | "NEUTRAL" | "CAUTION";

/** 코드로 수집한 실제 시장 지표 1개 (Gemini 가 만든 값이 아님) */
export interface MarketIndexQuote {
  /** Yahoo Finance 심볼 (^DJI, ^GSPC, ^IXIC, ^SOX, KRW=X) */
  symbol: string;
  /** 화면 이름 (다우, S&P500, 나스닥, 필라델피아 반도체, 원/달러 환율) */
  name: string;
  /** 직전 종가 (환율은 원) */
  close: number;
  /** 그 전 거래일 종가 */
  prev_close: number;
  /** 전일 대비 등락률(%) — 소수 둘째 자리 */
  change_rate: number;
  /** 종가 기준 거래일 (현지 시각 YYYY-MM-DD) */
  trade_date: string;
}

/** [Phase 7] 전일 시간외 단일가 상승 종목 1개 (코드로 수집한 실제 값) */
export interface AfterHoursItem {
  stock_code: string;
  stock_name: string;
  market: "KOSPI" | "KOSDAQ";
  /** 시간외 단일가 (원) */
  price: number;
  /** 정규장 종가 대비 시간외 등락률(%) */
  change_rate: number;
}

export interface MorningBriefing {
  briefing_date: string; // YYYY-MM-DD (KST)
  mood_level: MoodLevel;
  mood_one_line: string; // 45자 이내
  fx_summary: string;
  hot_themes: string[]; // 3개
  detail_bullets: string[]; // 3~5줄
  /** 코드로 수집한 지표 (수집에 성공한 것만) */
  indices: MarketIndexQuote[];
  /** 생성 시각 (ISO 8601, UTC) */
  generated_at: string;
  /** Gemini 가 해설을 썼으면 true, 실패해서 코드 기본 문장이면 false */
  ai_generated: boolean;
  /** 해설에 참고한 뉴스 건수 */
  news_count: number;
  /** [Phase 7] 전일 시간외 단일가 상승 TOP 5 (수집 실패·옛 브리핑이면 []) */
  after_hours_top: AfterHoursItem[];
}

/** GET /api/briefing/today 응답 */
export interface BriefingTodayResponse {
  briefing: MorningBriefing | null;
  briefing_date: string | null;
  /** briefing_date 가 오늘(KST)과 같으면 true */
  is_today: boolean;
  /** 서버가 계산한 오늘 날짜 (KST) */
  today: string;
  /** 비어 있거나 설정이 없을 때 보여줄 안내 */
  notice?: string;
}
