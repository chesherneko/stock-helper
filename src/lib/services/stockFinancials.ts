import "server-only";
import { timed } from "@/lib/net/timing";
import {
  FINANCIAL_SCHEMA_VERSION,
  FS_DIV_LABEL,
  type CompanyIntro,
  type DartReportRef,
  type FinancialResponse,
  type FinancialSummary,
} from "@/types";
import { readCache, writeCache } from "@/lib/repo/cache";
import { dartApiKey } from "@/lib/adapters/env";
import {
  fetchCompanyInfo,
  fetchDividendReport,
  fetchFinancialReports,
  findLatestPeriodicReport,
} from "@/lib/adapters/opendart";
import { explainFinancials } from "@/lib/adapters/gemini";
import { UpstreamError, isRetryableAi, noticeOf } from "@/lib/adapters/upstream";
import {
  buildCompanyFacts,
  buildDividendHistory,
  buildFinancialFacts,
  buildPerformanceSeries,
  computeBalanceComposition,
  evaluateFinancialSignal,
  isFinancialCompany,
  normalizeAnnualReports,
  normalizeQuarterReport,
  ruleBasedCompanyIntro,
  ruleBasedTwoLines,
} from "@/lib/analysis/financialSignal";
import { resolveStock } from "./resolveStock";

/** 재무는 분기마다 바뀌므로 14일 장기 캐시. Gemini 키가 없어 기본 해설인 결과는 6시간. 일시 오류 결과는 저장 안 함. */
export const FINANCIAL_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const FALLBACK_TTL_MS = 6 * 60 * 60 * 1000;

function empty(notices: string[]): FinancialResponse {
  return { summary: null, notices: [...new Set(notices)], cached: false, expires_at: null };
}

export async function getStockFinancials(rawCode: unknown, force: boolean): Promise<FinancialResponse> {
  const { stock, corpCode, notices } = await resolveStock(rawCode);

  if (!force) {
    const hit = await readCache<FinancialSummary>("financial_cache", stock.stock_code);
    // [종목 정보] 예전 형식(schemaVersion 없음) 캐시는 미스로 보고 한 번 새로 만듦
    if (hit && hit.payload.schemaVersion === FINANCIAL_SCHEMA_VERSION) return { summary: hit.payload, notices: hit.payload.notices, cached: true, expires_at: hit.expires_at };
  }

  if (!dartApiKey()) {
    return empty([...notices, "Open DART 키(OPENDART_API_KEY)가 설정되지 않아 재무제표를 불러올 수 없어요."]);
  }
  if (!corpCode) return empty(notices.length ? notices : ["이 종목의 DART 고유번호가 없어 재무제표를 찾을 수 없어요."]);

  // 재무제표 · 최신 정기보고서 링크 · 기업개황 · 배당을 병렬 조회 (재무 외에는 실패해도 무시)
  const [finRes, reportRes, companyRes, dividendRes] = await Promise.allSettled([
    timed("dart_fin", () => fetchFinancialReports(corpCode)),
    timed("dart_report", () => findLatestPeriodicReport(corpCode)),
    timed("dart_company", () => fetchCompanyInfo(corpCode)),
    timed("dart_dividend", () => fetchDividendReport(corpCode)),
  ]);
  const company = companyRes.status === "fulfilled" ? companyRes.value : null;
  if (finRes.status === "rejected") return empty([...notices, noticeOf(finRes.reason, "dart")]);
  const reports = finRes.value;
  const latest_report: DartReportRef | null = reportRes.status === "fulfilled" ? reportRes.value : null;

  if (!reports) {
    return empty([
      ...notices,
      "Open DART에 이 종목의 재무제표가 아직 없어요. 새로 상장했거나 스팩·리츠처럼 재무 공시 형식이 다른 회사일 수 있어요.",
    ]);
  }

  // ── 정규화 + 규칙 판정 (전부 코드) ──
  const annual = normalizeAnnualReports(reports.annualReports);
  const quarterly = reports.quarterReports
    .map(normalizeQuarterReport)
    .filter((r): r is NonNullable<typeof r> => r !== null);
  const isFinancial = isFinancialCompany(stock.stock_name, stock.custom_sector);
  const result = evaluateFinancialSignal({ annual, quarterly, isFinancial });
  if (!result) {
    return empty([...notices, "재무제표에서 영업이익 항목을 찾지 못해 신호등을 만들 수 없어요. 아래 DART 원문을 확인해 주세요."]);
  }
  if (reports.api === "fnlttSinglAcnt") {
    notices.push("상세 재무제표가 없어 요약 재무제표로 계산했어요 (현금성자산은 빠질 수 있어요).");
  }

  // ── [종목 정보] 실적 시계열 · 자산 구성 · 배당 (전부 코드 계산) ──
  const performanceSeries = buildPerformanceSeries(reports.quarterHistory, annual);
  const balanceComposition = computeBalanceComposition([...annual, ...quarterly]);
  const dividend = buildDividendHistory(dividendRes.status === "fulfilled" ? dividendRes.value : null, company?.acc_mt ?? null);
  const introInput = {
    stockName: stock.stock_name,
    sector: stock.custom_sector ?? null,
    establishedYear: company?.est_year ?? null,
    latestAnnual: annual.at(-1) ?? null,
  };

  // ── Gemini 2줄 해설 + 기업 2줄 소개 (한 번의 호출, 코드가 만든 사실만 전달, 실패 시 규칙 문장) ──
  const fsLabel = FS_DIV_LABEL[reports.fs_div];
  const facts = buildFinancialFacts(stock.stock_name, fsLabel, annual, quarterly, result);
  let ai_two_lines: string[];
  let introLines: string[] | null = null;
  let ai_generated = false;
  let aiFailed = false;
  let aiRetry = false;
  try {
    const ai = await timed("gemini", () =>
      explainFinancials({ stockName: stock.stock_name, facts, companyFacts: buildCompanyFacts(introInput) }),
    );
    ai_two_lines = ai.lines;
    introLines = ai.intro;
    ai_generated = true;
  } catch (err) {
    aiFailed = !(err instanceof UpstreamError && err.kind === "missing_key");
    aiRetry = isRetryableAi(err);
    notices.push(noticeOf(err, "gemini"));
    ai_two_lines = ruleBasedTwoLines(result);
  }
  const companyIntro: CompanyIntro = {
    lines: introLines ?? ruleBasedCompanyIntro(introInput),
    aiGenerated: introLines !== null,
    settlementMonth: company?.acc_mt ?? null,
    establishedYear: company?.est_year ?? null,
    homepage: company?.hm_url ?? null,
  };

  const summary: FinancialSummary = {
    stock_code: stock.stock_code,
    stock_name: stock.stock_name,
    fs_div: reports.fs_div,
    signal_level: result.level,
    signal_reasons: result.reasons,
    metrics: result.metrics,
    annual,
    quarterly,
    ai_two_lines,
    ai_generated,
    latest_report,
    notices: [...new Set(notices)],
    ...(aiRetry ? { ai_retry: true } : {}),
    generated_at: new Date().toISOString(),
    schemaVersion: FINANCIAL_SCHEMA_VERSION,
    companyIntro,
    performanceSeries,
    balanceComposition,
    dividend,
  };

  // AI 해설이 일시 오류로 빠졌으면 저장하지 않음 → 새로고침하면 다시 시도
  if (aiFailed) return { summary, notices: summary.notices, cached: false, expires_at: null };

  const saved = await writeCache(
    "financial_cache",
    stock.stock_code,
    summary,
    ai_generated ? FINANCIAL_TTL_MS : FALLBACK_TTL_MS,
    { fs_div: summary.fs_div, signal_level: summary.signal_level },
  );
  return { summary, notices: summary.notices, cached: false, expires_at: saved.expires_at };
}
