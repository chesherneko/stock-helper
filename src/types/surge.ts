import type { Market } from "./stock";

/** [급등 장대양봉] 화면 종목 1개 */
export interface SurgeItem {
  stock_code: string;
  stock_name: string;
  market: Market;
  custom_sector: string;
  /** 기준일(전 거래일) YYYY-MM-DD */
  date: string;
  close: number;
  /** 기준일 전 거래일 종가 */
  prev_close: number;
  /** 기준일 등락률 (%) */
  change_pct: number;
  /** 몸통 (%) */
  body_pct: number;
  /** 거래량 ÷ 20일 평균 (배) */
  volume_ratio: number;
  /** 오늘 현재 등락률 (시장 스냅샷에 있을 때만) */
  today_change_pct: number | null;
  /** 이 종목이 함께 보이는 곳 (시장 히트맵·오늘 돈 몰리는 곳). 관심종목은 화면이 직접 붙임 */
  seen_in: SurgeSeenIn[];
}

export type SurgeSeenIn = "heatmap" | "leading";

/** "all": 장 시작 전·휴장일이라 전 종목 상승 순위에서 찾음 / "partial": 장중이라 거래 많은 종목·관심종목 중에서 찾음 */
export type SurgeCoverage = "all" | "partial";

/** GET /api/surge */
export interface SurgeResponse {
  /** 기준일 (찾은 종목이 없으면 null) */
  base_date: string | null;
  coverage: SurgeCoverage;
  items: SurgeItem[];
  /** 일봉을 살펴본 종목 수 */
  scanned: number;
  rule: string;
  updated_at: string;
  notices: string[];
}

export interface SurgeSourceLink {
  title: string;
  url: string;
  /** 기사면 언론사, 공시면 "DART" */
  press: string;
}

/** AI(또는 기본 정리)가 쓴 종목 1개의 상승 이유 */
export interface SurgeReason {
  stock_code: string;
  stock_name: string;
  change_pct: number;
  /** 이유를 한마디로 (예: "2차전지", "실적 발표"). 이유를 찾지 못하면 "이유 확인 어려움" */
  theme: string;
  reason: string;
  /** NEWS·DISCLOSURE: 자료에 근거 / UNCLEAR: 자료로 확인 안 됨 */
  basis: "NEWS" | "DISCLOSURE" | "UNCLEAR";
  /** HIGH: 급등한 날 주가 기사·공시에 이유가 직접 적혀 있음 / LOW: 짐작(추정). AI 정리가 아니면 없음 */
  confidence?: "HIGH" | "LOW";
  sources: SurgeSourceLink[];
  /** false: AI 정리가 안 돼 기사·공시 제목을 그대로 보여 줌 (여러 묶음 중 일부만 실패했을 때 구분용) */
  ai_generated?: false;
}

/** GET /api/surge/reasons */
export interface SurgeReasonsResponse {
  ok: boolean;
  ai_generated: boolean;
  base_date: string | null;
  /** 종목별 이유 (목록 각 줄 아래에 붙여 보여 줌) */
  reasons: SurgeReason[];
  notice: string | null;
  /** AI 가 붐벼 잠시 뒤 다시 하면 될 때 */
  retry?: boolean;
  generated_at: string;
  cached: boolean;
}
