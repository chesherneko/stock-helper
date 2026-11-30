import "server-only";
import { timed } from "@/lib/net/timing";
import type { DataSource, StockMaster, StockSearchItem } from "@/types";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb } from "./memoryStore";
import { RepoError } from "./errors";
import { STOCK_CODE_RE } from "@/lib/stockCode";

export const SEARCH_LIMIT = 10;
export { STOCK_CODE_RE };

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
  if (item.stock_code === q.toUpperCase()) return 0;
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
      .filter((s) => s.stock_name.toLowerCase().includes(lq) || s.stock_code.includes(q.toUpperCase()))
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

/** 종목 1건 조회 (없으면 null) */
/**
 * 종목 한 건 서버 메모리 보관 (Supabase 가 멀리 있어 한 번 오가는 데 시간이 걸림).
 * 종목명·업종은 주간 배치로만 바뀌므로 6시간, 없는 종목은 10분 보관.
 * 상세를 열면 뉴스·시세·재무 요청이 동시에 오므로 같은 종목 조회는 1번으로 합칩니다.
 */
const STOCK_TTL_MS = 6 * 60 * 60_000;
const STOCK_MISS_TTL_MS = 10 * 60_000;
const gStock = globalThis as unknown as {
  __stockMaster?: Map<string, { row: StockMaster | null; at: number }>;
  __stockMasterInflight?: Map<string, Promise<StockMaster | null>>;
};
const stockStore = (gStock.__stockMaster ??= new Map());
const stockInflight = (gStock.__stockMasterInflight ??= new Map());

function rememberStock(code: string, row: StockMaster | null) {
  stockStore.delete(code);
  stockStore.set(code, { row, at: Date.now() });
  while (stockStore.size > 2000) stockStore.delete(stockStore.keys().next().value!);
}

export async function getStock(code: string): Promise<StockMaster | null> {
  const sb = getSupabaseServer();
  if (!sb) return memDb().stocks.get(code) ?? null;
  const hit = stockStore.get(code);
  if (hit && Date.now() - hit.at < (hit.row ? STOCK_TTL_MS : STOCK_MISS_TTL_MS)) return hit.row;

  let job = stockInflight.get(code);
  if (!job) {
    job = timed("db_stock", async () =>
      sb
        .from("stock_master")
        .select("stock_code, corp_code, stock_name, market, custom_sector, updated_at")
        .eq("stock_code", code)
        .maybeSingle(),
    )
      .then(({ data, error }) => {
        if (error) throw new RepoError("SERVER_ERROR", `종목 조회 실패: ${error.message}`, 500);
        const row = (data as StockMaster | null) ?? null;
        rememberStock(code, row);
        return row;
      })
      .finally(() => stockInflight.delete(code));
    stockInflight.set(code, job);
  }
  return job;
}

/** corp_code 만 채워 넣기 (custom_sector 등 다른 값은 건드리지 않음). 실패해도 화면 흐름은 계속. */
export async function saveCorpCode(code: string, corpCode: string): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    const s = memDb().stocks.get(code);
    if (s) s.corp_code = corpCode;
    return;
  }
  const cached = stockStore.get(code);
  if (cached?.row) cached.row = { ...cached.row, corp_code: corpCode };
  const { error } = await sb.from("stock_master").update({ corp_code: corpCode }).eq("stock_code", code);
  if (error) console.warn("[stock_master] corp_code 저장 실패", error.message);
}

/** [종목 정보] 같은 custom_sector 종목 (동종업계 폴백용, 최대 limit 개, 실패하면 빈 배열) */
export async function listStocksBySector(sector: string, limit = 60): Promise<StockSearchItem[]> {
  const sb = getSupabaseServer();
  if (!sb) {
    return [...memDb().stocks.values()]
      .filter((s) => s.custom_sector === sector)
      .slice(0, limit)
      .map(({ stock_code, stock_name, market, custom_sector }) => ({ stock_code, stock_name, market, custom_sector }));
  }
  const { data, error } = await sb
    .from("stock_master")
    .select("stock_code, stock_name, market, custom_sector")
    .eq("custom_sector", sector)
    .limit(limit);
  if (error) {
    console.warn("[stock_master] 섹터 종목 조회 실패", error.message);
    return [];
  }
  return (data ?? []) as StockSearchItem[];
}

/** [공시·테마 레이더] 종목코드 여러 개 → 종목 정보 (DB 왕복 1회, 없는 코드는 빠짐) */
export async function getStocksByCodes(codes: string[]): Promise<Map<string, StockSearchItem>> {
  const uniq = [...new Set(codes)].filter((c) => STOCK_CODE_RE.test(c));
  const out = new Map<string, StockSearchItem>();
  if (!uniq.length) return out;
  const sb = getSupabaseServer();
  if (!sb) {
    for (const c of uniq) {
      const s = memDb().stocks.get(c);
      if (s) out.set(c, { stock_code: s.stock_code, stock_name: s.stock_name, market: s.market, custom_sector: s.custom_sector });
    }
    return out;
  }
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await sb
      .from("stock_master")
      .select("stock_code, stock_name, market, custom_sector")
      .in("stock_code", uniq.slice(i, i + 200));
    if (error) {
      console.warn("[stock_master] 여러 종목 조회 실패", error.message);
      continue;
    }
    for (const r of (data ?? []) as StockSearchItem[]) out.set(r.stock_code, { ...r, custom_sector: r.custom_sector || "기타" });
  }
  return out;
}

/** [3년 고성장주 → 최근 공시] 종목코드 여러 개 → DART 고유번호(corp_code). 없는 종목은 빠짐 */
export async function getCorpCodes(codes: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(codes)].filter((c) => STOCK_CODE_RE.test(c));
  const out = new Map<string, string>();
  if (!uniq.length) return out;
  const sb = getSupabaseServer();
  if (!sb) {
    for (const c of uniq) {
      const corp = memDb().stocks.get(c)?.corp_code;
      if (corp) out.set(c, corp);
    }
    return out;
  }
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await sb.from("stock_master").select("stock_code, corp_code").in("stock_code", uniq.slice(i, i + 200));
    if (error) {
      console.warn("[stock_master] corp_code 조회 실패", error.message);
      continue;
    }
    for (const r of (data ?? []) as { stock_code: string; corp_code: string | null }[]) {
      if (r.corp_code && /^\d{8}$/.test(r.corp_code)) out.set(r.stock_code, r.corp_code);
    }
  }
  return out;
}

/**
 * [공시·테마 레이더] 상장 종목 전체 (키워드 뉴스 종목 태깅용). 서버 메모리에 6시간 보관.
 * Supabase 는 한 번에 1,000행까지라 나눠 받습니다.
 */
const gAll = globalThis as unknown as { __allStocks?: { at: number; rows: StockSearchItem[] } };
export async function listAllStocks(): Promise<StockSearchItem[]> {
  const sb = getSupabaseServer();
  if (!sb) {
    return [...memDb().stocks.values()].map(({ stock_code, stock_name, market, custom_sector }) => ({ stock_code, stock_name, market, custom_sector }));
  }
  const hit = gAll.__allStocks;
  if (hit && Date.now() - hit.at < STOCK_TTL_MS) return hit.rows;
  const rows: StockSearchItem[] = [];
  for (let from = 0; from < 10_000; from += 1000) {
    const { data, error } = await sb
      .from("stock_master")
      .select("stock_code, stock_name, market, custom_sector")
      .order("stock_code")
      .range(from, from + 999);
    if (error) {
      console.warn("[stock_master] 전체 종목 조회 실패", error.message);
      break;
    }
    rows.push(...((data ?? []) as StockSearchItem[]));
    if (!data || data.length < 1000) break;
  }
  if (rows.length) gAll.__allStocks = { at: Date.now(), rows };
  return rows;
}
