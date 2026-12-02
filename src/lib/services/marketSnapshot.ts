import "server-only";
import type {
  MarketItem,
  MarketScope,
  MarketSnapshotPayload,
  MarketSnapshotResponse,
} from "@/types";
import { MARKET_SCOPES } from "@/types";
import { readCache, writeCache } from "@/lib/repo/cache";
import { RepoError } from "@/lib/repo/errors";
import { memDb } from "@/lib/repo/memoryStore";
import { getSupabaseServer } from "@/lib/supabase/server";
import { MarketDataError, fetchMarketSnapshot } from "@/lib/adapters/marketData";

/** heatmap_cache 2분 TTL. force=true 여도 30초 안에 다시 받지 않음 (외부 요청 폭주 방지) */
export const MARKET_SNAPSHOT_TTL_MS = 2 * 60 * 1000;
const FORCE_MIN_INTERVAL_MS = 30 * 1000;
const MAX_ITEMS = 100;
const TRADING_FIRST = 60; // 거래대금 상위 60 + 시가총액 상위로 100개까지 채움
const TOP_TRADING_LIST = 30;

/** 우선주(005935 삼성전자우 등)는 끝자리만 다르고 앞 5자리가 본주와 같음 → 본주 코드(끝자리 0) */
export function commonStockCode(code: string): string | null {
  return /^[0-9A-Z]{5}[1-9A-Z]$/.test(code) ? `${code.slice(0, 5)}0` : null;
}

/**
 * stock_master 와 6자리 코드로 조인해 custom_sector 를 붙임 (미등록 '기타'). DB 왕복 1회.
 * 종목표에 없는 우선주는 본주의 섹터를 따라갑니다.
 */
export async function sectorMap(codes: string[]): Promise<Map<string, string>> {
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
      console.warn("[market] stock_master 섹터 조회 실패 → 모두 '기타'", error.message);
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

/** 데모(인메모리) 모드: 시장 스냅샷에서 처음 본 종목도 상세 탭이 열리도록 메모리 종목표에 추가 */
function rememberInDemo(items: MarketItem[]) {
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
export function pickSnapshotItems(candidates: MarketItem[]): MarketItem[] {
  const byTv = [...candidates].sort((a, b) => b.trading_value - a.trading_value);
  const byCap = [...candidates].sort((a, b) => b.market_cap - a.market_cap);
  const picked = new Map<string, MarketItem>();
  for (const i of byTv.slice(0, TRADING_FIRST)) picked.set(i.stock_code, i);
  for (const i of [...byCap, ...byTv]) {
    if (picked.size >= MAX_ITEMS) break;
    picked.set(i.stock_code, i);
  }
  return [...picked.values()];
}

export function buildPayload(all: MarketItem[], market: MarketScope, updatedAt: string): MarketSnapshotPayload {
  const candidates = market === "ALL" ? all : all.filter((i) => i.market === market);
  const items = pickSnapshotItems(candidates);
  return {
    market,
    items,
    top_trading: [...candidates].sort((a, b) => b.trading_value - a.trading_value).slice(0, TOP_TRADING_LIST),
    updated_at: updatedAt,
  };
}

/** 같은 순간 여러 요청이 와도 외부 수집은 한 번만 */
const g = globalThis as unknown as { __marketSnapshotInflight?: Promise<{ payloads: Map<MarketScope, MarketSnapshotPayload>; notices: string[] }> };

async function refreshAll() {
  const snap = await fetchMarketSnapshot();
  const sectors = await sectorMap(snap.items.map((i) => i.stock_code));
  const joined: MarketItem[] = snap.items.map((i) => ({ ...i, custom_sector: sectors.get(i.stock_code) ?? "기타" }));
  const updatedAt = new Date().toISOString();
  const payloads = new Map<MarketScope, MarketSnapshotPayload>();
  // 한 번 받은 목록으로 전체·코스피·코스닥 3가지를 모두 만들어 저장 → 필터를 바꿔도 다시 받지 않음
  for (const m of MARKET_SCOPES) {
    const p = buildPayload(joined, m, updatedAt);
    payloads.set(m, p);
    await writeCache("heatmap_cache", m, p, MARKET_SNAPSHOT_TTL_MS);
  }
  rememberInDemo(payloads.get("ALL")?.items ?? []);
  console.info("[market]", JSON.stringify({ requests: snap.requests, stocks: snap.items.length }));
  return { payloads, notices: snap.notices };
}

/**
 * 마지막으로 저장된 전체 시장 스냅샷(만료된 것도 포함)을 종목코드로 찾는 맵. 외부 요청 0회.
 * 관심종목 시세·종목 정보(동종업계 시가총액) 보충에 함께 씁니다.
 */
export async function readMarketSnapshot(): Promise<{ byCode: Map<string, MarketItem>; updatedAt: string; fresh: boolean }> {
  const snap = await readCache<MarketSnapshotPayload>("heatmap_cache", "ALL", { allowExpired: true }).catch(() => null);
  const byCode = new Map<string, MarketItem>();
  for (const i of [...(snap?.payload.items ?? []), ...(snap?.payload.top_trading ?? [])]) byCode.set(i.stock_code, i);
  const updatedAt = snap?.payload.updated_at ?? "";
  const fresh = !!snap && Date.now() - new Date(updatedAt).getTime() < MARKET_SNAPSHOT_TTL_MS;
  return { byCode, updatedAt, fresh };
}

export function parseMarket(raw: string | null): MarketScope {
  const v = (raw ?? "ALL").toUpperCase();
  return (MARKET_SCOPES as readonly string[]).includes(v) ? (v as MarketScope) : "ALL";
}

export async function getMarketSnapshot(market: MarketScope, force: boolean): Promise<MarketSnapshotResponse> {
  const fresh = await readCache<MarketSnapshotPayload>("heatmap_cache", market);
  if (fresh) {
    const age = Date.now() - new Date(fresh.updated_at).getTime();
    if (!force || age < FORCE_MIN_INTERVAL_MS) {
      return { ...fresh.payload, cached: true, stale: false, expires_at: fresh.expires_at, notices: [] };
    }
  }

  try {
    g.__marketSnapshotInflight ??= refreshAll().finally(() => {
      g.__marketSnapshotInflight = undefined;
    });
    const { payloads, notices } = await g.__marketSnapshotInflight;
    const p = payloads.get(market)!;
    return {
      ...p,
      cached: false,
      stale: false,
      expires_at: new Date(new Date(p.updated_at).getTime() + MARKET_SNAPSHOT_TTL_MS).toISOString(),
      notices,
    };
  } catch (err) {
    const reason = err instanceof MarketDataError ? err.message : "시세를 정리하는 중 문제가 생겼어요.";
    if (!(err instanceof MarketDataError)) console.error("[market] unexpected", err);
    // 외부 시세 장애: 만료됐더라도 마지막 정상 결과를 안내와 함께 반환
    const last = await readCache<MarketSnapshotPayload>("heatmap_cache", market, { allowExpired: true });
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
