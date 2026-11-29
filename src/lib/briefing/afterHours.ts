import type { AfterHoursItem } from "@/types";
import { STOCK_CODE_RE, normalizeStockCode } from "@/lib/stockCode";
import { isPlainStock, parseNum } from "@/lib/adapters/marketData";

/**
 * [Phase 7] 전일 시간외 단일가 강세 종목 (아침 브리핑 배치 전용).
 * 네이버에는 시간외 순위를 주는 무료 목록이 없어서, 두 단계로 모읍니다.
 *  1) 전일 상승률 상위 목록 (m.stock.naver.com/api/stocks/up/{시장}) 코스피·코스닥 각 1회
 *  2) 그 후보 종목마다 개별 시세 (m.stock.naver.com/api/stock/{code}/basic) 의 overMarketPriceInfo
 *     (tradingSessionType = AFTER_MARKET) 시간외 가격을 정규장 종가와 비교해 등락률을 코드로 계산
 * 요청은 모두 10초 제한, 개별 시세는 동시에 5건까지. ETF·스팩 등은 뺍니다.
 * 실패해도 브리핑 생성을 막지 않도록 절대 throw 하지 않고 빈 목록과 실패 사유를 돌려줍니다.
 */
export const AFTER_HOURS_TOP = 5;
/** 시장마다 살펴볼 전일 상승 상위 후보 수 */
export const CANDIDATES_PER_MARKET = 30;
const TIMEOUT_MS = 10_000;
const CONCURRENCY = 5;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

type Market = AfterHoursItem["market"];
const MARKETS: Market[] = ["KOSPI", "KOSDAQ"];

export interface Candidate {
  stock_code: string;
  stock_name: string;
  market: Market;
}

/** /api/stocks/up/{시장} JSON → 후보 종목 (개별 주식만) */
export function parseUpList(json: unknown, market: Market): Candidate[] {
  const stocks = (json as { stocks?: unknown } | null)?.stocks;
  if (!Array.isArray(stocks)) throw new Error("상승 상위 목록 형식이 바뀌었어요");
  const out: Candidate[] = [];
  for (const s of stocks as { itemCode?: unknown; stockName?: unknown; stockEndType?: unknown }[]) {
    const code = normalizeStockCode(String(s?.itemCode ?? ""));
    const name = String(s?.stockName ?? "").trim();
    if (!STOCK_CODE_RE.test(code) || !name) continue;
    if (s.stockEndType && s.stockEndType !== "stock") continue;
    if (!isPlainStock(name)) continue;
    out.push({ stock_code: code, stock_name: name, market });
  }
  return out;
}

interface BasicJson {
  closePrice?: unknown;
  overMarketPriceInfo?: { tradingSessionType?: unknown; overPrice?: unknown } | null;
}

/**
 * /api/stock/{code}/basic JSON → 시간외 단일가 종목 (시간외 정보가 없거나 다른 세션이면 null).
 * 등락률 = (시간외 가격 ÷ 정규장 종가 − 1) × 100, 소수 둘째 자리.
 */
export function parseAfterHoursQuote(json: unknown, c: Candidate): AfterHoursItem | null {
  const j = json as BasicJson | null;
  const info = j?.overMarketPriceInfo;
  if (!info || info.tradingSessionType !== "AFTER_MARKET") return null;
  const price = parseNum(info.overPrice);
  const close = parseNum(j?.closePrice);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(close) || close <= 0) return null;
  const change_rate = Math.round((price / close - 1) * 10_000) / 100;
  return { ...c, price, change_rate };
}

/** 상승 종목만 등락률 높은 순(같으면 코드 순)으로 TOP n, 같은 종목은 한 번만 */
export function pickAfterHoursTop(items: AfterHoursItem[], n = AFTER_HOURS_TOP): AfterHoursItem[] {
  const byCode = new Map<string, AfterHoursItem>();
  for (const i of items) if (i.change_rate > 0 && !byCode.has(i.stock_code)) byCode.set(i.stock_code, i);
  return [...byCode.values()]
    .sort((a, b) => b.change_rate - a.change_rate || a.stock_code.localeCompare(b.stock_code))
    .slice(0, n);
}

/** DB payload → 화면용 (형식이 다르거나 옛 브리핑이면 []) */
export function parseStoredAfterHours(raw: unknown): AfterHoursItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (i): i is AfterHoursItem =>
        typeof i?.stock_code === "string" &&
        STOCK_CODE_RE.test(i.stock_code) &&
        typeof i.stock_name === "string" &&
        (i.market === "KOSPI" || i.market === "KOSDAQ") &&
        typeof i.price === "number" &&
        typeof i.change_rate === "number",
    )
    .slice(0, AFTER_HOURS_TOP);
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "User-Agent": UA, Accept: "application/json", Referer: "https://m.stock.naver.com/" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function reasonOf(e: unknown): string {
  return e instanceof Error ? (e.name === "TimeoutError" ? "10초 안에 응답 없음" : e.message) : String(e);
}

export interface AfterHoursResult {
  items: AfterHoursItem[];
  failures: { market: string; reason: string }[];
  /** 시간외 가격을 확인한 후보 수 (로그용) */
  checked: number;
}

/** 전일 상승 상위 후보 → 시간외 강세 TOP 5 (일부 실패해도 나머지로 진행, 절대 throw 하지 않음) */
export async function fetchAfterHoursTop(): Promise<AfterHoursResult> {
  const failures: AfterHoursResult["failures"] = [];
  const lists = await Promise.allSettled(
    MARKETS.map(async (m) =>
      parseUpList(await getJson(`https://m.stock.naver.com/api/stocks/up/${m}?page=1&pageSize=${CANDIDATES_PER_MARKET}`), m),
    ),
  );
  const candidates: Candidate[] = [];
  lists.forEach((r, i) => {
    if (r.status === "fulfilled") candidates.push(...r.value);
    else failures.push({ market: `${MARKETS[i]} 후보 목록`, reason: reasonOf(r.reason) });
  });

  const found: AfterHoursItem[] = [];
  let failed = 0;
  let firstReason = "";
  let next = 0;
  const worker = async () => {
    while (next < candidates.length) {
      const c = candidates[next++];
      try {
        const item = parseAfterHoursQuote(await getJson(`https://m.stock.naver.com/api/stock/${encodeURIComponent(c.stock_code)}/basic`), c);
        if (item) found.push(item);
      } catch (e) {
        failed++;
        firstReason ||= reasonOf(e);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, worker));
  if (failed) failures.push({ market: `개별 시세 ${failed}건`, reason: firstReason });

  return { items: pickAfterHoursTop(found), failures, checked: candidates.length - failed };
}
