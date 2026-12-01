import "server-only";
import type {
  HeatmapItem,
  HeatmapMarketFilter,
  HeatmapPayload,
  HeatmapResponse,
  MarketSnapshotItem,
  SectorSummary,
} from "@/types";
import { HEATMAP_MARKETS } from "@/types";
import { readCache, writeCache } from "@/lib/repo/cache";
import { RepoError } from "@/lib/repo/errors";
import { memDb } from "@/lib/repo/memoryStore";
import { getSupabaseServer } from "@/lib/supabase/server";
import { MarketDataError, fetchMarketSnapshot } from "@/lib/adapters/marketData";
import { round2 } from "@/lib/math";

/** heatmap_cache 2분 TTL. force=true 여도 30초 안에 다시 받지 않음 (외부 요청 폭주 방지) */
export const HEATMAP_TTL_MS = 2 * 60 * 1000;
const FORCE_MIN_INTERVAL_MS = 30 * 1000;
const MAX_TILES = 100;
const TRADING_FIRST = 60; // 거래대금 상위 60 + 시가총액 상위로 100개까지 채움
const TOP_TRADING_LIST = 30;
const SATURATION: Record<MarketSnapshotItem["market"], number> = { KOSPI: 5, KOSDAQ: 10 };

/** 우선주(005935 삼성전자우 등)는 끝자리만 다르고 앞 5자리가 본주와 같음 → 본주 코드(끝자리 0) */
export function commonStockCode(code: string): string | null {
  return /^[0-9A-Z]{5}[1-9A-Z]$/.test(code) ? `${code.slice(0, 5)}0` : null;
}

/**
 * stock_master 와 6자리 코드로 조인해 custom_sector 를 붙임 (미등록 '기타'). DB 왕복 1회.
 * 종목표에 없는 우선주는 본주의 섹터를 따라갑니다.
 */
async function sectorMap(codes: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const lookup = [...new Set([...codes, ...codes.map(commonStockCode).filter((c): c is string => !!c)])];
  const sb = getSupabaseServer();
  if (!sb) {
    const stocks = memDb().stocks;
    for (const c of lookup) {
      const s = stocks.get(c);
      if (s) found.set(c, s.custom_sector || "기타");
    }
  } else {
    const { data, error } = await sb.from("stock_master").select("stock_code, custom_sector").in("stock_code", lookup);
    if (error) {
      console.warn("[heatmap] stock_master 섹터 조회 실패 → 모두 '기타'", error.message);
      return new Map();
    }
    for (const row of (data ?? []) as { stock_code: string; custom_sector: string | null }[]) {
      found.set(row.stock_code, row.custom_sector || "기타");
    }
  }
  const map = new Map<string, string>();
  for (const c of codes) {
    const own = found.get(c);
    const base = commonStockCode(c);
    const inherited = base ? found.get(base) : undefined;
    const sector = own && own !== "기타" ? own : (inherited ?? own);
    if (sector) map.set(c, sector);
  }
  return map;
}

/** 데모(인메모리) 모드: 히트맵에서 처음 본 종목도 상세 탭이 열리도록 메모리 종목표에 추가 */
function rememberInDemo(items: HeatmapItem[]) {
  if (getSupabaseServer()) return;
  const stocks = memDb().stocks;
  const now = new Date().toISOString();
  for (const i of items) {
    if (!stocks.has(i.stock_code)) {
      stocks.set(i.stock_code, {
        stock_code: i.stock_code,
        corp_code: null,
        stock_name: i.stock_name,
        market: i.market,
        custom_sector: "기타",
        updated_at: now,
      });
    }
  }
}

/** 거래대금 상위 + 시가총액 상위를 합쳐 중복 없이 최대 100개 */
export function pickTiles(candidates: HeatmapItem[]): HeatmapItem[] {
  const byTv = [...candidates].sort((a, b) => b.trading_value - a.trading_value);
  const byCap = [...candidates].sort((a, b) => b.market_cap - a.market_cap);
  const picked = new Map<string, HeatmapItem>();
  for (const i of byTv.slice(0, TRADING_FIRST)) picked.set(i.stock_code, i);
  for (const i of [...byCap, ...byTv]) {
    if (picked.size >= MAX_TILES) break;
    picked.set(i.stock_code, i);
  }
  return [...picked.values()];
}

export function summarizeSectors(items: HeatmapItem[]): SectorSummary[] {
  const groups = new Map<string, HeatmapItem[]>();
  for (const i of items) {
    const g = groups.get(i.custom_sector) ?? [];
    g.push(i);
    groups.set(i.custom_sector, g);
  }
  return [...groups.entries()]
    .map(([sector, list]) => ({
      sector,
      count: list.length,
      avg_change_pct: round2(list.reduce((s, i) => s + i.change_pct, 0) / list.length),
      total_trading_value: list.reduce((s, i) => s + i.trading_value, 0),
      total_market_cap: list.reduce((s, i) => s + i.market_cap, 0),
      saturation_pct: round2(list.reduce((s, i) => s + SATURATION[i.market], 0) / list.length),
    }))
    .sort((a, b) => b.total_trading_value - a.total_trading_value);
}

export function buildPayload(all: HeatmapItem[], market: HeatmapMarketFilter, updatedAt: string): HeatmapPayload {
  const candidates = market === "ALL" ? all : all.filter((i) => i.market === market);
  const items = pickTiles(candidates);
  return {
    market,
    items,
    sectors: summarizeSectors(items),
    top_trading: [...candidates].sort((a, b) => b.trading_value - a.trading_value).slice(0, TOP_TRADING_LIST),
    updated_at: updatedAt,
  };
}

/** 같은 순간 여러 요청이 와도 외부 수집은 한 번만 */
const g = globalThis as unknown as { __heatmapInflight?: Promise<{ payloads: Map<HeatmapMarketFilter, HeatmapPayload>; notices: string[] }> };

async function refreshAll() {
  const snap = await fetchMarketSnapshot();
  const sectors = await sectorMap(snap.items.map((i) => i.stock_code));
  const joined: HeatmapItem[] = snap.items.map((i) => ({ ...i, custom_sector: sectors.get(i.stock_code) ?? "기타" }));
  const updatedAt = new Date().toISOString();
  const payloads = new Map<HeatmapMarketFilter, HeatmapPayload>();
  // 한 번 받은 목록으로 전체·코스피·코스닥 3가지를 모두 만들어 저장 → 필터를 바꿔도 다시 받지 않음
  for (const m of HEATMAP_MARKETS) {
    const p = buildPayload(joined, m, updatedAt);
    payloads.set(m, p);
    await writeCache("heatmap_cache", m, p, HEATMAP_TTL_MS);
  }
  rememberInDemo(payloads.get("ALL")?.items ?? []);
  console.info("[heatmap]", JSON.stringify({ requests: snap.requests, stocks: snap.items.length }));
  return { payloads, notices: snap.notices };
}

/**
 * 마지막으로 저장된 전체 시장 스냅샷(만료된 것도 포함)을 종목코드로 찾는 맵. 외부 요청 0회.
 * 관심종목 시세·종목 정보(동종업계 시가총액) 보충에 함께 씁니다.
 */
export async function readHeatmapSnapshot(): Promise<{ byCode: Map<string, HeatmapItem>; updatedAt: string; fresh: boolean }> {
  const snap = await readCache<HeatmapPayload>("heatmap_cache", "ALL", { allowExpired: true }).catch(() => null);
  const byCode = new Map<string, HeatmapItem>();
  for (const i of [...(snap?.payload.items ?? []), ...(snap?.payload.top_trading ?? [])]) byCode.set(i.stock_code, i);
  const updatedAt = snap?.payload.updated_at ?? "";
  const fresh = !!snap && Date.now() - new Date(updatedAt).getTime() < HEATMAP_TTL_MS;
  return { byCode, updatedAt, fresh };
}

export function parseMarket(raw: string | null): HeatmapMarketFilter {
  const v = (raw ?? "ALL").toUpperCase();
  return (HEATMAP_MARKETS as readonly string[]).includes(v) ? (v as HeatmapMarketFilter) : "ALL";
}

export async function getHeatmap(market: HeatmapMarketFilter, force: boolean): Promise<HeatmapResponse> {
  const fresh = await readCache<HeatmapPayload>("heatmap_cache", market);
  if (fresh) {
    const age = Date.now() - new Date(fresh.updated_at).getTime();
    if (!force || age < FORCE_MIN_INTERVAL_MS) {
      return { ...fresh.payload, cached: true, stale: false, expires_at: fresh.expires_at, notices: [] };
    }
  }

  try {
    g.__heatmapInflight ??= refreshAll().finally(() => {
      g.__heatmapInflight = undefined;
    });
    const { payloads, notices } = await g.__heatmapInflight;
    const p = payloads.get(market)!;
    return {
      ...p,
      cached: false,
      stale: false,
      expires_at: new Date(new Date(p.updated_at).getTime() + HEATMAP_TTL_MS).toISOString(),
      notices,
    };
  } catch (err) {
    const reason = err instanceof MarketDataError ? err.message : "시세를 정리하는 중 문제가 생겼어요.";
    if (!(err instanceof MarketDataError)) console.error("[heatmap] unexpected", err);
    // 외부 시세 장애: 만료됐더라도 마지막 정상 결과를 안내와 함께 반환
    const last = await readCache<HeatmapPayload>("heatmap_cache", market, { allowExpired: true });
    if (last) {
      return {
        ...last.payload,
        cached: true,
        stale: true,
        expires_at: null,
        notices: [`${reason} 마지막으로 받아 둔 시세를 보여드려요.`],
      };
    }
    throw new RepoError("UPSTREAM_UNAVAILABLE", `${reason} 잠시 후 새로고침해 주세요.`, 503);
  }
}
