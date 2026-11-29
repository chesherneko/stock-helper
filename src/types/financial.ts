/** [Phase 2] 재무 체크 탭 — financial_cache.payload */
export type FsDiv = "CFS" | "OFS";
export type SignalLevel = "GREEN" | "YELLOW" | "RED";

export interface FinancialPeriodRow {
  /** 예: "2025", "2026Q3" */
  period: string;
  /** 화면 표시용 이름. 예: "2025년", "2026년 3분기" */
  label: string;
  kind: "annual" | "quarter";
  revenue: number | null;
  operating_income: number | null;
  net_income: number | null;
  total_assets: number | null;
  total_liabilities: number | null;
  total_equity: number | null;
  cash_and_equivalents: number | null;
}

/** 코드로 계산한 핵심 지표 (모든 수치는 TypeScript 계산 결과) */
export interface FinancialMetrics {
  /** 부채비율(%) = 부채총계 / 자본총계 × 100, 자본이 0 이하이면 null */
  debt_ratio: number | null;
  debt_ratio_period: string | null;
  /** 최근 연간 매출 전년 대비 증감률(%) */
  revenue_yoy: number | null;
  /** 최근 연간 영업이익 전년 대비 증감(원) */
  operating_income_change: number | null;
  latest_annual_operating_loss: boolean | null;
  latest_quarter_operating_loss: boolean | null;
  /** 최근 연도부터 거꾸로 센 연속 영업적자 연수 */
  consecutive_operating_loss_years: number;
  /** 최근 재무상태표 기준 자본총계 0 이하 (자본잠식 징후) */
  capital_impairment: boolean;
  latest_equity: number | null;
  latest_cash: number | null;
  balance_period: string | null;
  /** 금융업(은행·보험·증권 등)은 부채비율 기준을 적용하지 않음 */
  is_financial_company: boolean;
}

export interface DartReportRef {
  report_nm: string;
  rcept_no: string;
  rcept_dt: string;
  url: string;
}

export interface FinancialSummary {
  stock_code: string;
  stock_name: string;
  fs_div: FsDiv;
  signal_level: SignalLevel;
  signal_reasons: string[];
  metrics: FinancialMetrics;
  annual: FinancialPeriodRow[]; // 최근 3개년 (오래된 → 최근)
  quarterly: FinancialPeriodRow[]; // 최근 분기
  ai_two_lines: string[];
  /** true = Gemini 해설, false = 코드가 만든 기본 해설 */
  ai_generated: boolean;
  latest_report: DartReportRef | null;
  notices: string[];
  /** AI 해설이 일시 오류(503 등)로 빠짐 → 화면이 잠시 뒤 자동으로 다시 요청 */
  ai_retry?: boolean;
  generated_at: string;
}

export interface FinancialResponse {
  /** 재무 데이터가 없거나 키가 없어 신호등을 못 만든 경우 null */
  summary: FinancialSummary | null;
  notices: string[];
  cached: boolean;
  expires_at: string | null;
}

export const FS_DIV_LABEL: Record<FsDiv, string> = { CFS: "연결재무제표", OFS: "개별재무제표" };
