import "server-only";
import { memDb } from "@/lib/repo/memoryStore";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * 종목코드 → 앱 업종(stock_master.custom_sector). 테마 순위·종목 감별기·시장 스냅샷이 함께 씁니다.
 */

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
