import "server-only";
import { timed } from "@/lib/net/timing";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb } from "./memoryStore";

/**
 * 캐시 저장소 (Supabase stock_issue_cache / financial_cache / heatmap_cache ↔ 인메모리 폴백).
 * 캐시 읽기·쓰기 실패는 화면을 막지 않도록 경고만 남기고 넘어갑니다.
 */

export interface CacheHit<T> {
  payload: T;
  expires_at: string;
  updated_at: string;
}

type Table = "stock_issue_cache" | "financial_cache" | "heatmap_cache";

function memMap(table: Table) {
  const db = memDb();
  return table === "stock_issue_cache" ? db.issueCache : table === "financial_cache" ? db.financialCache : db.heatmapCache;
}

/** 테이블별 기본키 열 (heatmap_cache 만 cache_key) */
function keyColumn(table: Table): "stock_code" | "cache_key" {
  return table === "heatmap_cache" ? "cache_key" : "stock_code";
}

/**
 * 만료 전(expires_at > NOW()) 캐시만 반환.
 * allowExpired = true 면 만료된 행도 돌려줍니다 (외부 장애 때 "마지막 정상 결과" 표시용).
 */
export async function readCache<T>(
  table: Table,
  stockCode: string,
  { allowExpired = false }: { allowExpired?: boolean } = {},
): Promise<CacheHit<T> | null> {
  const nowIso = new Date().toISOString();
  const sb = getSupabaseServer();
  if (!sb) {
    const row = memMap(table).get(stockCode);
    if (!row || (!allowExpired && row.expires_at <= nowIso)) return null;
    return row as CacheHit<T>;
  }
  let query = sb.from(table).select("payload, expires_at, updated_at").eq(keyColumn(table), stockCode);
  if (!allowExpired) query = query.gt("expires_at", nowIso);
  const { data, error } = await timed("db_cache_read", async () => query.maybeSingle());
  if (error) {
    console.warn(`[${table}] 캐시 조회 실패`, error.message);
    return null;
  }
  return (data as CacheHit<T> | null) ?? null;
}

export async function writeCache(
  table: Table,
  stockCode: string,
  payload: unknown,
  ttlMs: number,
  extra: Record<string, string> = {},
): Promise<{ expires_at: string; updated_at: string }> {
  const now = new Date();
  const row = {
    payload,
    expires_at: new Date(now.getTime() + ttlMs).toISOString(),
    updated_at: now.toISOString(),
  };
  const sb = getSupabaseServer();
  if (!sb) {
    memMap(table).set(stockCode, row);
    return row;
  }
  const key = keyColumn(table);
  const { error } = await timed("db_cache_write", async () =>
    sb.from(table).upsert({ [key]: stockCode, ...extra, ...row }, { onConflict: key }),
  );
  if (error) console.warn(`[${table}] 캐시 저장 실패`, error.message);
  return row;
}
