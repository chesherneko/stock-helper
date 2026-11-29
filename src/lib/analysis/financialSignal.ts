import type {
  BalanceComposition,
  DividendHistory,
  DividendTrend,
  DividendYear,
  FinancialMetrics,
  FinancialPeriodRow,
  PerformancePoint,
  PerformanceSeries,
  SignalLevel,
} from "@/types";
import { formatKrwShort, formatPercent } from "@/lib/format/money";

/**
 * [Phase 2] 재무제표 정규화 + 규칙 기반 신호등 (SPEC 기능 5).
 *
 * 환각 방지 원칙: 계정 추출, 부채비율·증감률 계산, 신호등 등급 판정은 모두 이 파일의 코드로만 합니다.
 * Gemini 는 여기서 만든 사실 문장(buildFinancialFacts)을 쉬운 말로 다시 풀어 쓰기만 합니다.
 */

export const SIGNAL_LABELS: Record<SignalLevel, string> = {
  GREEN: "🟢 재무 안정",
  YELLOW: "🟡 실적 부진",
  RED: "🔴 상폐·자금난 주의",
};

// ─────────────────────────────────────────────────────────────
// 1) 계정 정규화
// ─────────────────────────────────────────────────────────────

/** Open DART 재무 API 한 행 (fnlttSinglAcnt / fnlttSinglAcntAll 공통 필드) */
export interface DartAccountRow {
  sj_div: string; // BS(재무상태표) | IS(손익계산서) | CIS(포괄손익계산서) | CF | SCE
  account_id?: string; // fnlttSinglAcntAll 에만 있음 (표준 XBRL 계정 ID)
  account_nm: string;
  thstrm_amount?: string; // 당기
  frmtrm_amount?: string; // 전기
  bfefrmtrm_amount?: string; // 전전기 (사업보고서)
  /** 분기·반기보고서 손익: 당기 누적 / 전년 동기(3개월) / 전년 누적 */
  thstrm_add_amount?: string;
  frmtrm_q_amount?: string;
  frmtrm_add_amount?: string;
}

/** 한 번의 보고서 조회 결과 */
export interface DartReport {
  bsns_year: number;
  reprt_code: "11011" | "11012" | "11013" | "11014";
  rows: DartAccountRow[];
}

type AccountKey =
  | "revenue"
  | "operating_income"
  | "net_income"
  | "total_assets"
  | "total_liabilities"
  | "total_equity"
  | "cash_and_equivalents";

interface AccountRule {
  sj: string[];
  /** 표준 XBRL account_id (우선 순위 순) */
  ids: string[];
  /** 정규화된 한글 계정명 (공백·괄호 통일 후 완전 일치) */
  names: string[];
}

/**
 * 계정 매핑 테이블.
 * 금융주·IT 기업 등은 같은 의미의 계정을 다른 이름으로 공시하므로
 * account_id 를 먼저 보고, 없으면 한글 계정명 목록으로 찾습니다.
 */
export const ACCOUNT_RULES: Record<AccountKey, AccountRule> = {
  revenue: {
    sj: ["IS", "CIS"],
    ids: [
      "ifrs-full_Revenue",
      "ifrs_Revenue",
      "ifrs-full_RevenueFromContractsWithCustomers",
      "dart_OperatingRevenue",
      "dart_Revenue",
    ],
    names: [
      "매출액",
      "매출",
      "영업수익",
      "수익(매출액)",
      "매출액(영업수익)",
      "영업수익(매출액)",
      "매출수익",
      "수익",
      "총영업수익",
      "순영업수익",
      "매출및지분법손익",
    ],
  },
  operating_income: {
    sj: ["IS", "CIS"],
    ids: ["dart_OperatingIncomeLoss", "ifrs-full_OperatingIncomeLoss", "ifrs_OperatingIncomeLoss"],
    names: [
      "영업이익",
      "영업이익(손실)",
      "영업손익",
      "영업이익(영업손실)",
      "영업손실",
      "영업손실(이익)",
    ],
  },
  net_income: {
    sj: ["IS", "CIS"],
    ids: ["ifrs-full_ProfitLoss", "ifrs_ProfitLoss"],
    names: [
      "당기순이익",
      "당기순이익(손실)",
      "당기순손익",
      "당기순손실",
      "연결당기순이익",
      "연결당기순이익(손실)",
      "분기순이익",
      "분기순이익(손실)",
      "분기순손익",
      "반기순이익",
      "반기순이익(손실)",
      "반기순손익",
    ],
  },
  total_assets: {
    sj: ["BS"],
    ids: ["ifrs-full_Assets", "ifrs_Assets"],
    names: ["자산총계", "자산총액", "자산합계"],
  },
  total_liabilities: {
    sj: ["BS"],
    ids: ["ifrs-full_Liabilities", "ifrs_Liabilities"],
    names: ["부채총계", "부채총액", "부채합계"],
  },
  total_equity: {
    sj: ["BS"],
    ids: ["ifrs-full_Equity", "ifrs_Equity"],
    names: ["자본총계", "자본총액", "자본합계"],
  },
  cash_and_equivalents: {
    sj: ["BS"],
    ids: ["ifrs-full_CashAndCashEquivalents", "ifrs_CashAndCashEquivalents"],
    names: ["현금및현금성자산", "현금및현금등가물", "현금및예치금", "현금및현금성자산(주석)"],
  },
};

/** "Ⅰ. 매출액 ", "영업이익（손실）" → "매출액", "영업이익(손실)" */
export function normalizeAccountName(nm: string): string {
  return nm
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/^\s*[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ\dIVX]+\s*[.)]\s*/u, "")
    .replace(/\s+/g, "")
    .trim();
}

/** "1,234" / "-1234" / "" / "-" → number | null */
export function parseAmount(v: string | undefined | null): number | null {
  if (v === undefined || v === null) return null;
  const s = String(v).replace(/,/g, "").trim();
  if (!s || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function findRow(rows: DartAccountRow[], rule: AccountRule): DartAccountRow | null {
  for (const sj of rule.sj) {
    const inSj = rows.filter((r) => r.sj_div === sj);
    for (const id of rule.ids) {
      const hit = inSj.find((r) => r.account_id === id);
      if (hit) return hit;
    }
    for (const name of rule.names) {
      const hit = inSj.find((r) => normalizeAccountName(r.account_nm) === name);
      if (hit) return hit;
    }
  }
  return null;
}

type AmountColumn =
  | "thstrm_amount"
  | "frmtrm_amount"
  | "bfefrmtrm_amount"
  | "thstrm_add_amount"
  | "frmtrm_q_amount"
  | "frmtrm_add_amount";

function extractColumn(rows: DartAccountRow[], col: AmountColumn): Omit<FinancialPeriodRow, "period" | "label" | "kind"> {
  const pick = (key: AccountKey) => {
    const row = findRow(rows, ACCOUNT_RULES[key]);
    return row ? parseAmount(row[col]) : null;
  };
  return {
    revenue: pick("revenue"),
    operating_income: pick("operating_income"),
    net_income: pick("net_income"),
    total_assets: pick("total_assets"),
    total_liabilities: pick("total_liabilities"),
    total_equity: pick("total_equity"),
    cash_and_equivalents: pick("cash_and_equivalents"),
  };
}

function hasAnyValue(r: Omit<FinancialPeriodRow, "period" | "label" | "kind">): boolean {
  return Object.values(r).some((v) => v !== null);
}

/**
 * 사업보고서(11011) → 연간 행. 한 보고서에 당기·전기·전전기가 들어 있어 최대 3개년이 나옵니다.
 * 여러 보고서를 넣으면 최신 보고서 값을 우선해 연도별로 합칩니다. 결과는 오래된 → 최근 순, 최대 3개.
 */
export function normalizeAnnualReports(reports: DartReport[]): FinancialPeriodRow[] {
  const byYear = new Map<number, FinancialPeriodRow>();
  const sorted = [...reports].filter((r) => r.reprt_code === "11011").sort((a, b) => b.bsns_year - a.bsns_year);
  const cols: AmountColumn[] = ["thstrm_amount", "frmtrm_amount", "bfefrmtrm_amount"];
  for (const rep of sorted) {
    cols.forEach((col, i) => {
      const year = rep.bsns_year - i;
      if (byYear.has(year)) return;
      const values = extractColumn(rep.rows, col);
      if (!hasAnyValue(values)) return;
      byYear.set(year, { period: String(year), label: `${year}년`, kind: "annual", ...values });
    });
  }
  return [...byYear.values()].sort((a, b) => Number(a.period) - Number(b.period)).slice(-3);
}

const QUARTER_OF: Record<DartReport["reprt_code"], number> = { "11013": 1, "11012": 2, "11014": 3, "11011": 4 };

/** 분기·반기보고서 → 해당 분기 행 (손익은 3개월 금액, 재무상태는 분기 말 잔액) */
export function normalizeQuarterReport(rep: DartReport): FinancialPeriodRow | null {
  if (rep.reprt_code === "11011") return null;
  const values = extractColumn(rep.rows, "thstrm_amount");
  if (!hasAnyValue(values)) return null;
  const q = QUARTER_OF[rep.reprt_code];
  return { period: `${rep.bsns_year}Q${q}`, label: `${rep.bsns_year}년 ${q}분기`, kind: "quarter", ...values };
}

/** 기간 정렬 키: 2025(연간) → 20254, 2026Q3 → 20263 */
export function periodOrder(row: FinancialPeriodRow): number {
  const m = row.period.match(/^(\d{4})(?:Q(\d))?$/);
  if (!m) return 0;
  return Number(m[1]) * 10 + (m[2] ? Number(m[2]) : 4);
}

// ─────────────────────────────────────────────────────────────
// 2) 신호등 규칙 엔진
// ─────────────────────────────────────────────────────────────

const FINANCIAL_NAME_RE = /(은행|금융|증권|보험|생명|화재|손해|캐피탈|카드|저축|투자증권|리츠)/;

/** 금융업은 예금·보험계약 등이 부채로 잡혀 부채비율 기준을 적용하지 않습니다. */
export function isFinancialCompany(stockName: string, sector: string | null | undefined): boolean {
  return sector === "금융·지주" || FINANCIAL_NAME_RE.test(stockName);
}

export const DEBT_RATIO_DANGER = 300;
export const DEBT_RATIO_CAUTION = 200;
export const REVENUE_DROP_PCT = -20;

export interface FinancialSignalInput {
  annual: FinancialPeriodRow[];
  quarterly: FinancialPeriodRow[];
  isFinancial: boolean;
}

export interface FinancialSignalResult {
  level: SignalLevel;
  reasons: string[];
  metrics: FinancialMetrics;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function computeMetrics({ annual, quarterly, isFinancial }: FinancialSignalInput): FinancialMetrics {
  const a = [...annual].sort((x, y) => periodOrder(x) - periodOrder(y));
  const latestA = a.at(-1) ?? null;
  const prevA = a.at(-2) ?? null;
  const latestQ = [...quarterly].sort((x, y) => periodOrder(x) - periodOrder(y)).at(-1) ?? null;

  // 재무상태는 더 최근 보고서(분기 또는 연간) 기준
  const balanceCandidates = [latestA, latestQ]
    .filter((r): r is FinancialPeriodRow => r !== null && r.total_equity !== null)
    .sort((x, y) => periodOrder(y) - periodOrder(x));
  const bal = balanceCandidates[0] ?? null;

  const equity = bal?.total_equity ?? null;
  const liabilities = bal?.total_liabilities ?? null;
  const debt_ratio =
    equity !== null && liabilities !== null && equity > 0 ? round1((liabilities / equity) * 100) : null;

  const revenue_yoy =
    latestA?.revenue != null && prevA?.revenue != null && prevA.revenue > 0
      ? round1(((latestA.revenue - prevA.revenue) / prevA.revenue) * 100)
      : null;
  const operating_income_change =
    latestA?.operating_income != null && prevA?.operating_income != null
      ? latestA.operating_income - prevA.operating_income
      : null;

  let consecutive = 0;
  for (let i = a.length - 1; i >= 0; i--) {
    const op = a[i].operating_income;
    if (op !== null && op < 0) consecutive++;
    else break;
  }

  return {
    debt_ratio,
    debt_ratio_period: debt_ratio !== null ? (bal?.label ?? null) : null,
    revenue_yoy,
    operating_income_change,
    latest_annual_operating_loss: latestA?.operating_income != null ? latestA.operating_income < 0 : null,
    latest_quarter_operating_loss: latestQ?.operating_income != null ? latestQ.operating_income < 0 : null,
    consecutive_operating_loss_years: consecutive,
    capital_impairment: equity !== null && equity <= 0,
    latest_equity: equity,
    latest_cash: bal?.cash_and_equivalents ?? null,
    balance_period: bal?.label ?? null,
    is_financial_company: isFinancial,
  };
}

/**
 * 신호등 판정. 판단할 영업이익 데이터가 하나도 없으면 null.
 * - RED   : 3년 연속 영업적자 / 자본총계 0 이하 / 부채비율 300% 초과 + 최근 영업적자
 * - YELLOW: 최근 연간 또는 최근 분기 영업적자 / 전년 대비 매출 20% 이상 급감 / 부채비율 200% 초과(흑자라도 구조 불안)
 * - GREEN : 위에 해당하지 않음 (영업이익 흑자 + 부채·자본 구조 안정)
 */
export function evaluateFinancialSignal(input: FinancialSignalInput): FinancialSignalResult | null {
  const m = computeMetrics(input);
  const a = [...input.annual].sort((x, y) => periodOrder(x) - periodOrder(y));
  const latestA = a.at(-1) ?? null;
  const latestQ = [...input.quarterly].sort((x, y) => periodOrder(x) - periodOrder(y)).at(-1) ?? null;

  if (latestA?.operating_income == null && latestQ?.operating_income == null) return null;

  const recentLoss = m.latest_annual_operating_loss === true || m.latest_quarter_operating_loss === true;
  const useDebtRule = !m.is_financial_company && m.debt_ratio !== null;

  // RED
  const red: string[] = [];
  const last3 = a.slice(-3);
  if (last3.length === 3 && last3.every((r) => r.operating_income !== null && r.operating_income < 0)) {
    red.push(`${last3[0].label}부터 ${last3[2].label}까지 3년 연속 영업적자예요.`);
  }
  if (m.capital_impairment) {
    red.push(`자본총계가 ${formatKrwShort(m.latest_equity)}원으로 0 이하예요 (자본잠식 징후, ${m.balance_period} 기준).`);
  }
  if (useDebtRule && m.debt_ratio! > DEBT_RATIO_DANGER && recentLoss) {
    red.push(`부채비율이 ${formatPercent(m.debt_ratio, false)}로 300%를 넘는데 최근 영업적자예요.`);
  }
  if (red.length) return { level: "RED", reasons: red, metrics: m };

  // YELLOW
  const yellow: string[] = [];
  if (m.latest_annual_operating_loss && latestA) {
    yellow.push(`${latestA.label} 연간 영업이익이 ${formatKrwShort(latestA.operating_income)}원으로 적자예요.`);
  }
  if (m.latest_quarter_operating_loss && latestQ) {
    yellow.push(`${latestQ.label} 영업이익이 ${formatKrwShort(latestQ.operating_income)}원으로 적자예요.`);
  }
  if (m.revenue_yoy !== null && m.revenue_yoy <= REVENUE_DROP_PCT) {
    yellow.push(`${latestA?.label ?? "최근 연간"} 매출이 전년보다 ${formatPercent(Math.abs(m.revenue_yoy), false)} 줄었어요.`);
  }
  if (useDebtRule && m.debt_ratio! > DEBT_RATIO_CAUTION) {
    yellow.push(`부채비율이 ${formatPercent(m.debt_ratio, false)}로 200%를 넘어 부채 부담이 큰 편이에요.`);
  }
  if (yellow.length) return { level: "YELLOW", reasons: yellow, metrics: m };

  // GREEN
  const green: string[] = [];
  if (latestA?.operating_income != null) {
    green.push(`${latestA.label} 영업이익 ${formatKrwShort(latestA.operating_income)}원으로 흑자예요.`);
  }
  if (latestQ?.operating_income != null) {
    green.push(`${latestQ.label}에도 영업이익 ${formatKrwShort(latestQ.operating_income)}원으로 흑자를 유지했어요.`);
  }
  if (m.is_financial_company) {
    green.push("금융업은 예금·보험금이 부채로 잡혀 부채비율 기준은 적용하지 않았어요.");
  } else if (m.debt_ratio !== null) {
    green.push(`부채비율 ${formatPercent(m.debt_ratio, false)}로 안정적인 편이에요.`);
  }
  return { level: "GREEN", reasons: green, metrics: m };
}

/**
 * Gemini 에 넘길 "사실 문장" (모든 숫자는 코드 계산값).
 * Gemini 는 이 문장에 없는 숫자를 쓰면 안 되며, 결과 검증에도 이 문장을 씁니다.
 */
export function buildFinancialFacts(
  stockName: string,
  fsLabel: string,
  annual: FinancialPeriodRow[],
  quarterly: FinancialPeriodRow[],
  result: FinancialSignalResult,
): string[] {
  const facts: string[] = [`종목: ${stockName} (${fsLabel} 기준)`, `신호등: ${SIGNAL_LABELS[result.level]}`];
  for (const r of [...annual, ...quarterly]) {
    const parts = [
      r.revenue !== null ? `매출 ${formatKrwShort(r.revenue)}원` : null,
      r.operating_income !== null ? `영업이익 ${formatKrwShort(r.operating_income)}원` : null,
      r.net_income !== null ? `순이익 ${formatKrwShort(r.net_income)}원` : null,
    ].filter(Boolean);
    if (parts.length) facts.push(`${r.label}${r.kind === "quarter" ? "(3개월)" : ""}: ${parts.join(", ")}`);
  }
  const m = result.metrics;
  if (m.revenue_yoy !== null) facts.push(`최근 연간 매출 전년 대비 ${formatPercent(m.revenue_yoy)}`);
  if (m.debt_ratio !== null && !m.is_financial_company) {
    facts.push(`부채비율 ${formatPercent(m.debt_ratio, false)} (${m.debt_ratio_period} 기준)`);
  }
  if (m.latest_cash !== null) facts.push(`현금성자산 ${formatKrwShort(m.latest_cash)}원`);
  if (m.consecutive_operating_loss_years > 0) facts.push(`최근 ${m.consecutive_operating_loss_years}년 연속 영업적자`);
  facts.push(...result.reasons.map((r) => `판정 근거: ${r}`));
  return facts;
}

/** Gemini 를 못 쓸 때 코드가 만드는 기본 2줄 해설 */
export function ruleBasedTwoLines(result: FinancialSignalResult): string[] {
  const head =
    result.level === "GREEN"
      ? result.metrics.is_financial_company
        ? "본업에서 꾸준히 이익을 내고 있는 편이에요."
        : "돈을 잘 벌고 빚 부담도 크지 않은 편이에요."
      : result.level === "YELLOW"
        ? "최근 실적이 약해져서 조심해서 볼 필요가 있어요."
        : "재무 상태가 위험 신호를 보이고 있어 특히 주의가 필요해요.";
  return [head, result.reasons[0] ?? "자세한 숫자는 아래 표에서 확인하세요."];
}

// ─────────────────────────────────────────────────────────────
// 3) [종목 정보] 실적 시계열 · 자산 구성 · 배당 추세 (전부 코드 계산)
// ─────────────────────────────────────────────────────────────

/** 손익 3개 값 + 전년 동기 값 (시계열 계산용 중간 형태) */
export interface IncomePoint {
  period: string;
  label: string;
  kind: "annual" | "quarter";
  revenue: number | null;
  operating_income: number | null;
  net_income: number | null;
  /** 전년 동기(연간은 전년) 매출·영업이익. 모르면 null */
  prev_revenue: number | null;
  prev_operating_income: number | null;
}

function sub(a: number | null, b: number | null): number | null {
  return a !== null && b !== null ? a - b : null;
}

/** 증감률(%) — 기준값이 0 이하이거나 이번 값이 음수면(흑자·적자 전환) 비율이 의미 없으므로 null */
export function changePct(cur: number | null | undefined, base: number | null | undefined): number | null {
  if (cur == null || base == null || !Number.isFinite(cur) || !Number.isFinite(base) || base <= 0 || cur < 0) return null;
  return round1(((cur - base) / base) * 100);
}

function incomeOf(rows: DartAccountRow[], col: AmountColumn) {
  const v = extractColumn(rows, col);
  return { revenue: v.revenue, operating_income: v.operating_income, net_income: v.net_income };
}

function periodOrderOf(period: string): number {
  const m = period.match(/^(\d{4})(?:Q(\d))?$/);
  return m ? Number(m[1]) * 10 + (m[2] ? Number(m[2]) : 4) : 0;
}

/**
 * 분기·반기보고서(최대 3건) + 연간 행 → 최근 4개 분기 손익 (오래된 → 최근).
 * 4분기는 보고서가 따로 없어서 "연간 − 같은 해 3분기 누적"으로 계산합니다.
 * 3분기 누적은 그 해 3분기보고서의 당기 누적, 또는 다음 해 3분기보고서의 전년 누적에서 가져옵니다.
 */
export function buildQuarterIncome(quarterReports: DartReport[], annual: FinancialPeriodRow[]): IncomePoint[] {
  const byPeriod = new Map<string, IncomePoint>();
  for (const rep of quarterReports) {
    if (rep.reprt_code === "11011") continue;
    const q = QUARTER_OF[rep.reprt_code];
    const cur = incomeOf(rep.rows, "thstrm_amount");
    if (cur.revenue === null && cur.operating_income === null) continue;
    const prev = incomeOf(rep.rows, "frmtrm_q_amount");
    const period = `${rep.bsns_year}Q${q}`;
    if (byPeriod.has(period)) continue;
    byPeriod.set(period, {
      period,
      label: `${rep.bsns_year}년 ${q}분기`,
      kind: "quarter",
      ...cur,
      prev_revenue: prev.revenue,
      prev_operating_income: prev.operating_income,
    });
  }

  // 4분기 = 연간 − 3분기 누적
  const nineMonths = new Map<number, ReturnType<typeof incomeOf>>();
  for (const rep of quarterReports) {
    if (rep.reprt_code !== "11014") continue;
    const own = incomeOf(rep.rows, "thstrm_add_amount");
    if (own.revenue !== null || own.operating_income !== null) nineMonths.set(rep.bsns_year, own);
    const last = incomeOf(rep.rows, "frmtrm_add_amount");
    if (!nineMonths.has(rep.bsns_year - 1) && (last.revenue !== null || last.operating_income !== null)) {
      nineMonths.set(rep.bsns_year - 1, last);
    }
  }
  const annualByYear = new Map(annual.map((a) => [Number(a.period), a]));
  for (const [year, nine] of nineMonths) {
    const a = annualByYear.get(year);
    const period = `${year}Q4`;
    if (!a || byPeriod.has(period)) continue;
    const revenue = sub(a.revenue, nine.revenue);
    const operating_income = sub(a.operating_income, nine.operating_income);
    if (revenue === null && operating_income === null) continue;
    const prevA = annualByYear.get(year - 1);
    const prevNine = nineMonths.get(year - 1);
    byPeriod.set(period, {
      period,
      label: `${year}년 4분기`,
      kind: "quarter",
      revenue,
      operating_income,
      net_income: sub(a.net_income, nine.net_income),
      prev_revenue: prevA && prevNine ? sub(prevA.revenue, prevNine.revenue) : null,
      prev_operating_income: prevA && prevNine ? sub(prevA.operating_income, prevNine.operating_income) : null,
    });
  }

  return [...byPeriod.values()].sort((x, y) => periodOrderOf(x.period) - periodOrderOf(y.period)).slice(-4);
}

/** 바로 앞 기간 (2026Q1 → 2025Q4, 2025 → 2024) */
export function previousPeriod(period: string): string | null {
  const m = period.match(/^(\d{4})(?:Q(\d))?$/);
  if (!m) return null;
  const y = Number(m[1]);
  if (!m[2]) return String(y - 1);
  const q = Number(m[2]);
  return q === 1 ? `${y - 1}Q4` : `${y}Q${q - 1}`;
}

function toPoints(items: IncomePoint[]): PerformancePoint[] {
  const byPeriod = new Map(items.map((i) => [i.period, i]));
  return items.map((i) => {
    const before = byPeriod.get(previousPeriod(i.period) ?? "");
    const margin =
      i.revenue !== null && i.operating_income !== null && i.revenue > 0
        ? round1((i.operating_income / i.revenue) * 100)
        : null;
    return {
      period: i.period,
      label: i.label,
      revenue: i.revenue,
      operatingProfit: i.operating_income,
      netIncome: i.net_income,
      operatingMargin: margin,
      yoyRevenuePct: changePct(i.revenue, i.prev_revenue),
      yoyOpPct: changePct(i.operating_income, i.prev_operating_income),
      // 연간은 직전 기 = 전년이라 YoY 와 같으므로 비워 둠
      qoqRevenuePct: i.kind === "quarter" && before ? changePct(i.revenue, before.revenue) : null,
      qoqOpPct: i.kind === "quarter" && before ? changePct(i.operating_income, before.operating_income) : null,
    };
  });
}

/** 연간 행 → 전년 값을 붙인 손익 (오래된 → 최근, 최대 3개) */
export function annualIncome(annual: FinancialPeriodRow[]): IncomePoint[] {
  const sorted = [...annual].sort((x, y) => periodOrder(x) - periodOrder(y)).slice(-3);
  const byYear = new Map(sorted.map((a) => [a.period, a]));
  return sorted.map((a) => {
    const prev = byYear.get(String(Number(a.period) - 1)) ?? null;
    return {
      period: a.period,
      label: a.label,
      kind: "annual",
      revenue: a.revenue,
      operating_income: a.operating_income,
      net_income: a.net_income,
      prev_revenue: prev?.revenue ?? null,
      prev_operating_income: prev?.operating_income ?? null,
    };
  });
}

/** 영업이익 흑자·적자 전환 판정 문구 */
export function operatingTurnLabel(cur: number | null, prev: number | null): string | null {
  if (cur === null) return null;
  if (prev !== null) {
    if (cur > 0 && prev <= 0) return "영업이익 흑자 전환";
    if (cur < 0 && prev >= 0) return "영업이익 적자 전환";
    if (cur < 0 && prev < 0) return "영업적자 지속";
  }
  const yoy = changePct(cur, prev);
  if (cur >= 0 && yoy !== null) return `영업이익 ${formatPercent(yoy)}`;
  return cur >= 0 ? "영업이익 흑자" : "영업적자";
}

/** 최근 분기(없으면 최근 연도) 기준 1줄 실적 판정 */
export function performanceSummaryLine(quarter: IncomePoint[], annual: IncomePoint[]): string {
  const latest = quarter.at(-1) ?? annual.at(-1);
  if (!latest) return "실적 숫자를 찾지 못했어요.";
  const base = latest.kind === "quarter" ? "전년 동기" : "전년";
  const revYoy = changePct(latest.revenue, latest.prev_revenue);
  const parts: string[] = [];
  if (revYoy !== null) parts.push(`매출 ${base} 대비 ${formatPercent(revYoy)}`);
  else if (latest.revenue !== null) parts.push(`매출 ${formatKrwShort(latest.revenue)}원`);
  const op = operatingTurnLabel(latest.operating_income, latest.prev_operating_income);
  if (op) parts.push(op);
  return parts.length ? `${latest.label} ${parts.join(" · ")}` : `${latest.label} 실적 숫자가 일부 비어 있어요.`;
}

export function buildPerformanceSeries(quarterReports: DartReport[], annual: FinancialPeriodRow[]): PerformanceSeries | null {
  const q = buildQuarterIncome(quarterReports, annual);
  const a = annualIncome(annual);
  if (q.length === 0 && a.length === 0) return null;
  return { quarterly: toPoints(q), annual: toPoints(a), summaryLine: performanceSummaryLine(q, a) };
}

/** 가장 최근 재무상태표 기준 자산 = 자본 + 부채 비율. 자산이 없거나 0 이하이면 null */
export function computeBalanceComposition(rows: FinancialPeriodRow[]): BalanceComposition | null {
  const sorted = [...rows].sort((x, y) => periodOrder(y) - periodOrder(x));
  for (const r of sorted) {
    const assets = r.total_assets;
    const liab = r.total_liabilities ?? (assets !== null && r.total_equity !== null ? assets - r.total_equity : null);
    const equity = r.total_equity ?? (assets !== null && liab !== null ? assets - liab : null);
    if (assets === null || liab === null || equity === null || assets <= 0) continue;
    return {
      period: r.label,
      totalAssets: assets,
      totalEquity: equity,
      totalLiabilities: liab,
      equityRatioPct: round1((equity / assets) * 100),
      liabilityRatioPct: round1((liab / assets) * 100),
      isCapitalImpaired: equity <= 0,
    };
  }
  return null;
}

/** Open DART alotMatter 행 (opendart.ts 의 DartDividendRow 와 같은 모양) */
export interface DividendRowInput {
  se: string;
  stock_knd?: string;
  thstrm?: string;
  frmtrm?: string;
  lwfr?: string;
}

function findDividendRow(rows: DividendRowInput[], test: (se: string) => boolean, byStockKind = true): DividendRowInput | null {
  const hits = rows.filter((r) => test(String(r.se ?? "").replace(/\s+/g, "")));
  if (!byStockKind) return hits.find((r) => r.se.includes("연결")) ?? hits[0] ?? null;
  return (
    hits.find((r) => (r.stock_knd ?? "").includes("보통")) ??
    hits.find((r) => !r.stock_knd || r.stock_knd === "-") ??
    null
  );
}

/** 주당배당금 추세: 최근 연도 vs 그 전에 배당한 해 */
export function dividendTrend(years: DividendYear[]): DividendTrend | null {
  const dps = [...years].sort((a, b) => a.year - b.year).map((y) => y.dps ?? 0);
  if (dps.length < 2) return null;
  const latest = dps.at(-1)!;
  const prev = [...dps.slice(0, -1)].reverse().find((v) => v > 0) ?? 0;
  if (latest === 0 && prev === 0) return null;
  if (latest > prev) return "UP";
  if (latest < prev) return "DOWN";
  return "FLAT";
}

/** 사업보고서 배당 사항(당기·전기·전전기) → 3개년 배당 이력 (오래된 → 최근) */
export function buildDividendHistory(
  report: { bsns_year: number; rows: DividendRowInput[] } | null,
  baseMonth: number | null,
): DividendHistory | null {
  if (!report || report.rows.length === 0) return null;
  const dpsRow = findDividendRow(report.rows, (se) => se.includes("주당현금배당금"));
  const yieldRow = findDividendRow(report.rows, (se) => se.includes("현금배당수익률"));
  const payoutRow = findDividendRow(report.rows, (se) => se.includes("현금배당성향"), false);
  const cols = ["lwfr", "frmtrm", "thstrm"] as const;
  const years: DividendYear[] = cols.map((col, i) => ({
    year: report.bsns_year - (2 - i),
    dps: parseAmount(dpsRow?.[col]),
    yieldPct: parseAmount(yieldRow?.[col]),
    payoutPct: parseAmount(payoutRow?.[col]),
  }));
  const hasDividend = years.some((y) => (y.dps ?? 0) > 0);
  return { years, hasDividend, trend: hasDividend ? dividendTrend(years) : null, baseMonth };
}

// ─────────────────────────────────────────────────────────────
// 4) [종목 정보] 기업 2줄 소개 — Gemini 에 줄 사실 문장과 실패 시 기본 문장
// ─────────────────────────────────────────────────────────────

/** 받침이 있으면 "은", 없으면 "는" (한글로 끝나지 않으면 "은(는)") */
export function topicParticle(word: string): string {
  const code = (word.trim().at(-1) ?? "").charCodeAt(0);
  if (!(code >= 0xac00 && code <= 0xd7a3)) return "은(는)";
  return (code - 0xac00) % 28 === 0 ? "는" : "은";
}

export interface CompanyIntroInput {
  stockName: string;
  sector: string | null;
  establishedYear: number | null;
  latestAnnual: FinancialPeriodRow | null;
}

export function buildCompanyFacts(input: CompanyIntroInput): string[] {
  const facts = [`회사 이름: ${input.stockName}`];
  if (input.sector && input.sector !== "기타") facts.push(`업종(앱 분류): ${input.sector}`);
  if (input.establishedYear) facts.push(`설립: ${input.establishedYear}년`);
  const a = input.latestAnnual;
  if (a?.revenue != null) facts.push(`${a.label} 연간 매출: ${formatKrwShort(a.revenue)}원`);
  return facts;
}

/** Gemini 를 못 쓸 때 업종·매출로 만드는 기본 2줄 소개 */
export function ruleBasedCompanyIntro(input: CompanyIntroInput): string[] {
  const name = input.stockName;
  const first =
    input.sector && input.sector !== "기타"
      ? `${name}${topicParticle(name)} ${input.sector} 업종으로 분류된 회사예요.`
      : `${name}${topicParticle(name)} 국내 증시에 상장된 회사예요.`;
  const a = input.latestAnnual;
  const second =
    a?.revenue != null && a.revenue > 0
      ? `${a.label}에 매출 ${formatKrwShort(a.revenue)}원을 올렸어요.`
      : input.establishedYear
        ? `${input.establishedYear}년에 세워진 회사예요.`
        : "자세한 사업 내용은 아래 DART 원문에서 확인할 수 있어요.";
  return [first, second];
}
