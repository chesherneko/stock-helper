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

  // ── [종목 정보] 확장 (schemaVersion 2). 예전 캐시에는 없으므로 모두 옵셔널 ──
  /** 2 = 종목 정보 탭 확장 필드 포함. 없거나 다르면 서버가 캐시 미스로 보고 다시 만듦 */
  schemaVersion?: number;
  companyIntro?: CompanyIntro | null;
  performanceSeries?: PerformanceSeries | null;
  balanceComposition?: BalanceComposition | null;
  dividend?: DividendHistory | null;
}

export const FINANCIAL_SCHEMA_VERSION = 2;

/** 기업 2줄 소개 (Gemini 가 재무 해설과 같은 호출에서 함께 생성, 실패 시 코드 기본 문장) */
export interface CompanyIntro {
  lines: string[];
  aiGenerated: boolean;
  /** 결산월 (Open DART acc_mt, 예: 12) */
  settlementMonth: number | null;
  establishedYear: number | null;
  homepage: string | null;
}

/** 실적 콤보 차트 1개 막대 (금액 단위: 원, 비율: %) */
export interface PerformancePoint {
  /** "2026Q3" / "2025" */
  period: string;
  label: string;
  revenue: number | null;
  operatingProfit: number | null;
  netIncome: number | null;
  /** 영업이익률(%) = 영업이익 / 매출 × 100 (매출 0 이하면 null) */
  operatingMargin: number | null;
  /** 전년 동기(연간은 전년) 대비 매출 증감률(%) */
  yoyRevenuePct: number | null;
  yoyOpPct: number | null;
  /** 직전 분기(연간은 직전 연도) 대비 매출 증감률(%) */
  qoqRevenuePct: number | null;
  qoqOpPct: number | null;
}

export interface PerformanceSeries {
  quarterly: PerformancePoint[]; // 최근 4분기 (오래된 → 최근)
  annual: PerformancePoint[]; // 최근 3개년 (오래된 → 최근)
  /** 코드가 만든 1줄 판정 (예: "2026년 3분기 매출 +12.3% · 영업이익 흑자 전환") */
  summaryLine: string;
}

/** 자산 = 자본 + 부채 100% 막대 (금액: 원) */
export interface BalanceComposition {
  period: string | null;
  totalAssets: number;
  totalEquity: number;
  totalLiabilities: number;
  equityRatioPct: number;
  liabilityRatioPct: number;
  isCapitalImpaired: boolean;
}

export interface DividendYear {
  year: number;
  /** 보통주 주당 현금배당금(원) */
  dps: number | null;
  /** 보통주 시가배당률(%) */
  yieldPct: number | null;
  /** 현금배당성향(%) */
  payoutPct: number | null;
}

export type DividendTrend = "UP" | "FLAT" | "DOWN";

export interface DividendHistory {
  years: DividendYear[]; // 최근 3개 사업연도 (오래된 → 최근)
  /** 3년 모두 배당이 없거나 0원이면 false → 화면은 1줄 안내로 축소 */
  hasDividend: boolean;
  trend: DividendTrend | null;
  /** 배당 기준월 (결산월, 예: 12) */
  baseMonth: number | null;
}

export interface FinancialResponse {
  /** 재무 데이터가 없거나 키가 없어 신호등을 못 만든 경우 null */
  summary: FinancialSummary | null;
  notices: string[];
  cached: boolean;
  expires_at: string | null;
}

export const FS_DIV_LABEL: Record<FsDiv, string> = { CFS: "연결재무제표", OFS: "개별재무제표" };
