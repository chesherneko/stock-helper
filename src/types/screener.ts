import type { Market } from "./stock";

/** [오늘의 후보] 종목 감별기 공용 타입 */

/** 테마 순환 단계. WARMUP: 기록이 5거래일 안 돼 아직 판정하지 않음 */
export type ThemeStage = "INFLOW" | "SPREAD" | "FATIGUE" | "EXIT" | "NONE" | "WARMUP";

export const THEME_STAGE_LABEL: Record<ThemeStage, string> = {
  INFLOW: "초기 유입",
  SPREAD: "확산",
  FATIGUE: "피로·과열",
  EXIT: "이탈",
  NONE: "뚜렷하지 않음",
  WARMUP: "기록 쌓는 중",
};

export type MarketLight = "GREEN" | "YELLOW" | "RED";

export const MARKET_LIGHT_LABEL: Record<MarketLight, string> = {
  GREEN: "초록 · 정상 탐색",
  YELLOW: "노랑 · 비중 줄이고 골라 보기",
  RED: "빨강 · 보수적으로 관망",
};

/** 지수 1개의 신호등 근거 (정규장 일별 종가 기준) */
export interface IndexLightFacts {
  name: "코스피" | "코스닥";
  date: string;
  close: number;
  change_pct: number;
  ma20: number;
  ma60: number | null;
  /** 5거래일 전 20일선 */
  ma20_prev: number;
}

export interface MarketLightResult {
  light: MarketLight;
  /** 판정 근거 문장 (숫자 포함, 코드가 만듦) */
  reasons: string[];
  indices: IndexLightFacts[];
}

/** 테마 흐름 1줄 (화면·AI 입력) */
export interface ThemeFlowItem {
  theme_no: string;
  theme_name: string;
  stage: ThemeStage;
  /** 상위권 연속 일수 */
  streak_days: number;
  rank: number | null;
  score: number | null;
  rise_ratio: number;
  median_change_pct: number;
  /** 5거래일 누적 평균 등락률 (%) */
  cum_change_5d: number | null;
  /** 거래대금 ÷ 직전 10거래일 평균 */
  tv_ratio: number | null;
  leaders: { stock_code: string; stock_name: string }[];
}

/** 최종 100점 항목별 점수 */
export interface ScoreParts {
  trading_value: number;
  turnover: number;
  change_band: number;
  theme: number;
  annual_growth: number;
  quarter_growth: number;
  volume: number;
  disparity: number;
  shadow: number;
  alignment: number;
}

export interface ScreenerNews {
  title: string;
  press: string;
  published_at: string;
  url: string;
}

export interface ScreenerPick {
  rank: number;
  /** MAIN: 일반 후보, LAGGARD: 실적이 받치는 후발주 칸 */
  slot: "MAIN" | "LAGGARD";
  stock_code: string;
  stock_name: string;
  market: Exclude<Market, "UNKNOWN">;
  custom_sector: string;
  /** 정규장 종가·등락률 */
  close: number;
  change_pct: number;
  trading_value: number;
  market_cap: number;
  theme: { theme_no: string; theme_name: string; stage: ThemeStage; streak_days: number } | null;
  score: number;
  score_parts: ScoreParts;
  /** 코드가 계산한 사실 문장 (AI 입력이자 화면 근거) */
  facts: string[];
  /** 선정 배경 (AI, 없으면 null) */
  reason: string | null;
  /** 주의·패스 판단 근거 (AI 문장, 비면 코드 기본 문장). 항상 1줄 이상 */
  cautions: string[];
  cautions_ai: boolean;
  news: ScreenerNews[];
}

/** 단계별 남은 종목 수 */
export interface ScreenerFunnel {
  universe: number;
  after_cut: number;
  stage1: number;
  stage2: number;
  stage3: number;
  picked: number;
}

export interface ScreenerRun {
  /** 기준 거래일 (KST YYYY-MM-DD) */
  trade_date: string;
  market: MarketLightResult;
  /** 신호등에 따른 최대 후보 수 */
  max_picks: number;
  theme_flow: ThemeFlowItem[];
  /** 쌓인 테마 기록 거래일 수 */
  theme_history_days: number;
  picks: ScreenerPick[];
  funnel: ScreenerFunnel;
  /** AI 자금 흐름 요약 (없으면 null) */
  flow_summary: string | null;
  /** 뉴스 제목에서 AI 가 찾은 신생 키워드 (보조) */
  emerging_keywords: string[];
  ai_generated: boolean;
  notices: string[];
  created_at: string;
}

/** GET /api/screener 응답 */
export interface ScreenerResponse {
  run: ScreenerRun | null;
  notices: string[];
}
