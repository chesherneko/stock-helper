import "server-only";
import type { InvestorDay, MarketSnapshotItem, OhlcvBar } from "@/types";
import { STOCK_CODE_RE, normalizeStockCode } from "@/lib/stockCode";
import { kstYmd } from "@/lib/time/kst";

/**
 * [Phase 3] 시세 데이터 어댑터
 *
 * 요청 수 원칙 (대량 개별 호출 금지):
 *  - 시장 스냅샷: 시장 "목록" 엔드포인트만 사용. 코스피·코스닥 × (시가총액 상위, 거래 상위) = 최대 4회.
 *    종목마다 개별 시세를 부르지 않습니다.
 *  - 일봉: 종목 1개당 네이버 1회, 실패할 때만 Yahoo 폴백 1~2회.
 *  - 모든 외부 fetch 에 10초 타임아웃(AbortSignal.timeout(10000)).
 *
 * 소스는 이 파일만 바꾸면 교체할 수 있도록 서비스 레이어와 분리해 두었습니다.
 */

export const FETCH_TIMEOUT_MS = 10_000;

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** 외부 시세 장애 (사용자에게 그대로 보여줄 수 있는 한국어 message) */
export class MarketDataError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "MarketDataError";
  }
}

export type FetchSource = "네이버 금융" | "Yahoo Finance";

/** 외부 텍스트 1회 조회 (10초 타임아웃, 실패 시 한국어 MarketDataError) */
export async function getText(
  source: FetchSource,
  url: string,
  { encoding = "utf-8", referer }: { encoding?: string; referer?: string } = {},
): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, {
      cache: "no-store",
      headers: {
        "User-Agent": UA,
        Accept: "application/json,text/html;q=0.9,*/*;q=0.5",
        "Accept-Language": "ko-KR,ko;q=0.9",
        ...(referer ? { Referer: referer } : {}),
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const timeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new MarketDataError(
      timeout ? `${source} 응답이 10초 안에 오지 않았어요.` : `${source}에 연결하지 못했어요.`,
      { cause: err },
    );
  }
  if (!res.ok) throw new MarketDataError(`${source}가 요청을 거절했어요(${res.status}).`);
  const buf = await res.arrayBuffer();
  try {
    return new TextDecoder(encoding).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

// ─────────────────────────────────────────────────────────────
// 숫자 파싱
// ─────────────────────────────────────────────────────────────

/** "71,200" / "+1.25%" / "-300" → 숫자 (실패 시 NaN) */
export function parseNum(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  const s = v.replace(/[,%\s원]/g, "").replace(/^\+/, "");
  if (!s || s === "-" || s === "N/A") return NaN;
  return Number(s);
}

/** "1조 2,345억원" / "8,801억원" / "950만원" → 원 */
export function parseHangeulKrw(v: unknown): number {
  if (typeof v !== "string" || !/[조억만]/.test(v)) return NaN;
  const s = v.replace(/[,\s원]/g, "");
  let total = 0;
  let matched = false;
  for (const [, num, unit] of s.matchAll(/([\d.]+)(조|억|만)/g)) {
    matched = true;
    total += Number(num) * (unit === "조" ? 1e12 : unit === "억" ? 1e8 : 1e4);
  }
  return matched ? total : NaN;
}

/** ETF·ETN·스팩 등 개별 기업이 아닌 상품은 시장 목록에서 제외 */
const NON_STOCK_RE =
  /^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|HANARO|KOSEF|ARIRANG|PLUS|KIWOOM|TIMEFOLIO|WOORI|BNK|TREX|UNICORN|FOCUS|마이티|에셋플러스|히어로즈|파워|1Q|VITA|DAISHIN343|ITF|KoAct|TRUSTON)(?=\s|$)|ETN|스팩|선물|인버스|레버리지|\d+호$/i;

export function isPlainStock(name: string): boolean {
  return !NON_STOCK_RE.test(name);
}

// ─────────────────────────────────────────────────────────────
// 시장 스냅샷: 네이버 금융 시장 목록 (최대 4회)
// ─────────────────────────────────────────────────────────────

type ListMarket = MarketSnapshotItem["market"];

interface NaverMobileStock {
  itemCode?: string;
  stockName?: string;
  stockEndType?: string;
  closePrice?: string;
  fluctuationsRatio?: string;
  compareToPreviousPrice?: { name?: string; code?: string };
  accumulatedTradingValue?: string; // 백만원
  accumulatedTradingValueKrwHangeul?: string;
  marketValue?: string; // 억원
  marketValueHangeul?: string;
  /** 시세 시각 (예: "2026-12-02T15:30:00+09:00") */
  localTradedAt?: string;
}

/** 등락 방향(code/name)으로 부호를 붙인 숫자 (네이버는 하락에도 양수로 줄 때가 있음) */
export function signedRatio(raw: unknown, direction?: { name?: string; code?: string }): number {
  const v = parseNum(raw);
  if (!Number.isFinite(v)) return NaN;
  const name = direction?.name ?? "";
  const code = direction?.code ?? "";
  if (/FALL|LOWER/.test(name) || code === "4" || code === "5") return -Math.abs(v);
  if (/RIS|UPPER/.test(name) || code === "1" || code === "2") return Math.abs(v);
  return v;
}

/** m.stock.naver.com 시가총액 상위 목록 JSON → 스냅샷 */
export function parseNaverMarketValue(json: unknown, market: ListMarket): MarketSnapshotItem[] {
  const stocks = (json as { stocks?: NaverMobileStock[] } | null)?.stocks;
  if (!Array.isArray(stocks)) throw new MarketDataError("네이버 금융 시가총액 목록 형식이 바뀌었어요.");
  const out: MarketSnapshotItem[] = [];
  for (const s of stocks) {
    const code = normalizeStockCode(String(s.itemCode ?? ""));
    const name = String(s.stockName ?? "").trim();
    if (!STOCK_CODE_RE.test(code) || !name) continue;
    if (s.stockEndType && s.stockEndType !== "stock") continue;
    if (!isPlainStock(name)) continue;
    const tvHangeul = parseHangeulKrw(s.accumulatedTradingValueKrwHangeul);
    const capHangeul = parseHangeulKrw(s.marketValueHangeul);
    const item: MarketSnapshotItem = {
      stock_code: code,
      stock_name: name,
      market,
      price: parseNum(s.closePrice),
      change_pct: signedRatio(s.fluctuationsRatio, s.compareToPreviousPrice),
      trading_value: Number.isFinite(tvHangeul) ? tvHangeul : parseNum(s.accumulatedTradingValue) * 1e6,
      market_cap: Number.isFinite(capHangeul) ? capHangeul : parseNum(s.marketValue) * 1e8,
    };
    if (isValidSnapshot(item)) out.push(item);
  }
  return out;
}

function isValidSnapshot(i: MarketSnapshotItem): boolean {
  return (
    Number.isFinite(i.price) &&
    i.price > 0 &&
    Number.isFinite(i.change_pct) &&
    Number.isFinite(i.trading_value) &&
    i.trading_value >= 0 &&
    Number.isFinite(i.market_cap) &&
    i.market_cap > 0
  );
}

const LIST_SIZE = 100;
const MARKETS: { market: ListMarket }[] = [
  { market: "KOSPI" },
  { market: "KOSDAQ" },
];

/** m.stock.naver.com 순위 목록 (marketValue: 시가총액 상위 · up: 상승률 상위 · quantTop: 거래량 상위) — 응답 모양이 같음 */
type MobileListKind = "marketValue" | "up" | "quantTop";

async function fetchMobileJson(kind: MobileListKind, market: ListMarket, label: string, page = 1): Promise<unknown> {
  const text = await getText(
    "네이버 금융",
    `https://m.stock.naver.com/api/stocks/${kind}/${market}?page=${page}&pageSize=${LIST_SIZE}`,
    { referer: "https://m.stock.naver.com/" },
  );
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new MarketDataError(`네이버 금융 ${label} 목록을 읽지 못했어요.`, { cause: err });
  }
}

async function fetchMobileList(kind: MobileListKind, market: ListMarket, label: string): Promise<MarketSnapshotItem[]> {
  return parseNaverMarketValue(await fetchMobileJson(kind, market, label), market);
}

/** 순위 목록 JSON 에서 가장 늦은 시세 날짜 (KST YYYY-MM-DD, 없으면 "") */
export function latestTradeDate(json: unknown): string {
  const stocks = (json as { stocks?: NaverMobileStock[] } | null)?.stocks;
  if (!Array.isArray(stocks)) return "";
  let best = "";
  for (const s of stocks) {
    const d = toIsoDate(s?.localTradedAt);
    if (d > best) best = d;
  }
  return best;
}

/**
 * [테마 순위] 코스피·코스닥 상승률 순위에서 minPct 이상 오른 종목 전부.
 * 한 페이지(100개)의 마지막 종목도 minPct 이상이면 다음 페이지를 더 받습니다 (시장별 최대 maxPages).
 * trade_date 는 응답의 시세 시각에서 읽고, 없으면 "".
 */
export async function fetchRisingAtLeast(
  minPct: number,
  maxPages = 5,
): Promise<{ items: MarketSnapshotItem[]; trade_date: string; notices: string[] }> {
  const perMarket = async (market: ListMarket) => {
    const items: MarketSnapshotItem[] = [];
    let date = "";
    for (let page = 1; page <= maxPages; page++) {
      const json = await fetchMobileJson("up", market, "상승률", page);
      const raw = (json as { stocks?: NaverMobileStock[] } | null)?.stocks ?? [];
      items.push(...parseNaverMarketValue(json, market));
      const d = latestTradeDate(json);
      if (d > date) date = d;
      const last = raw[raw.length - 1];
      const lastRate = last ? signedRatio(last.fluctuationsRatio, last.compareToPreviousPrice) : NaN;
      if (raw.length < LIST_SIZE || !(lastRate >= minPct)) break;
    }
    return { items: items.filter((i) => i.change_pct >= minPct), date };
  };
  const settled = await Promise.allSettled(MARKETS.map(({ market }) => perMarket(market)));
  const items: MarketSnapshotItem[] = [];
  const failed: string[] = [];
  let trade_date = "";
  let firstError: unknown = null;
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") {
      items.push(...r.value.items);
      if (r.value.date > trade_date) trade_date = r.value.date;
    } else {
      failed.push(MARKETS[i].market === "KOSPI" ? "코스피" : "코스닥");
      firstError ??= r.reason;
    }
  });
  if (failed.length === MARKETS.length) {
    throw firstError instanceof MarketDataError ? firstError : new MarketDataError("상승률 순위를 받지 못했어요.");
  }
  const notices = failed.length ? [`${failed.join("·")} 상승률 순위를 받지 못해 빼고 셌어요.`] : [];
  return { items, trade_date, notices };
}

function fetchMarketValueList(market: ListMarket): Promise<MarketSnapshotItem[]> {
  return fetchMobileList("marketValue", market, "시가총액");
}

/**
 * [급등 장대양봉] 코스피·코스닥 상승률 상위 각 100종목 (요청 2회).
 * 네이버 순위는 "가장 최근 거래일" 기준이라, 장 시작 전·휴장일에는 전 거래일 순위가 됩니다.
 */
export async function fetchRiseList(): Promise<{ items: MarketSnapshotItem[]; notices: string[] }> {
  const settled = await Promise.allSettled(MARKETS.map(({ market }) => fetchMobileList("up", market, "상승률")));
  const items: MarketSnapshotItem[] = [];
  const failed: string[] = [];
  settled.forEach((r, i) => {
    if (r.status === "fulfilled") items.push(...r.value);
    else failed.push(MARKETS[i].market === "KOSPI" ? "코스피" : "코스닥");
  });
  const notices = failed.length ? [`${failed.join("·")} 상승률 순위를 받지 못했어요.`] : [];
  return { items, notices };
}

/**
 * [오늘의 후보] m.stock.naver.com 종목 목록(테마 종목·거래 상위·상승률 등, 응답 모양이 같음)의 종목 시세 (금액 단위: 원)
 */
export interface MobileStockQuote {
  stock_code: string;
  stock_name: string;
  market: "KOSPI" | "KOSDAQ";
  close: number;
  change_pct: number;
  volume: number;
  trading_value: number;
  market_cap: number;
  trade_stopped: boolean;
  /** 시세 날짜 (KST YYYY-MM-DD) */
  trade_date: string;
  /** 보통주가 아닌 이름(ETF·스팩 등)이면 false */
  plain: boolean;
}

interface RawThemeStock {
  itemCode?: unknown;
  stockName?: unknown;
  stockEndType?: unknown;
  closePriceRaw?: unknown;
  closePrice?: unknown;
  fluctuationsRatio?: unknown;
  compareToPreviousPrice?: { name?: string; code?: string };
  accumulatedTradingVolumeRaw?: unknown;
  accumulatedTradingValueRaw?: unknown;
  marketValueRaw?: unknown;
  tradeStopType?: { name?: unknown };
  stockExchangeType?: { code?: unknown };
  localTradedAt?: unknown;
}

/** 종목 목록 JSON → 종목 시세 (ETF 등 stock 이 아닌 것·형식이 이상한 종목은 뺌) */
export function parseMobileStockQuotes(json: unknown): MobileStockQuote[] {
  const stocks = (json as { stocks?: RawThemeStock[] } | null)?.stocks;
  if (!Array.isArray(stocks)) throw new MarketDataError("네이버 금융 종목 목록 형식이 바뀌었어요.");
  const out: MobileStockQuote[] = [];
  for (const s of stocks) {
    if (s?.stockEndType && s.stockEndType !== "stock") continue;
    const code = normalizeStockCode(String(s?.itemCode ?? ""));
    const name = String(s?.stockName ?? "").trim();
    const ex = String(s?.stockExchangeType?.code ?? "");
    const market = ex === "KS" ? "KOSPI" : ex === "KQ" ? "KOSDAQ" : null;
    if (!STOCK_CODE_RE.test(code) || !name || !market) continue;
    const close = parseNum(s.closePriceRaw ?? s.closePrice);
    const change_pct = signedRatio(s.fluctuationsRatio, s.compareToPreviousPrice);
    if (!(close > 0) || !Number.isFinite(change_pct)) continue;
    const num = (v: unknown) => {
      const n = parseNum(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    out.push({
      stock_code: code,
      stock_name: name,
      market,
      close,
      change_pct,
      volume: num(s.accumulatedTradingVolumeRaw),
      trading_value: num(s.accumulatedTradingValueRaw),
      market_cap: num(s.marketValueRaw),
      trade_stopped: String(s.tradeStopType?.name ?? "TRADING") !== "TRADING",
      trade_date: toIsoDate(s.localTradedAt),
      plain: isPlainStock(name),
    });
  }
  return out;
}

/** [오늘의 후보] 코스피·코스닥 거래 상위·상승률 상위 각 100종목 시세 (요청 4회, 일부 실패는 건너뜀) — 테마 밖 종목 보충용 */
export async function fetchTopListQuotes(): Promise<{ quotes: MobileStockQuote[]; failed: number }> {
  const jobs = MARKETS.flatMap(({ market }) => (["quantTop", "up"] as const).map((kind) => ({ kind, market })));
  const settled = await Promise.allSettled(jobs.map((j) => fetchMobileJson(j.kind, j.market, "종목")));
  const quotes: MobileStockQuote[] = [];
  let failed = 0;
  for (const r of settled) {
    if (r.status === "fulfilled") {
      try {
        quotes.push(...parseMobileStockQuotes(r.value));
      } catch {
        failed++;
      }
    } else failed++;
  }
  return { quotes, failed };
}

/** 거래량 상위 (예전 finance.naver.com sise_quant 는 stock.naver.com 으로 넘어가 모바일 목록을 씀) */
function fetchQuantList(market: ListMarket): Promise<MarketSnapshotItem[]> {
  return fetchMobileList("quantTop", market, "거래 상위");
}

export interface SnapshotResult {
  items: MarketSnapshotItem[];
  notices: string[];
  /** 이번 수집에 쓴 외부 요청 수 (로그·검증용) */
  requests: number;
}

/**
 * 코스피·코스닥 시가총액 상위 + 거래 상위 목록을 한 번에(병렬 4회) 받아 중복 제거.
 * 일부 목록만 실패하면 나머지로 진행하고 안내 문구를 붙입니다. 전부 실패하면 MarketDataError.
 */
export async function fetchMarketSnapshot(): Promise<SnapshotResult> {
  const jobs = MARKETS.flatMap(({ market }) => [
    { label: `${market === "KOSPI" ? "코스피" : "코스닥"} 시가총액 상위`, run: () => fetchMarketValueList(market) },
    { label: `${market === "KOSPI" ? "코스피" : "코스닥"} 거래 상위`, run: () => fetchQuantList(market) },
  ]);
  const settled = await Promise.allSettled(jobs.map((j) => j.run()));

  const byCode = new Map<string, MarketSnapshotItem>();
  const failed: string[] = [];
  let firstError: unknown = null;
  settled.forEach((r, i) => {
    if (r.status === "rejected") {
      failed.push(jobs[i].label);
      firstError ??= r.reason;
      return;
    }
    for (const item of r.value) {
      const prev = byCode.get(item.stock_code);
      // 같은 종목이 두 목록에 있으면 거래대금이 더 큰(더 최근) 값을 사용
      if (!prev || item.trading_value > prev.trading_value) byCode.set(item.stock_code, item);
    }
  });

  if (byCode.size === 0) {
    const reason = firstError instanceof MarketDataError ? firstError.message : "시세 목록이 비어 있어요.";
    throw new MarketDataError(`시장 시세를 받아오지 못했어요. ${reason}`, { cause: firstError });
  }
  const notices = failed.length ? [`${failed.join(", ")} 목록을 받지 못해 나머지 목록으로만 그렸어요.`] : [];
  return { items: [...byCode.values()], notices, requests: jobs.length };
}

// ─────────────────────────────────────────────────────────────
// 일봉 OHLCV: 네이버 금융 일봉 → 실패 시 Yahoo Finance
// ─────────────────────────────────────────────────────────────

/**
 * 지표(120일선 등) 계산용으로 화면보다 길게 받는 기간 (달력 기준 일수, 요청은 여전히 1건).
 * [Phase 6] 1년 화면에서도 120일선이 처음부터 이어지고, 주봉이 약 80주 나오도록 400 → 560일.
 */
export const HISTORY_DAYS = 560;
const MIN_BARS = 20;

function cleanBars(bars: OhlcvBar[]): OhlcvBar[] {
  const byDate = new Map<string, OhlcvBar>();
  for (const b of bars) {
    if (![b.open, b.high, b.low, b.close, b.volume].every(Number.isFinite)) continue;
    if (b.close <= 0) continue;
    // 거래정지일 등 시가 0 → 종가로 채움
    const open = b.open > 0 ? b.open : b.close;
    const high = Math.max(b.high, open, b.close);
    const low = Math.min(b.low > 0 ? b.low : Math.min(open, b.close), open, b.close);
    byDate.set(b.time, { time: b.time, open, high, low, close: b.close, volume: Math.max(0, Math.round(b.volume)) });
  }
  return [...byDate.values()].sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * api.finance.naver.com/siseJson.naver 응답(자바스크립트 배열 문자열) 파싱.
 * [['날짜','시가','고가','저가','종가','거래량','외국인소진율'], ["20260102", 78200, 79800, 78200, 79600, 17142847, 53.29], ...]
 */
export function parseNaverSiseJson(text: string): OhlcvBar[] {
  const rows = text.matchAll(
    /\[\s*["'](\d{4})(\d{2})(\d{2})["']\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/g,
  );
  const bars: OhlcvBar[] = [];
  for (const m of rows) {
    bars.push({
      time: `${m[1]}-${m[2]}-${m[3]}`,
      open: Number(m[4]),
      high: Number(m[5]),
      low: Number(m[6]),
      close: Number(m[7]),
      volume: Number(m[8]),
    });
  }
  return cleanBars(bars);
}

interface YahooChart {
  chart?: {
    result?: {
      timestamp?: number[];
      meta?: { gmtoffset?: number };
      indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
    }[];
    error?: { description?: string } | null;
  };
}

export function parseYahooChart(json: unknown): OhlcvBar[] {
  const r = (json as YahooChart | null)?.chart?.result?.[0];
  const ts = r?.timestamp;
  const q = r?.indicators?.quote?.[0];
  if (!r || !Array.isArray(ts) || !q) throw new MarketDataError("Yahoo Finance 응답 형식이 달라요.");
  const offset = (r.meta?.gmtoffset ?? 32_400) * 1000;
  const bars: OhlcvBar[] = [];
  ts.forEach((t, i) => {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i];
    if (o == null || h == null || l == null || c == null) return;
    bars.push({
      time: new Date(t * 1000 + offset).toISOString().slice(0, 10),
      open: Math.round(o),
      high: Math.round(h),
      low: Math.round(l),
      close: Math.round(c),
      volume: v ?? 0,
    });
  });
  return cleanBars(bars);
}

async function fetchNaverDaily(code: string, historyDays: number): Promise<OhlcvBar[]> {
  const end = new Date();
  const start = new Date(end.getTime() - historyDays * 86_400_000);
  const text = await getText(
    "네이버 금융",
    `https://api.finance.naver.com/siseJson.naver?symbol=${code}&requestType=1&startTime=${kstYmd(start)}&endTime=${kstYmd(end)}&timeframe=day`,
    { referer: "https://finance.naver.com/" },
  );
  return parseNaverSiseJson(text);
}

async function fetchYahooDaily(symbol: string, historyDays: number): Promise<OhlcvBar[]> {
  const range = historyDays <= 90 ? "3mo" : "2y";
  const text = await getText(
    "Yahoo Finance",
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`,
  );
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new MarketDataError("Yahoo Finance 응답을 읽지 못했어요.", { cause: err });
  }
  return parseYahooChart(json);
}

export interface DailyBarsResult {
  bars: OhlcvBar[];
  source: "naver" | "yahoo";
  notices: string[];
}

/**
 * 일봉 (오름차순). market 이 코스닥이면 Yahoo 폴백 때 .KQ 를 먼저 시도.
 * historyDays: 달력 기준 기간 (급등 장대양봉 판정처럼 최근 한두 달만 필요하면 짧게)
 */
export async function fetchDailyBars(code: string, market: string, historyDays = HISTORY_DAYS): Promise<DailyBarsResult> {
  let naverReason = "";
  try {
    const bars = await fetchNaverDaily(code, historyDays);
    if (bars.length >= MIN_BARS) return { bars, source: "naver", notices: [] };
    naverReason = "네이버 금융 일봉이 비어 있어요.";
  } catch (err) {
    naverReason = err instanceof MarketDataError ? err.message : "네이버 금융 일봉을 읽지 못했어요.";
  }

  const suffixes = market === "KOSDAQ" ? [".KQ"] : market === "KOSPI" ? [".KS"] : [".KS", ".KQ"];
  let lastErr: unknown = null;
  for (const sfx of suffixes) {
    try {
      const bars = await fetchYahooDaily(`${code}${sfx}`, historyDays);
      if (bars.length >= MIN_BARS) {
        return { bars, source: "yahoo", notices: [`${naverReason} 대신 Yahoo Finance 일봉으로 그렸어요.`] };
      }
    } catch (err) {
      lastErr = err;
    }
  }
  const yahooReason = lastErr instanceof MarketDataError ? lastErr.message : "Yahoo Finance에도 일봉이 없어요.";
  throw new MarketDataError(`일봉 시세를 받아오지 못했어요. ${naverReason} ${yahooReason}`.trim(), { cause: lastErr });
}

// ─────────────────────────────────────────────────────────────
// [Phase 5] 종목 1개 현재가: 네이버 모바일 basic (시장 스냅샷에 없는 관심종목 보충용)
// ─────────────────────────────────────────────────────────────

export interface BasicQuote {
  stock_code: string;
  price: number;
  change_pct: number;
}

/** m.stock.naver.com/api/stock/{code}/basic JSON → 현재가·등락률 (형식이 다르면 null) */
export function parseNaverBasic(json: unknown, code: string): BasicQuote | null {
  const s = json as NaverMobileStock | null;
  if (!s || typeof s !== "object") return null;
  const price = parseNum(s.closePrice);
  const change = signedRatio(s.fluctuationsRatio, s.compareToPreviousPrice);
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(change)) return null;
  const itemCode = normalizeStockCode(String(s.itemCode ?? code));
  return { stock_code: itemCode || code, price, change_pct: change };
}

/** 종목 1개 현재가 (요청 1회, 10초 타임아웃). 실패 시 MarketDataError */
export async function fetchNaverQuote(code: string): Promise<BasicQuote> {
  const text = await getText("네이버 금융", `https://m.stock.naver.com/api/stock/${encodeURIComponent(code)}/basic`, {
    referer: "https://m.stock.naver.com/",
  });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new MarketDataError("네이버 금융 시세를 읽지 못했어요.", { cause: err });
  }
  const q = parseNaverBasic(json, code);
  if (!q) throw new MarketDataError("네이버 금융 시세 형식이 달라요.");
  return q;
}

// ─────────────────────────────────────────────────────────────
// [Phase 7] 투자자별 매매동향: 외국인·기관 순매수 수량 (최근 거래일)
//   m.stock.naver.com/api/stock/{code}/trend (JSON, 요청 1회)
//   (예전 받침이던 finance.naver.com/item/frgn.naver 는 stock.naver.com 으로 넘어가 뺐어요)
// ─────────────────────────────────────────────────────────────

interface NaverTrendRow {
  bizdate?: string;
  localTradedAt?: string;
  foreignerPureBuyQuant?: string | number;
  organPureBuyQuant?: string | number;
}

/** "20261127" / "2026-11-27" / "2026.11.27" → "2026-11-27" (아니면 "") */
export function toIsoDate(raw: unknown): string {
  const m = String(raw ?? "").match(/(\d{4})[-.]?(\d{2})[-.]?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : "";
}

/** m.stock.naver.com trend JSON → 날짜별 외국인·기관 순매수 (최신이 앞). 형식이 다르면 MarketDataError */
export function parseNaverTrend(json: unknown): InvestorDay[] {
  const rows = Array.isArray(json)
    ? json
    : ((json as { trends?: unknown; result?: unknown } | null)?.trends ?? (json as { result?: unknown } | null)?.result);
  if (!Array.isArray(rows)) throw new MarketDataError("네이버 금융 투자자 동향 형식이 바뀌었어요.");
  const out: InvestorDay[] = [];
  for (const r of rows as NaverTrendRow[]) {
    const date = toIsoDate(r?.bizdate ?? r?.localTradedAt);
    const foreign = parseNum(r?.foreignerPureBuyQuant);
    const institution = parseNum(r?.organPureBuyQuant);
    if (!date || !Number.isFinite(foreign) || !Number.isFinite(institution)) continue;
    out.push({ date, foreign, institution });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** 최근 거래일 외국인·기관 순매수 (10초 타임아웃, 요청 1회). 실패하거나 비어 있으면 MarketDataError */
export async function fetchInvestorTrend(code: string): Promise<InvestorDay[]> {
  const text = await getText("네이버 금융", `https://m.stock.naver.com/api/stock/${encodeURIComponent(code)}/trend?pageSize=10`, {
    referer: "https://m.stock.naver.com/",
  });
  let days: InvestorDay[];
  try {
    days = parseNaverTrend(JSON.parse(text));
  } catch (err) {
    throw err instanceof MarketDataError ? err : new MarketDataError("네이버 금융 투자자 동향을 읽지 못했어요.", { cause: err });
  }
  if (days.length === 0) throw new MarketDataError("네이버 금융 투자자 동향이 비어 있어요.");
  return days;
}

// ─────────────────────────────────────────────────────────────
// [공시·테마 레이더] 고성장주 배치: 종목 1개 시가총액 (요청 1회)
// ─────────────────────────────────────────────────────────────

/** m.stock.naver.com basic JSON → 시가총액(원). 없으면 null */
export function parseNaverMarketCap(json: unknown): number | null {
  const s = json as (NaverMobileStock & { totalInfos?: { code?: string; key?: string; value?: string }[] }) | null;
  if (!s || typeof s !== "object") return null;
  const hangeul = parseHangeulKrw(s.marketValueHangeul);
  if (Number.isFinite(hangeul) && hangeul > 0) return hangeul;
  const eok = parseNum(s.marketValue);
  if (Number.isFinite(eok) && eok > 0) return eok * 1e8;
  // integration 응답: totalInfos 안의 "시총" 항목 (예: "1조 2,345억")
  const info = Array.isArray(s.totalInfos) ? s.totalInfos.find((t) => t?.code === "marketValue" || t?.key === "시총") : undefined;
  const fromInfo = parseHangeulKrw(info?.value);
  return Number.isFinite(fromInfo) && fromInfo > 0 ? fromInfo : null;
}

/**
 * [3년 고성장주] 종목 여러 개의 시가총액 (원). 배치 스크립트용.
 * 1) 시장 스냅샷에서 쓰는 시가총액 순위 목록(코스피·코스닥)을 100개씩 넘기며 찾고
 * 2) 목록에서 못 찾은 종목만 종목별 요약(integration)으로 채웁니다. 요청 사이 200ms.
 */
export async function fetchNaverMarketCaps(
  codes: string[],
  { maxPages = 30, gapMs = 200 }: { maxPages?: number; gapMs?: number } = {},
): Promise<{ caps: Map<string, number>; errors: string[] }> {
  const want = new Set(codes);
  const caps = new Map<string, number>();
  const errors: string[] = [];
  const pause = () => new Promise((r) => setTimeout(r, gapMs));
  for (const { market } of MARKETS) {
    for (let page = 1; page <= maxPages && caps.size < want.size; page++) {
      let items: MarketSnapshotItem[] = [];
      try {
        const text = await getText(
          "네이버 금융",
          `https://m.stock.naver.com/api/stocks/marketValue/${market}?page=${page}&pageSize=${LIST_SIZE}`,
          { referer: "https://m.stock.naver.com/" },
        );
        items = parseNaverMarketValue(JSON.parse(text), market);
      } catch (err) {
        errors.push(`${market} ${page}쪽: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
      for (const it of items) if (want.has(it.stock_code) && it.market_cap > 0) caps.set(it.stock_code, it.market_cap);
      await pause();
      if (items.length === 0) break;
    }
  }
  for (const code of codes) {
    if (caps.has(code)) continue;
    try {
      const text = await getText("네이버 금융", `https://m.stock.naver.com/api/stock/${encodeURIComponent(code)}/integration`, {
        referer: "https://m.stock.naver.com/",
      });
      const cap = parseNaverMarketCap(JSON.parse(text));
      if (cap) caps.set(code, cap);
    } catch (err) {
      if (errors.length < 5) errors.push(`${code}: ${err instanceof Error ? err.message : String(err)}`);
    }
    await pause();
  }
  return { caps, errors };
}
