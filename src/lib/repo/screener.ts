import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ScreenerRun, ThemeStage } from "@/types";
import type { ThemeDayStat } from "@/lib/analysis/themeFlow";
import type { Fundamental, UniverseQuote } from "@/lib/analysis/screenerRules";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [오늘의 후보] 저장소 (Supabase 009_screener.sql ↔ 데모 모드 인메모리).
 * 배치가 쓰고 화면은 screener_runs 만 읽습니다. 읽기 실패는 빈 값으로 넘어가 화면을 막지 않습니다.
 */

const WRITE_CHUNK = 500;
const READ_PAGE = 1000;
const QUOTES_KEEP_DAYS = 60;
const THEME_KEEP_DAYS = 120;

export interface PickRow {
  trade_date: string;
  stock_code: string;
  stock_name: string;
  market: string;
  rank: number;
  slot: "MAIN" | "LAGGARD";
  primary_theme_no: string | null;
  theme_stage: ThemeStage | null;
  theme_ready: boolean;
  score: number;
  score_parts: Record<string, number>;
  market_light: string;
  entry_close: number;
  next_open?: number | null;
  close_3d?: number | null;
  close_5d?: number | null;
  ret_3d?: number | null;
  ret_5d?: number | null;
  ret_open_3d?: number | null;
  ret_open_5d?: number | null;
  bench_ret_3d?: number | null;
  bench_ret_5d?: number | null;
  filled_3d_at?: string | null;
  filled_5d_at?: string | null;
}

export interface ThemeFlowRow {
  trade_date: string;
  theme_no: string;
  theme_name: string;
  stage: ThemeStage;
  streak_days: number;
  top_days_5d: number;
  cum_change_5d: number | null;
  tv_ratio: number | null;
  score: number | null;
  rank: number | null;
}

interface MemStore {
  quotes: Map<string, Map<string, UniverseQuote>>;
  themeStats: Map<string, ThemeDayStat>;
  themeFlow: Map<string, ThemeFlowRow>;
  fundamentals: Map<string, Fundamental & { updated_at: string }>;
  runs: Map<string, ScreenerRun>;
  picks: Map<string, PickRow>;
}

const g = globalThis as unknown as { __screenerMem?: MemStore };
function mem(): MemStore {
  return (g.__screenerMem ??= {
    quotes: new Map(),
    themeStats: new Map(),
    themeFlow: new Map(),
    fundamentals: new Map(),
    runs: new Map(),
    picks: new Map(),
  });
}

/** YYYY-MM-DD 에서 days 일 앞 */
export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

async function upsertChunks(sb: SupabaseClient, table: string, rows: Record<string, unknown>[], onConflict: string) {
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const { error } = await sb.from(table).upsert(rows.slice(i, i + WRITE_CHUNK), { onConflict });
    if (error) throw new Error(`${table} 저장 실패: ${error.message} (009_screener.sql 을 실행했는지 확인해 주세요)`);
  }
}

/** 조건에 맞는 행을 1,000개씩 끝까지 */
async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>, label: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; from < 50_000; from += READ_PAGE) {
    const { data, error } = await build(from, from + READ_PAGE - 1);
    if (error) {
      console.warn(`[screener] ${label} 조회 실패`, error.message);
      return out;
    }
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < READ_PAGE) break;
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 전 종목 마감 시세
// ─────────────────────────────────────────────────────────────

export async function saveDailyQuotes(tradeDate: string, quotes: UniverseQuote[]): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    mem().quotes.set(tradeDate, new Map(quotes.map((q) => [q.stock_code, q])));
    return;
  }
  await upsertChunks(
    sb,
    "stock_daily_quotes",
    quotes.map((q) => ({ trade_date: tradeDate, ...q, volume: Math.round(q.volume), trading_value: Math.round(q.trading_value), market_cap: Math.round(q.market_cap) })),
    "trade_date,stock_code",
  );
  await sb.from("stock_daily_quotes").delete().lt("trade_date", shiftDate(tradeDate, -QUOTES_KEEP_DAYS));
}

export async function readDailyQuotes(tradeDate: string): Promise<UniverseQuote[]> {
  const sb = getSupabaseServer();
  if (!sb) return [...(mem().quotes.get(tradeDate)?.values() ?? [])];
  const rows = await readAll<UniverseQuote & { trade_date: string }>(
    (from, to) =>
      sb
        .from("stock_daily_quotes")
        .select("stock_code, stock_name, market, close, change_pct, volume, trading_value, market_cap, trade_stopped")
        .eq("trade_date", tradeDate)
        .order("stock_code")
        .range(from, to),
    "전 종목 시세",
  );
  return rows.map((r) => ({
    ...r,
    close: Number(r.close),
    change_pct: Number(r.change_pct),
    volume: Number(r.volume),
    trading_value: Number(r.trading_value),
    market_cap: Number(r.market_cap),
  }));
}

/**
 * 가장 최근 저장일의 마감 시세 중 codes 만 (관심종목 시세 받침·동종업계 시가총액 보충, 외부 요청 0회).
 * 표가 없거나 비었으면 빈 맵.
 */
export async function readLatestQuotes(codes: string[]): Promise<{ byCode: Map<string, UniverseQuote>; tradeDate: string | null }> {
  const empty = { byCode: new Map<string, UniverseQuote>(), tradeDate: null };
  if (codes.length === 0) return empty;
  const sb = getSupabaseServer();
  if (!sb) {
    const dates = [...mem().quotes.keys()].sort();
    const last = dates.at(-1);
    if (!last) return empty;
    const day = mem().quotes.get(last)!;
    return { byCode: new Map(codes.flatMap((c) => (day.has(c) ? [[c, day.get(c)!] as const] : []))), tradeDate: last };
  }
  const latest = await sb.from("stock_daily_quotes").select("trade_date").order("trade_date", { ascending: false }).limit(1);
  const tradeDate = (latest.data?.[0] as { trade_date?: string } | undefined)?.trade_date;
  if (latest.error || !tradeDate) return empty;
  const { data, error } = await sb
    .from("stock_daily_quotes")
    .select("stock_code, stock_name, market, close, change_pct, volume, trading_value, market_cap, trade_stopped")
    .eq("trade_date", tradeDate)
    .in("stock_code", codes);
  if (error) return empty;
  const rows = (data ?? []) as UniverseQuote[];
  return {
    byCode: new Map(
      rows.map((r) => [
        r.stock_code,
        { ...r, close: Number(r.close), change_pct: Number(r.change_pct), volume: Number(r.volume), trading_value: Number(r.trading_value), market_cap: Number(r.market_cap) },
      ]),
    ),
    tradeDate,
  };
}

// ─────────────────────────────────────────────────────────────
// 테마 일별 성적·단계
// ─────────────────────────────────────────────────────────────

export async function saveThemeStats(stats: ThemeDayStat[]): Promise<void> {
  if (!stats.length) return;
  const sb = getSupabaseServer();
  if (!sb) {
    for (const s of stats) mem().themeStats.set(`${s.trade_date}:${s.theme_no}`, s);
    return;
  }
  await upsertChunks(sb, "theme_daily_stats", stats as unknown as Record<string, unknown>[], "trade_date,theme_no");
  await sb.from("theme_daily_stats").delete().lt("trade_date", shiftDate(stats[0].trade_date, -THEME_KEEP_DAYS));
}

/** from ≤ 거래일 ≤ to 테마 기록 (오래된 → 최근) */
export async function readThemeStats(from: string, to: string): Promise<ThemeDayStat[]> {
  const sb = getSupabaseServer();
  if (!sb) {
    return [...mem().themeStats.values()]
      .filter((s) => s.trade_date >= from && s.trade_date <= to)
      .sort((a, b) => a.trade_date.localeCompare(b.trade_date));
  }
  const rows = await readAll<ThemeDayStat>(
    (a, b) =>
      sb
        .from("theme_daily_stats")
        .select("*")
        .gte("trade_date", from)
        .lte("trade_date", to)
        .order("trade_date")
        .order("theme_no")
        .range(a, b),
    "테마 기록",
  );
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return rows.map((r) => ({
    ...r,
    rise_ratio: Number(r.rise_ratio),
    median_change_pct: Number(r.median_change_pct),
    avg_change_pct: Number(r.avg_change_pct),
    trading_value: Number(r.trading_value),
    tv_ratio: num(r.tv_ratio),
    score: num(r.score),
  }));
}

export async function saveThemeFlow(rows: ThemeFlowRow[]): Promise<void> {
  if (!rows.length) return;
  const sb = getSupabaseServer();
  if (!sb) {
    for (const r of rows) mem().themeFlow.set(`${r.trade_date}:${r.theme_no}`, r);
    return;
  }
  await upsertChunks(sb, "theme_flow_daily", rows as unknown as Record<string, unknown>[], "trade_date,theme_no");
  await sb.from("theme_flow_daily").delete().lt("trade_date", shiftDate(rows[0].trade_date, -THEME_KEEP_DAYS));
}

// ─────────────────────────────────────────────────────────────
// 연간 실적표
// ─────────────────────────────────────────────────────────────

export async function readFundamentals(codes: string[]): Promise<Map<string, Fundamental>> {
  const out = new Map<string, Fundamental>();
  const sb = getSupabaseServer();
  if (!sb) {
    for (const c of codes) {
      const f = mem().fundamentals.get(c);
      if (f) out.set(c, f);
    }
    return out;
  }
  for (let i = 0; i < codes.length; i += 200) {
    const { data, error } = await sb
      .from("stock_fundamentals")
      .select("stock_code, base_year, loss_latest, op_growth_pct")
      .in("stock_code", codes.slice(i, i + 200));
    if (error) {
      console.warn("[screener] 실적표 조회 실패", error.message);
      return out;
    }
    for (const r of (data ?? []) as { stock_code: string; base_year: number; loss_latest: boolean; op_growth_pct: number | null }[]) {
      out.set(r.stock_code, {
        base_year: r.base_year,
        loss_latest: r.loss_latest,
        op_growth_pct: r.op_growth_pct === null ? null : Number(r.op_growth_pct),
      });
    }
  }
  return out;
}

/** 실적표 상태: 행 수와 가장 최근 갱신 시각 */
export async function fundamentalsHealth(): Promise<{ count: number; updated_at: string | null }> {
  const sb = getSupabaseServer();
  if (!sb) {
    const rows = [...mem().fundamentals.values()];
    return { count: rows.length, updated_at: rows.map((r) => r.updated_at).sort().pop() ?? null };
  }
  const { count, error } = await sb.from("stock_fundamentals").select("stock_code", { count: "exact", head: true });
  if (error) return { count: 0, updated_at: null };
  const { data } = await sb.from("stock_fundamentals").select("updated_at").order("updated_at", { ascending: false }).limit(1).maybeSingle();
  return { count: count ?? 0, updated_at: (data?.updated_at as string | undefined) ?? null };
}

// ─────────────────────────────────────────────────────────────
// 감별 결과·사후 검증
// ─────────────────────────────────────────────────────────────

export async function saveRun(run: ScreenerRun): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    mem().runs.set(run.trade_date, run);
    return;
  }
  const { error } = await sb
    .from("screener_runs")
    .upsert({ trade_date: run.trade_date, payload: run, ai_generated: run.ai_generated, created_at: run.created_at }, { onConflict: "trade_date" });
  if (error) throw new Error(`screener_runs 저장 실패: ${error.message} (009_screener.sql 을 실행했는지 확인해 주세요)`);
}

/** 가장 최근 감별 결과 (date 를 주면 그날 것) */
export async function readRun(date?: string): Promise<ScreenerRun | null> {
  const sb = getSupabaseServer();
  if (!sb) {
    if (date) return mem().runs.get(date) ?? null;
    const last = [...mem().runs.keys()].sort().pop();
    return last ? (mem().runs.get(last) ?? null) : null;
  }
  let q = sb.from("screener_runs").select("payload");
  q = date ? q.eq("trade_date", date) : q.order("trade_date", { ascending: false }).limit(1);
  const { data, error } = await q.maybeSingle();
  if (error) {
    console.warn("[screener] 감별 결과 조회 실패", error.message);
    return null;
  }
  return (data?.payload as ScreenerRun | undefined) ?? null;
}

/** 그날 뽑힌 종목을 통째로 바꿈 (다시 돌린 결과로 교체, 이미 채운 수익률은 새 종목 목록에 없으면 함께 지워짐) */
export async function replacePicks(tradeDate: string, rows: PickRow[]): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    for (const k of [...mem().picks.keys()]) if (k.startsWith(`${tradeDate}:`)) mem().picks.delete(k);
    for (const r of rows) mem().picks.set(`${r.trade_date}:${r.stock_code}`, r);
    return;
  }
  const { error: delError } = await sb.from("screener_picks").delete().eq("trade_date", tradeDate);
  if (delError) throw new Error(`screener_picks 정리 실패: ${delError.message}`);
  if (rows.length) await upsertChunks(sb, "screener_picks", rows as unknown as Record<string, unknown>[], "trade_date,stock_code");
}

/** 5거래일 수익률이 아직 안 채워진 최근 picks */
export async function readPendingPicks(sinceDate: string): Promise<PickRow[]> {
  const sb = getSupabaseServer();
  if (!sb) return [...mem().picks.values()].filter((p) => !p.filled_5d_at && p.trade_date >= sinceDate);
  const { data, error } = await sb
    .from("screener_picks")
    .select("*")
    .is("filled_5d_at", null)
    .gte("trade_date", sinceDate)
    .order("trade_date");
  if (error) {
    console.warn("[screener] 검증 대기 종목 조회 실패", error.message);
    return [];
  }
  return ((data ?? []) as PickRow[]).map((r) => ({ ...r, entry_close: Number(r.entry_close) }));
}

export async function updatePick(row: PickRow): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    mem().picks.set(`${row.trade_date}:${row.stock_code}`, row);
    return;
  }
  const { trade_date, stock_code, ...rest } = row;
  const { error } = await sb.from("screener_picks").update(rest).eq("trade_date", trade_date).eq("stock_code", stock_code);
  if (error) console.warn("[screener] 검증 수익률 저장 실패", error.message);
}
