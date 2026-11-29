import "server-only";
import { timed } from "@/lib/net/timing";
import type { ChartAiResponse, ChartAnalysisResponse, ChartPreset, ChartRange, OhlcvBar } from "@/types";
import { CHART_PRESET_VALUES } from "@/types";
import { RepoError } from "@/lib/repo/errors";
import { getStock } from "@/lib/repo/stocks";
import { assertStockCode } from "@/lib/repo/watchlist";
import { MarketDataError, fetchDailyBars } from "@/lib/adapters/marketData";
import { analyzePreset, chartFacts } from "@/lib/analysis/chartAnalysis";
import { explainChart } from "@/lib/adapters/gemini";
import { UpstreamError, isRetryableAi, noticeOf } from "@/lib/adapters/upstream";

/**
 * 일봉은 서버 메모리에 5분 캐시 (종목당 외부 요청 1회 → 프리셋을 바꿔도 다시 받지 않음).
 * 만료된 항목도 지우지 않고 남겨 두었다가, 외부 시세가 실패하면 "마지막 정상 결과"로 씁니다.
 */
export const CHART_TTL_MS = 5 * 60 * 1000;
const FORCE_MIN_INTERVAL_MS = 30 * 1000;
const MAX_ENTRIES = 60;

interface BarsEntry {
  bars: OhlcvBar[];
  source: "naver" | "yahoo";
  notices: string[];
  fetched_at: number;
}

const g = globalThis as unknown as {
  __chartBars?: Map<string, BarsEntry>;
  __chartInflight?: Map<string, Promise<BarsEntry>>;
};
const store = (g.__chartBars ??= new Map());
const inflight = (g.__chartInflight ??= new Map());

function remember(code: string, entry: BarsEntry) {
  store.delete(code);
  store.set(code, entry);
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
}

/**
 * [종목 정보] 52주 최고·최저 날짜용 일봉. 차트 탭과 같은 5분 캐시를 함께 써서
 * 차트 탭을 열 때 다시 받지 않습니다. 받지 못하면 null (날짜만 비움).
 */
export async function getDailyBarsQuiet(code: string): Promise<OhlcvBar[] | null> {
  try {
    return (await getBars(code, false)).entry.bars;
  } catch {
    return store.get(code)?.bars ?? null;
  }
}

export function parsePreset(raw: string | null): ChartPreset {
  const v = (raw ?? "ma").toLowerCase();
  if (v === "bollinger") return "bb";
  return (CHART_PRESET_VALUES as readonly string[]).includes(v) ? (v as ChartPreset) : "ma";
}

interface BarsLookup {
  code: string;
  name: string;
  entry: BarsEntry;
  cached: boolean;
  stale: boolean;
  notices: string[];
}

/** 일봉 확보: 5분 메모리 캐시 → 외부 1회(동시 요청은 하나로) → 실패 시 마지막 정상 일봉 */
async function getBars(rawCode: unknown, force: boolean): Promise<BarsLookup> {
  const code = assertStockCode(rawCode);
  // 종목표에 없는 코드도 차트는 보여줌 (시세는 코드만으로 조회 가능)
  const master = await getStock(code).catch(() => null);
  const name = master?.stock_name ?? code;
  const market = master?.market ?? "UNKNOWN";

  const hit = store.get(code);
  const age = hit ? Date.now() - hit.fetched_at : Infinity;
  if (hit && age < CHART_TTL_MS && (!force || age < FORCE_MIN_INTERVAL_MS)) {
    return { code, name, entry: hit, cached: true, stale: false, notices: [] };
  }
  try {
    let job = inflight.get(code);
    if (!job) {
      job = timed("bars_fetch", () => fetchDailyBars(code, market))
        .then((r) => {
          const e: BarsEntry = { ...r, fetched_at: Date.now() };
          remember(code, e);
          return e;
        })
        .finally(() => inflight.delete(code));
      inflight.set(code, job);
    }
    return { code, name, entry: await job, cached: false, stale: false, notices: [] };
  } catch (err) {
    const reason = err instanceof MarketDataError ? err.message : "일봉을 정리하는 중 문제가 생겼어요.";
    if (!(err instanceof MarketDataError)) console.error("[chart] unexpected", err);
    if (!hit) throw new RepoError("UPSTREAM_UNAVAILABLE", `${reason} 잠시 후 다시 시도해 주세요.`, 503);
    return { code, name, entry: hit, cached: true, stale: true, notices: [`${reason} 마지막으로 받아 둔 일봉을 보여드려요.`] };
  }
}

/** [Phase 6] range 를 바꿔도 같은 일봉 캐시를 씀 → 외부 요청은 늘지 않음 (주봉은 일봉을 합쳐 계산) */
export async function getStockChart(
  rawCode: unknown,
  preset: ChartPreset,
  force: boolean,
  range: ChartRange = "6m",
): Promise<ChartAnalysisResponse> {
  const { code, name, entry, cached, stale, notices } = await getBars(rawCode, force);
  const result = analyzePreset(entry.bars, preset, range);
  return {
    stock_code: code,
    stock_name: name,
    preset,
    range,
    ...result,
    source: entry.source,
    fetched_at: new Date(entry.fetched_at).toISOString(),
    cached,
    stale,
    notices: [...entry.notices, ...notices],
  };
}

/**
 * AI 쉬운 해설: 사용자가 버튼을 눌렀을 때만 Gemini 1회.
 * 같은 일봉(같은 수집 시각)에 대한 해설은 30분 동안 서버 메모리에 보관해 다시 부르지 않습니다.
 */
const AI_TTL_MS = 30 * 60 * 1000;
const ga = globalThis as unknown as { __chartAi?: Map<string, { at: number; lines: string[]; facts: string[] }> };
const aiStore = (ga.__chartAi ??= new Map());

export async function getChartAi(rawCode: unknown): Promise<ChartAiResponse> {
  const { code, name, entry } = await getBars(rawCode, false);
  const key = `${code}:${entry.fetched_at}`;
  const hit = aiStore.get(key);
  if (hit && Date.now() - hit.at < AI_TTL_MS) {
    return { ok: true, lines: hit.lines, notice: null, facts: hit.facts, generated_at: new Date(hit.at).toISOString(), cached: true };
  }
  const facts = chartFacts(entry.bars);
  const now = new Date().toISOString();
  if (!facts.length) return { ok: false, lines: [], notice: "해설할 일봉이 부족해요.", facts, generated_at: now, cached: false };
  try {
    const lines = await explainChart({ stockName: name, facts });
    for (const k of aiStore.keys()) if (k.startsWith(`${code}:`)) aiStore.delete(k);
    aiStore.set(key, { at: Date.now(), lines, facts });
    while (aiStore.size > MAX_ENTRIES) aiStore.delete(aiStore.keys().next().value!);
    return { ok: true, lines, notice: null, facts, generated_at: now, cached: false };
  } catch (err) {
    const notice =
      err instanceof UpstreamError && err.kind === "missing_key"
        ? "Gemini 키(GEMINI_API_KEY)가 없어 AI 해설을 만들 수 없어요. 위 항목별 해설은 그대로 볼 수 있어요."
        : noticeOf(err, "gemini");
    return { ok: false, lines: [], notice, facts, generated_at: now, cached: false, retry: isRetryableAi(err) };
  }
}
