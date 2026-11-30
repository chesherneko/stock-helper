import "server-only";
import type { HighGrowthItem, HighGrowthResponse } from "@/types";
import { listGrowth, type GrowthRow } from "@/lib/repo/radar";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [공시·테마 레이더] 3년 고성장주 (SPEC_RADAR 4.3) — 목록은 high_growth_stocks 조회만 (외부 API 호출 0회).
 * DART 공시 레이더의 [3년 고성장주] 칩은 이 목록의 종목 코드로 오늘/전일 레이더 공시를 거르기만 함 (추가 DART 호출 0회).
 * 표는 scripts/scan-high-growth.ts 배치(월 1회 + 실적 시즌)가 채웁니다.
 */

function num(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function toGrowthItem(r: GrowthRow): HighGrowthItem {
  return {
    stock: {
      stock_code: r.stock_code,
      stock_name: r.stock_name,
      market: r.market === "KOSPI" || r.market === "KOSDAQ" ? r.market : "UNKNOWN",
      custom_sector: r.custom_sector || "기타",
    },
    base_year: r.base_year,
    fs_div: r.fs_div,
    op_profits: Array.isArray(r.op_profits) ? r.op_profits : [],
    growth_rates: Array.isArray(r.growth_rates) ? r.growth_rates.map(Number) : [],
    cagr_pct: num(r.cagr_pct) ?? 0,
    market_cap: num(r.market_cap),
  };
}

export async function getHighGrowth(): Promise<HighGrowthResponse> {
  const rows = await listGrowth();
  const items = rows.map(toGrowthItem).sort((a, b) => b.cagr_pct - a.cagr_pct);
  const baseYear = items.length ? Math.max(...items.map((i) => i.base_year)) : null;
  const updated = rows.reduce<string | null>((m, r) => (!m || r.updated_at > m ? r.updated_at : m), null);
  const notices = items.length
    ? []
    : ["아직 고성장주 목록이 없어요. 월 1회 자동 배치가 돌면 채워져요. (관리자: GitHub Actions 의 '3년 고성장주 스크리닝' 실행)"];
  return {
    // 기준연도가 섞여 있으면(배치 도중) 최신 기준연도 결과만
    base_year: baseYear,
    items: baseYear ? items.filter((i) => i.base_year === baseYear) : items,
    updated_at: updated,
    notices,
    source: getSupabaseServer() ? "supabase" : "memory",
  };
}
