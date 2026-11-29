import type { MarketIndexQuote } from "@/types";

/**
 * [Phase 4] 미 증시 4대 지수 + 원/달러 환율 수집 (Yahoo Finance 비공식 차트 API).
 * 환각 방지: 화면·DB 에 저장되는 종가·등락률은 모두 이 코드가 받은 실제 값입니다.
 * server-only 가 아니라서 scripts/ 에서도 그대로 씁니다.
 */

export const BRIEFING_SYMBOLS: { symbol: string; name: string; intraday24h?: boolean }[] = [
  { symbol: "^DJI", name: "다우" },
  { symbol: "^GSPC", name: "S&P500" },
  { symbol: "^IXIC", name: "나스닥" },
  { symbol: "^SOX", name: "필라델피아 반도체" },
  { symbol: "KRW=X", name: "원/달러 환율", intraday24h: true },
];

export const FX_SYMBOL = "KRW=X";

const TIMEOUT_MS = 10_000;
const HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

interface YahooChart {
  chart?: {
    result?: {
      meta?: {
        gmtoffset?: number;
        currentTradingPeriod?: { regular?: { start?: number; end?: number } };
      };
      timestamp?: number[];
      indicators?: { quote?: { close?: (number | null)[] }[] };
    }[];
    error?: { code?: string; description?: string } | null;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** unix 초 + 거래소 UTC 오프셋(초) → 현지 YYYY-MM-DD */
function localDate(ts: number, gmtoffset: number): string {
  return new Date((ts + gmtoffset) * 1000).toISOString().slice(0, 10);
}

/**
 * 차트 응답 → 직전 종가·전일 종가.
 * - 같은 날짜 막대가 둘이면(장중 막대 중복) 마지막 것만
 * - 지수는 아직 장이 열려 있는 오늘 막대(미완성 종가)를 뺍니다 (수동 실행 대비)
 */
export function parseYahooChart(
  json: YahooChart,
  def: { symbol: string; name: string; intraday24h?: boolean },
  now = Date.now(),
): MarketIndexQuote {
  const err = json.chart?.error;
  if (err) throw new Error(`${err.code ?? "error"} ${err.description ?? ""}`.trim());
  const r = json.chart?.result?.[0];
  const ts = r?.timestamp ?? [];
  const closes = r?.indicators?.quote?.[0]?.close ?? [];
  const off = r?.meta?.gmtoffset ?? 0;

  const byDate = new Map<string, number>();
  ts.forEach((t, i) => {
    const c = closes[i];
    if (typeof c === "number" && Number.isFinite(c) && c > 0) byDate.set(localDate(t, off), c);
  });
  let bars = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  const regular = r?.meta?.currentTradingPeriod?.regular;
  if (!def.intraday24h && regular?.start && regular.end && now / 1000 < regular.end && bars.length > 0) {
    if (bars[bars.length - 1][0] === localDate(regular.start, off)) bars = bars.slice(0, -1);
  }
  if (bars.length < 2) throw new Error("종가가 2일치 미만");

  const [tradeDate, close] = bars[bars.length - 1];
  const prev = bars[bars.length - 2][1];
  return {
    symbol: def.symbol,
    name: def.name,
    close: round2(close),
    prev_close: round2(prev),
    change_rate: round2((close / prev - 1) * 100),
    trade_date: tradeDate,
  };
}

async function fetchChart(host: string, symbol: string): Promise<YahooChart> {
  const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as YahooChart;
}

export interface IndexFetchResult {
  quotes: MarketIndexQuote[];
  failures: { symbol: string; name: string; reason: string }[];
}

/** 5개 지표를 동시에 수집. 일부가 실패해도 나머지로 진행합니다 (각 요청 10초 제한, 다른 호스트로 1회 재시도). */
export async function fetchBriefingIndices(): Promise<IndexFetchResult> {
  const settled = await Promise.allSettled(
    BRIEFING_SYMBOLS.map(async (def) => {
      let lastErr: unknown;
      for (const host of HOSTS) {
        try {
          return parseYahooChart(await fetchChart(host, def.symbol), def);
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr;
    }),
  );
  const quotes: MarketIndexQuote[] = [];
  const failures: IndexFetchResult["failures"] = [];
  settled.forEach((s, i) => {
    const def = BRIEFING_SYMBOLS[i];
    if (s.status === "fulfilled") quotes.push(s.value);
    else {
      const e = s.reason;
      const reason =
        e instanceof Error ? (e.name === "TimeoutError" ? "10초 안에 응답 없음" : e.message) : String(e);
      failures.push({ symbol: def.symbol, name: def.name, reason });
    }
  });
  return { quotes, failures };
}

/** 지표 → Gemini·검증용 사실 문장 (숫자는 화면 표기와 같은 형식) */
export function formatClose(q: MarketIndexQuote): string {
  const n = q.close.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return q.symbol === FX_SYMBOL ? `${n}원` : n;
}

export function formatRate(rate: number): string {
  return `${rate > 0 ? "+" : ""}${rate.toFixed(2)}%`;
}

export function indexFact(q: MarketIndexQuote): string {
  return `${q.name}: ${formatClose(q)} (전일 대비 ${formatRate(q.change_rate)}, ${q.trade_date} 종가)`;
}
