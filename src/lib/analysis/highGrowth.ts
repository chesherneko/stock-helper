/**
 * [공시·테마 레이더] 3년 연속 영업이익 +25% 고성장주 판정 — 100% 코드 (SPEC_RADAR 3.3).
 * Open DART fnlttMultiAcnt.json(다중회사 주요계정) 응답을 해마다 영업이익 표로 바꾸고 규칙으로 거릅니다.
 */

/** fnlttMultiAcnt.json 한 행 (필요한 값만) */
export interface MultiAcntRow {
  corp_code?: string;
  stock_code?: string;
  bsns_year?: string;
  account_nm?: string;
  fs_div?: string;
  thstrm_amount?: string;
  frmtrm_amount?: string;
  bfefrmtrm_amount?: string;
}

export type FsDivCode = "CFS" | "OFS";

export interface OpSeries {
  corp_code: string;
  fs_div: FsDivCode;
  /** 오래된 해 → 최근 해 */
  op_profits: { year: number; amount: number }[];
}

export interface GrowthVerdict {
  qualified: boolean;
  /** 3개 구간 성장률 (%), 소수 둘째 자리 */
  growth_rates: number[];
  /** 3년 연평균 성장률 (%) */
  cagr_pct: number | null;
  reason: "OK" | "MISSING_YEARS" | "NOT_PROFITABLE" | "SLOW_GROWTH";
}

export const MIN_GROWTH = 0.25;

/** "1,234,567" / "-1,234" / "" / "-" → 숫자 또는 null */
export function parseDartAmount(raw: string | undefined): number | null {
  const s = (raw ?? "").replace(/[,\s]/g, "");
  if (!s || s === "-") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

const isOpProfit = (name: string | undefined) => /^영업이익/.test((name ?? "").replace(/\s+/g, ""));

/** 한 해 사업보고서 응답 → 회사·구분별 { 연도: 영업이익 } */
export function opProfitsByCorp(rows: MultiAcntRow[], bsnsYear: number): Map<string, Partial<Record<FsDivCode, Map<number, number>>>> {
  const out = new Map<string, Partial<Record<FsDivCode, Map<number, number>>>>();
  for (const r of rows) {
    if (!r.corp_code || !isOpProfit(r.account_nm)) continue;
    const fs = r.fs_div === "CFS" || r.fs_div === "OFS" ? r.fs_div : null;
    if (!fs) continue;
    const entry = out.get(r.corp_code) ?? {};
    const years = entry[fs] ?? new Map<number, number>();
    const pairs: [number, string | undefined][] = [
      [bsnsYear, r.thstrm_amount],
      [bsnsYear - 1, r.frmtrm_amount],
      [bsnsYear - 2, r.bfefrmtrm_amount],
    ];
    for (const [y, raw] of pairs) {
      const v = parseDartAmount(raw);
      // 같은 해가 두 번 나오면(계정이 겹침) 처음 값 유지
      if (v !== null && !years.has(y)) years.set(y, v);
    }
    entry[fs] = years;
    out.set(r.corp_code, entry);
  }
  return out;
}

/**
 * 기준 연도 Y0 보고서 + Y0-1 보고서 → 4개년 영업이익.
 * 연결(CFS) 우선, 없으면 개별(OFS). 두 보고서는 같은 구분만 섞습니다 (연결·개별이 섞이면 성장률이 왜곡됨).
 */
export function buildOpSeries(
  corpCode: string,
  latest: Partial<Record<FsDivCode, Map<number, number>>> | undefined,
  previous: Partial<Record<FsDivCode, Map<number, number>>> | undefined,
  baseYear: number,
): OpSeries | null {
  const fs: FsDivCode | null = latest?.CFS?.has(baseYear) ? "CFS" : latest?.OFS?.has(baseYear) ? "OFS" : null;
  if (!fs) return null;
  const merged = new Map<number, number>(latest?.[fs] ?? []);
  for (const [y, v] of previous?.[fs] ?? []) if (!merged.has(y)) merged.set(y, v);
  const years = [baseYear - 3, baseYear - 2, baseYear - 1, baseYear];
  if (!years.every((y) => merged.has(y))) return null;
  return { corp_code: corpCode, fs_div: fs, op_profits: years.map((year) => ({ year, amount: merged.get(year)! })) };
}

/**
 * 기준 연도 보고서(최근 3개년)만 보고 "4개년째를 더 물어볼 만한지".
 * 3개년 모두 흑자 + 2개 구간 모두 +25% 이상인 회사만 한 해 앞 보고서가 필요합니다
 * (나머지는 4개년째가 어떻든 evaluateGrowth 를 통과할 수 없음). DART 호출을 크게 줄이려고 씁니다.
 */
export function needsEarlierYear(
  latest: Partial<Record<FsDivCode, Map<number, number>>> | undefined,
  baseYear: number,
): boolean {
  const fs: FsDivCode | null = latest?.CFS?.has(baseYear) ? "CFS" : latest?.OFS?.has(baseYear) ? "OFS" : null;
  if (!fs) return false;
  const years = latest![fs]!;
  const amounts = [baseYear - 2, baseYear - 1, baseYear].map((y) => years.get(y));
  // 앞 두 해가 이 보고서에 없으면 한 해 앞 보고서로 채워야 하므로 물어봄
  if (amounts[0] === undefined || amounts[1] === undefined) return amounts[2]! > 0;
  const [a, b, c] = amounts as number[];
  if (!(a > 0 && b > 0 && c > 0)) return false;
  return (b - a) / a >= MIN_GROWTH && (c - b) / b >= MIN_GROWTH;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** 4개년 모두 흑자 + 3개 구간 모두 +25% 이상이면 통과 */
export function evaluateGrowth(opProfits: { year: number; amount: number }[]): GrowthVerdict {
  const sorted = [...opProfits].sort((a, b) => a.year - b.year);
  const consecutive = sorted.length === 4 && sorted.every((p, i) => i === 0 || p.year === sorted[i - 1].year + 1);
  if (!consecutive) return { qualified: false, growth_rates: [], cagr_pct: null, reason: "MISSING_YEARS" };
  // 적자→흑자 기저효과 왜곡을 막기 위해 4개년 모두 0 초과
  if (!sorted.every((p) => p.amount > 0)) return { qualified: false, growth_rates: [], cagr_pct: null, reason: "NOT_PROFITABLE" };
  const rates = [1, 2, 3].map((i) => (sorted[i].amount - sorted[i - 1].amount) / sorted[i - 1].amount);
  const cagr = Math.pow(sorted[3].amount / sorted[0].amount, 1 / 3) - 1;
  return {
    qualified: rates.every((r) => r >= MIN_GROWTH),
    growth_rates: rates.map((r) => round2(r * 100)),
    cagr_pct: round2(cagr * 100),
    reason: rates.every((r) => r >= MIN_GROWTH) ? "OK" : "SLOW_GROWTH",
  };
}

/**
 * 기준 사업연도: 사업보고서 제출 기한(3월 말)이 지나 4월부터는 작년, 그 전에는 재작년.
 * kstMonth 는 1~12.
 */
export function defaultBaseYear(kstYear: number, kstMonth: number): number {
  return kstMonth >= 4 ? kstYear - 1 : kstYear - 2;
}

export interface LatestFundamental {
  fs_div: FsDivCode;
  /** 오래된 해 → 최근 해 (있는 해만) */
  op_profits: { year: number; amount: number }[];
  /** 최근 1년 영업이익 증가율 (%). 두 해 모두 흑자일 때만 */
  op_growth_pct: number | null;
  /** 기준 연도 영업이익 ≤ 0 */
  loss_latest: boolean;
}

/**
 * [오늘의 후보] 고성장 판정과 같은 응답으로 전 종목 "최근 연도 실적" 한 줄 (stock_fundamentals).
 * 4개년이 다 없어도 기준 연도만 있으면 만듭니다. 연결(CFS) 우선, 없으면 개별(OFS).
 */
export function latestFundamental(
  latest: Partial<Record<FsDivCode, Map<number, number>>> | undefined,
  previous: Partial<Record<FsDivCode, Map<number, number>>> | undefined,
  baseYear: number,
): LatestFundamental | null {
  const fs: FsDivCode | null = latest?.CFS?.has(baseYear) ? "CFS" : latest?.OFS?.has(baseYear) ? "OFS" : null;
  if (!fs) return null;
  const merged = new Map<number, number>(latest?.[fs] ?? []);
  for (const [y, v] of previous?.[fs] ?? []) if (!merged.has(y)) merged.set(y, v);
  const op_profits = [...merged.entries()]
    .filter(([y]) => y <= baseYear && y >= baseYear - 3)
    .sort((a, b) => a[0] - b[0])
    .map(([year, amount]) => ({ year, amount }));
  const cur = merged.get(baseYear)!;
  const prev = merged.get(baseYear - 1);
  const op_growth_pct = prev !== undefined && prev > 0 && cur > 0 ? round2(((cur - prev) / prev) * 100) : null;
  return { fs_div: fs, op_profits, op_growth_pct, loss_latest: cur <= 0 };
}
