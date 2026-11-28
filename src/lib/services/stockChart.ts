import "server-only";
import type { ChartAnalysisResponse, ChartPreset, OhlcvBar } from "@/types";
import { CHART_PRESET_VALUES } from "@/types";
import { RepoError } from "@/lib/repo/errors";
import { getStock } from "@/lib/repo/stocks";
import { assertStockCode } from "@/lib/repo/watchlist";
import { MarketDataError, fetchDailyBars } from "@/lib/adapters/marketData";
import { analyzePreset } from "@/lib/analysis/chartAnalysis";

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

export function parsePreset(raw: string | null): ChartPreset {
  const v = (raw ?? "ma").toLowerCase();
  if (v === "bollinger") return "bb";
  return (CHART_PRESET_VALUES as readonly string[]).includes(v) ? (v as ChartPreset) : "ma";
}

export async function getStockChart(rawCode: unknown, preset: ChartPreset, force: boolean): Promise<ChartAnalysisResponse> {
  const code = assertStockCode(rawCode);
  // 종목표에 없는 코드도 차트는 보여줌 (시세는 코드만으로 조회 가능)
  const master = await getStock(code).catch(() => null);
  const name = master?.stock_name ?? code;
  const market = master?.market ?? "UNKNOWN";

  const hit = store.get(code);
  const age = hit ? Date.now() - hit.fetched_at : Infinity;
  let entry: BarsEntry | undefined;
  let cached = false;
  let stale = false;
  const notices: string[] = [];

  if (hit && age < CHART_TTL_MS && (!force || age < FORCE_MIN_INTERVAL_MS)) {
    entry = hit;
    cached = true;
  } else {
    try {
      let job = inflight.get(code);
      if (!job) {
        job = fetchDailyBars(code, market)
          .then((r) => {
            const e: BarsEntry = { ...r, fetched_at: Date.now() };
            remember(code, e);
            return e;
          })
          .finally(() => inflight.delete(code));
        inflight.set(code, job);
      }
      entry = await job;
    } catch (err) {
      const reason = err instanceof MarketDataError ? err.message : "일봉을 정리하는 중 문제가 생겼어요.";
      if (!(err instanceof MarketDataError)) console.error("[chart] unexpected", err);
      if (!hit) throw new RepoError("UPSTREAM_UNAVAILABLE", `${reason} 잠시 후 다시 시도해 주세요.`, 503);
      entry = hit;
      cached = true;
      stale = true;
      notices.push(`${reason} 마지막으로 받아 둔 일봉을 보여드려요.`);
    }
  }

  if (!entry) throw new RepoError("UPSTREAM_UNAVAILABLE", "일봉을 불러오지 못했어요.", 503);
  const result = analyzePreset(entry.bars, preset);
  return {
    stock_code: code,
    stock_name: name,
    preset,
    ...result,
    source: entry.source,
    fetched_at: new Date(entry.fetched_at).toISOString(),
    cached,
    stale,
    notices: [...entry.notices, ...notices],
  };
}
