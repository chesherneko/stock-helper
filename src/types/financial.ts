/** [Phase 2] 재무 체크 탭 — financial_cache.payload */
export type FsDiv = "CFS" | "OFS";
export type SignalLevel = "GREEN" | "YELLOW" | "RED";

export interface FinancialPeriodRow {
  period: string; // 예: "2025", "2025Q3"
  revenue: number | null;
  operating_income: number | null;
  net_income: number | null;
  total_assets: number | null;
  total_liabilities: number | null;
  total_equity: number | null;
  cash_and_equivalents: number | null;
}

export interface FinancialSummary {
  stock_code: string;
  fs_div: FsDiv;
  signal_level: SignalLevel;
  signal_reasons: string[];
  debt_ratio: number | null; // %
  is_operating_loss: boolean;
  annual: FinancialPeriodRow[]; // 최근 3개년
  quarterly: FinancialPeriodRow[]; // 최근 4개 분기
  ai_two_lines: string[];
  dart_report_url: string | null;
  generated_at: string;
}
