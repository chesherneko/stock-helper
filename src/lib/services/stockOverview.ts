import "server-only";
import { timed } from "@/lib/net/timing";
import type {
  AnalystConsensus,
  HeatmapItem,
  HeatmapPayload,
  InvestorDay,
  OhlcvBar,
  OverviewDividendFallback,
  PeerComparison,
  PeerStockItem,
  RevenueMix,
  StockOverviewResponse,
  StockQuoteSummary,
} from "@/types";
import { assertStockCode } from "@/lib/repo/watchlist";
import { getStock, listStocksBySector } from "@/lib/repo/stocks";
import { readCache } from "@/lib/repo/cache";
import { fetchNaverOverview, fetchRevenueMix, type NaverOverviewRaw, type ParsedWiseReport } from "@/lib/adapters/naverOverview";
import {
  buildInvestorFlowSummary,
  extremes52wDates,
  fromHighPct,
  opinionLabel,
  position52wPct,
  targetRange,
  upsidePct,
} from "@/lib/analysis/overviewCalc";
import { getDailyBarsQuiet } from "./stockChart";
import { getInvestorFlow } from "./stockInvestors";
import { getQuotes } from "./watchlistQuotes";

/**
 * [종목 정보] overview 조립 — 시세·52주·수급·동종업계·애널리스트·배당 보조값.
 *  - 서버 메모리 3분 캐시 (최대 100종목, 오래 안 본 종목부터 지움)
 *  - force=true 여도 30초 안에는 캐시를 그대로 돌려줌
 *  - 같은 종목 동시 요청은 외부 호출 1번으로 합침
 *  - 외부가 전부 실패하면 만료된 마지막 결과를 stale: true 로 돌려줌
 *  - 블록별로 실패를 격리해 500 대신 null + notices 로 내려 줌
 */
export const OVERVIEW_TTL_MS = 3 * 60_000;
const FORCE_MIN_INTERVAL_MS = 30_000;
const MAX_ENTRIES = 100;
const PEER_LIMIT = 4;

interface Entry {
  body: StockOverviewResponse;
  at: number;
}

const g = globalThis as unknown as {
  __overviewCache?: Map<string, Entry>;
  __overviewInflight?: Map<string, Promise<StockOverviewResponse>>;
};
const store: Map<string, Entry> = (g.__overviewCache ??= new Map());
const inflight: Map<string, Promise<StockOverviewResponse>> = (g.__overviewInflight ??= new Map());

// 매출구성은 반기마다 바뀌므로 하루 보관 (받지 못하면 1시간 뒤 다시 시도)
const MIX_TTL_MS = 24 * 60 * 60_000;
const MIX_FAILED_TTL_MS = 60 * 60_000;
const gm = globalThis as unknown as { __revenueMix?: Map<string, { mix: RevenueMix | null; at: number; ttl: number }> };
const mixStore = (gm.__revenueMix ??= new Map());

async function getRevenueMix(code: string): Promise<RevenueMix | null> {
  const hit = mixStore.get(code);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.mix;
  let mix: RevenueMix | null = null;
  let ok = true;
  try {
    mix = await fetchRevenueMix(code);
  } catch {
    ok = false;
    mix = hit?.mix ?? null; // 실패하면 예전 값이라도
  }
  mixStore.set(code, { mix, at: Date.now(), ttl: ok ? MIX_TTL_MS : MIX_FAILED_TTL_MS });
  while (mixStore.size > 300) mixStore.delete(mixStore.keys().next().value!);
  return mix;
}

function remember(code: string, body: StockOverviewResponse) {
  store.delete(code);
  store.set(code, { body, at: Date.now() });
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
}

// ─────────────────────────────────────────────────────────────
// 블록 조립
// ─────────────────────────────────────────────────────────────

function buildQuote(raw: NaverOverviewRaw, wise: ParsedWiseReport | null, bars: OhlcvBar[] | null): StockQuoteSummary | null {
  const basic = raw.basic.ok ? raw.basic.value : null;
  if (!basic) return null;
  const key = raw.integration.ok ? raw.integration.value.keyInfo : null;
  const high = key?.high52w ?? wise?.high52w ?? null;
  const low = key?.low52w ?? wise?.low52w ?? null;
  const dates = extremes52wDates(bars);
  return {
    price: basic.price,
    change: basic.change,
    changeRate: basic.changeRate,
    marketCap: key?.marketCapEok ?? null,
    tradingValue: key?.tradingValueEok ?? null,
    per: key?.per ?? null,
    pbr: key?.pbr ?? null,
    eps: key?.eps ?? null,
    listedShares: wise?.listedShares ?? null,
    foreignExhaustionRate: key?.foreignRate ?? null,
    high52w: high,
    high52wDate: dates.highDate,
    low52w: low,
    low52wDate: dates.lowDate,
    position52wPct: position52wPct(basic.price, low, high),
    fromHigh52wPct: fromHighPct(basic.price, high),
  };
}

function buildAnalyst(raw: NaverOverviewRaw, wise: ParsedWiseReport | null, price: number | null): AnalystConsensus | null {
  const mean = raw.integration.ok ? raw.integration.value.consensus : null;
  const reports = wise?.reports.length ? wise.reports : raw.integration.ok ? raw.integration.value.researches : [];
  const score = wise?.consensus?.score ?? mean?.score ?? null;
  const targetAvg = wise?.consensus?.targetAvg ?? mean?.targetAvg ?? null;
  if (score === null && targetAvg === null && reports.length === 0) return null;

  const range = targetRange(wise?.reports ?? []);
  const high = range.high !== null && targetAvg !== null ? Math.max(range.high, targetAvg) : range.high;
  const low = range.low !== null && targetAvg !== null ? Math.min(range.low, targetAvg) : range.low;
  return {
    opinionScore: score,
    opinionLabel: opinionLabel(score),
    analystCount: wise?.consensus?.analystCount ?? (wise?.reports.length || reports.length),
    targetPriceAvg: targetAvg,
    targetPriceHigh: high,
    targetPriceLow: low,
    upsidePct: upsidePct(targetAvg, price),
    reports: reports.slice(0, 5),
  };
}

function buildDividendFallback(raw: NaverOverviewRaw): OverviewDividendFallback | null {
  const key = raw.integration.ok ? raw.integration.value.keyInfo : null;
  if (!key || (key.dividendYield === null && key.dps === null)) return null;
  return { dividendYield: key.dividendYield, dps: key.dps };
}

/** 히트맵 스냅샷(외부 요청 0회)에서 시가총액·PER 보충용 맵 */
async function snapshotByCode(): Promise<Map<string, HeatmapItem>> {
  const snap = await readCache<HeatmapPayload>("heatmap_cache", "ALL", { allowExpired: true }).catch(() => null);
  const map = new Map<string, HeatmapItem>();
  for (const i of [...(snap?.payload.items ?? []), ...(snap?.payload.top_trading ?? [])]) map.set(i.stock_code, i);
  return map;
}

/** 네이버 동일업종이 비었을 때: stock_master 같은 섹터 종목 중 시가총액이 큰 4개 + 시세 */
async function sectorFallbackPeers(code: string, sector: string): Promise<PeerStockItem[]> {
  const [list, snap] = await Promise.all([listStocksBySector(sector), snapshotByCode()]);
  const picked = list
    .filter((s) => s.stock_code !== code)
    .sort((a, b) => (snap.get(b.stock_code)?.market_cap ?? 0) - (snap.get(a.stock_code)?.market_cap ?? 0))
    .slice(0, PEER_LIMIT);
  if (picked.length === 0) return [];
  const { quotes } = await getQuotes(picked.map((p) => p.stock_code)).catch(() => ({ quotes: {} as Record<string, null> }));
  return picked.map((p) => {
    const q = quotes[p.stock_code] ?? null;
    const cap = snap.get(p.stock_code)?.market_cap;
    return {
      stockCode: p.stock_code,
      stockName: p.stock_name,
      isCurrent: false,
      price: q?.price ?? null,
      changeRate: q?.change_pct ?? null,
      marketCap: cap ? Math.round(cap / 1e8) : null,
      per: null,
    };
  });
}

async function buildPeers(
  code: string,
  name: string,
  sector: string | null,
  raw: NaverOverviewRaw,
  wise: ParsedWiseReport | null,
  quote: StockQuoteSummary | null,
  notices: string[],
): Promise<PeerComparison | null> {
  const current: PeerStockItem = {
    stockCode: code,
    stockName: name,
    isCurrent: true,
    price: quote?.price ?? null,
    changeRate: quote?.changeRate ?? null,
    marketCap: quote?.marketCap ?? null,
    per: quote?.per ?? null,
  };
  const base = {
    industryName: wise?.industryName ?? null,
    industryPer: wise?.industryPer ?? null,
    currentPer: quote?.per ?? null,
  };

  const naver = raw.integration.ok ? (raw.integration.value.peers ?? []) : [];
  if (naver.length > 0) {
    const others: PeerStockItem[] = naver.slice(0, PEER_LIMIT).map((p) => ({
      stockCode: p.stockCode,
      stockName: p.stockName,
      isCurrent: false,
      price: p.price,
      changeRate: p.changeRate,
      marketCap: p.marketCapEok,
      per: null,
    }));
    return { ...base, peers: sortByCap([current, ...others]), source: "naver_peer" };
  }

  if (!sector || sector === "기타") {
    notices.push("같은 업종 종목을 찾지 못해 업계 비교를 건너뛰었어요.");
    return null;
  }
  try {
    const others = await sectorFallbackPeers(code, sector);
    if (others.length === 0) {
      notices.push("같은 업종 종목을 찾지 못해 업계 비교를 건너뛰었어요.");
      return null;
    }
    notices.push(`네이버 동일업종 정보가 없어 앱의 '${sector}' 분류 종목으로 비교했어요.`);
    return { ...base, industryName: base.industryName ?? sector, peers: sortByCap([current, ...others]), source: "sector_fallback" };
  } catch {
    notices.push("업계 비교 종목의 시세를 받지 못했어요.");
    return null;
  }
}

function sortByCap(items: PeerStockItem[]): PeerStockItem[] {
  return [...items].sort((a, b) => (b.marketCap ?? -1) - (a.marketCap ?? -1));
}

async function load(code: string): Promise<{ body: StockOverviewResponse; ok: boolean }> {
  const master = await getStock(code).catch(() => null);
  // 네이버 3회 + (차트 탭과 공유하는) 일봉 캐시를 함께 기다림
  const [raw, bars, revenueMix] = await Promise.all([
    timed("naver", () => fetchNaverOverview(code)),
    timed("bars", () => getDailyBarsQuiet(code)),
    timed("revenue_mix", () => getRevenueMix(code)),
  ]);
  const notices: string[] = [];
  const wise = raw.wise.ok ? raw.wise.value : null;

  if (!raw.basic.ok) notices.push(`현재가를 받지 못했어요. ${raw.basic.reason}`);
  else if (!raw.basic.value) notices.push("네이버 금융 시세 형식이 달라 현재가를 보여 드리지 못했어요.");
  if (!raw.integration.ok) notices.push(`주요 정보·수급·업계 비교를 받지 못했어요. ${raw.integration.reason}`);
  if (!raw.wise.ok) notices.push("증권사 목표가와 업종 PER을 받지 못했어요.");

  const name = master?.stock_name ?? (raw.basic.ok ? raw.basic.value?.stockName : null) ?? code;
  const quote = buildQuote(raw, wise, bars);

  // 수급: integration 의 5거래일 → 없으면 기존 수급 칩 서비스(5분 캐시, trend → frgn 폴백)
  let days: InvestorDay[] = raw.integration.ok ? raw.integration.value.investorDays : [];
  if (days.length === 0) {
    const flow = await timed("investors", () => getInvestorFlow(code)).catch(() => null);
    days = flow?.days ?? [];
  }
  const investorFlow = buildInvestorFlowSummary(days);
  if (!investorFlow) notices.push("최근 외국인·기관 매매 동향을 받지 못했어요.");

  const peers = await timed("peers", () => buildPeers(code, name, master?.custom_sector ?? null, raw, wise, quote, notices));
  const analyst = buildAnalyst(raw, wise, quote?.price ?? null);

  const ok = raw.basic.ok || raw.integration.ok || raw.wise.ok;
  return {
    ok,
    body: {
      stockCode: code,
      stockName: name,
      fetchedAt: new Date().toISOString(),
      stale: false,
      quote,
      investorFlow,
      peers,
      analyst,
      dividendFallback: buildDividendFallback(raw),
      revenueMix,
      notices: [...new Set(notices)],
    },
  };
}

export async function getStockOverview(rawCode: unknown, force: boolean): Promise<StockOverviewResponse> {
  const code = assertStockCode(rawCode);
  const hit = store.get(code);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < OVERVIEW_TTL_MS && (!force || age < FORCE_MIN_INTERVAL_MS)) return hit.body;

  let job = inflight.get(code);
  if (!job) {
    job = load(code)
      .then(({ body, ok }) => {
        if (ok) {
          remember(code, body);
          return body;
        }
        // 외부가 전부 실패: 마지막 정상 결과가 있으면 그것을 stale 로
        const last = store.get(code);
        if (last) {
          return {
            ...last.body,
            stale: true,
            notices: [...new Set(["네이버 금융에 연결하지 못해 마지막으로 받은 정보를 보여 드려요.", ...last.body.notices])],
          };
        }
        return body;
      })
      .finally(() => inflight.delete(code));
    inflight.set(code, job);
  }
  return job;
}
