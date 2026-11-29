import "server-only";
import type { HeatmapItem, HeatmapPayload, QuotesResponse, StockQuote } from "@/types";
import { readCache } from "@/lib/repo/cache";
import { RepoError } from "@/lib/repo/errors";
import { WATCHLIST_MAX } from "@/lib/repo/watchlist";
import { STOCK_CODE_RE, normalizeStockCode } from "@/lib/stockCode";
import { MarketDataError, fetchNaverQuote } from "@/lib/adapters/marketData";
import { HEATMAP_TTL_MS } from "./marketHeatmap";

/**
 * [Phase 5] 관심종목·상세 헤더 현재가.
 *  1) heatmap_cache(전체 시장) 최신 스냅샷에서 먼저 찾음 → 외부 요청 0회
 *  2) 스냅샷에 없는 종목만 네이버 모바일 개별 시세로 보충 (최대 15개, 동시에 5건, 10초 타임아웃)
 *  3) 보충 결과는 서버 메모리에 90초 보관. 일부 실패하면 그 종목만 null
 */
export const QUOTE_TTL_MS = 90 * 1000;
const CONCURRENCY = 5;

interface QuoteEntry {
  quote: StockQuote;
  at: number;
}

const g = globalThis as unknown as {
  __quoteCache?: Map<string, QuoteEntry>;
  __quoteInflight?: Map<string, Promise<StockQuote>>;
};
const store: Map<string, QuoteEntry> = (g.__quoteCache ??= new Map());
const inflight: Map<string, Promise<StockQuote>> = (g.__quoteInflight ??= new Map());

/** "005930,000660" → 대문자·중복 제거·형식 검사된 코드 목록 (최대 15개) */
export function parseCodes(raw: string | null): string[] {
  const codes = [...new Set((raw ?? "").split(",").map(normalizeStockCode).filter(Boolean))];
  const bad = codes.find((c) => !STOCK_CODE_RE.test(c));
  if (bad) throw new RepoError("INVALID_STOCK_CODE", "종목코드는 6자리(숫자 또는 영문 대문자)여야 합니다.", 400);
  if (codes.length > WATCHLIST_MAX) {
    throw new RepoError("LIMIT_EXCEEDED", `시세는 한 번에 ${WATCHLIST_MAX}개까지만 볼 수 있어요.`, 400);
  }
  return codes;
}

/** 동시에 limit 개까지만 실행하는 Promise.allSettled */
async function settleLimited<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { status: "fulfilled", value: await run(items[i]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function fromSnapshot(item: HeatmapItem, asOf: string): StockQuote {
  return {
    stock_code: item.stock_code,
    price: item.price,
    change_pct: item.change_pct,
    trading_value: item.trading_value,
    source: "heatmap",
    as_of: asOf,
  };
}

function fetchOne(code: string): Promise<StockQuote> {
  const hit = store.get(code);
  if (hit && Date.now() - hit.at < QUOTE_TTL_MS) return Promise.resolve(hit.quote);
  let job = inflight.get(code);
  if (!job) {
    job = fetchNaverQuote(code)
      .then((q) => {
        const quote: StockQuote = { ...q, stock_code: code, trading_value: null, source: "naver", as_of: new Date().toISOString() };
        store.set(code, { quote, at: Date.now() });
        if (store.size > 500) store.delete(store.keys().next().value!);
        return quote;
      })
      .finally(() => inflight.delete(code));
    inflight.set(code, job);
  }
  return job;
}

export async function getQuotes(codes: string[]): Promise<QuotesResponse> {
  const quotes: Record<string, StockQuote | null> = Object.fromEntries(codes.map((c) => [c, null]));
  const notices: string[] = [];
  if (codes.length === 0) return { quotes, notices, updated_at: new Date().toISOString() };

  // 1) 히트맵 스냅샷 (만료된 것도 읽어 두고, 신선할 때만 바로 사용)
  const snap = await readCache<HeatmapPayload>("heatmap_cache", "ALL", { allowExpired: true });
  const snapByCode = new Map<string, HeatmapItem>();
  for (const i of [...(snap?.payload.items ?? []), ...(snap?.payload.top_trading ?? [])]) snapByCode.set(i.stock_code, i);
  const snapAt = snap?.payload.updated_at ?? "";
  const snapFresh = !!snap && Date.now() - new Date(snapAt).getTime() < HEATMAP_TTL_MS;

  const missing: string[] = [];
  for (const c of codes) {
    const item = snapByCode.get(c);
    if (item && snapFresh) quotes[c] = fromSnapshot(item, snapAt);
    else missing.push(c);
  }

  // 2) 나머지만 네이버 개별 시세로 보충
  const settled = await settleLimited(missing, CONCURRENCY, fetchOne);
  let failed = 0;
  let firstError: unknown = null;
  settled.forEach((r, i) => {
    const code = missing[i];
    if (r.status === "fulfilled") {
      quotes[code] = r.value;
      return;
    }
    // 개별 시세가 실패하면 오래된 스냅샷 값이라도 보여 줌
    const old = snapByCode.get(code);
    if (old) quotes[code] = fromSnapshot(old, snapAt);
    else failed++;
    firstError ??= r.reason;
  });
  if (failed) {
    const reason = firstError instanceof MarketDataError ? ` ${firstError.message}` : "";
    notices.push(`${failed}개 종목의 현재가를 받지 못했어요.${reason}`);
  }
  return { quotes, notices, updated_at: new Date().toISOString() };
}
