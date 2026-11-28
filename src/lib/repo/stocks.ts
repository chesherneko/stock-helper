import "server-only";
import type { DataSource, StockSearchItem } from "@/types";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb } from "./memoryStore";
import { RepoError } from "./errors";

export const SEARCH_LIMIT = 10;
export const STOCK_CODE_RE = /^\d{6}$/;

/** PostgREST or() 필터를 깨뜨릴 수 있는 문자 제거, 길이 제한 */
export function sanitizeQuery(raw: string): string {
  return raw
    .replace(/[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ &.\-]/g, "")
    .trim()
    .slice(0, 30);
}

/** 정확도 순 정렬: 코드 완전일치 > 이름 시작 > 이름 포함 > 코드 포함, 같으면 이름순 */
function rank(item: StockSearchItem, q: string): number {
  const name = item.stock_name.toLowerCase();
  const lq = q.toLowerCase();
  if (item.stock_code === q) return 0;
  if (name === lq) return 1;
  if (name.startsWith(lq)) return 2;
  if (name.includes(lq)) return 3;
  return 4;
}

function sortByRank(items: StockSearchItem[], q: string): StockSearchItem[] {
  return [...items].sort(
    (a, b) => rank(a, q) - rank(b, q) || a.stock_name.localeCompare(b.stock_name, "ko"),
  );
}

export async function searchStocks(
  rawQuery: string,
): Promise<{ items: StockSearchItem[]; source: DataSource }> {
  const q = sanitizeQuery(rawQuery);
  if (!q) return { items: [], source: getSupabaseServer() ? "supabase" : "memory" };

  const sb = getSupabaseServer();
  if (!sb) {
    const lq = q.toLowerCase();
    const items = [...memDb().stocks.values()]
      .filter((s) => s.stock_name.toLowerCase().includes(lq) || s.stock_code.includes(q))
      .map(({ stock_code, stock_name, market, custom_sector }) => ({
        stock_code,
        stock_name,
        market,
        custom_sector,
      }));
    return { items: sortByRank(items, q).slice(0, SEARCH_LIMIT), source: "memory" };
  }

  const pattern = `%${q}%`;
  const { data, error } = await sb
    .from("stock_master")
    .select("stock_code, stock_name, market, custom_sector")
    .or(`stock_name.ilike.${pattern},stock_code.ilike.${pattern}`)
    .limit(30);

  if (error) throw new RepoError("SERVER_ERROR", `종목 검색 실패: ${error.message}`, 500);
  return {
    items: sortByRank((data ?? []) as StockSearchItem[], q).slice(0, SEARCH_LIMIT),
    source: "supabase",
  };
}

export async function stockExists(code: string): Promise<boolean> {
  const sb = getSupabaseServer();
  if (!sb) return memDb().stocks.has(code);
  const { data, error } = await sb
    .from("stock_master")
    .select("stock_code")
    .eq("stock_code", code)
    .maybeSingle();
  if (error) throw new RepoError("SERVER_ERROR", `종목 조회 실패: ${error.message}`, 500);
  return data !== null;
}
