import "server-only";
import type { ThemeRankPayload, ThemeTag } from "@/types";
import type { ThemeMembership } from "@/lib/adapters/naverThemes";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb } from "./memoryStore";
import { isFinalTradeDate } from "@/lib/analysis/themeRank";

/**
 * [테마 순위] 저장소 (Supabase stock_themes / theme_rank_daily ↔ 인메모리 폴백).
 * 읽기 실패는 화면을 막지 않도록 빈 값으로 넘어갑니다.
 */

const IN_CHUNK = 200;
const WRITE_CHUNK = 1000;
const KEEP_DAYS = 30;
const memSyncedAt = ((globalThis as unknown as { __themeSyncedAt?: { at: string | null } }).__themeSyncedAt ??= { at: null });

/** 소속표를 통째로 바꿈: 새 행을 넣은 뒤 이번에 안 나온 옛 행만 지웁니다 (중간에 실패해도 어제 표가 남음) */
export async function replaceThemeMemberships(rows: ThemeMembership[]): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    const map = new Map<string, ThemeTag[]>();
    for (const r of rows) {
      const list = map.get(r.stock_code) ?? [];
      list.push({ theme_no: r.theme_no, theme_name: r.theme_name });
      map.set(r.stock_code, list);
    }
    memDb().themeMembers = map;
    memSyncedAt.at = new Date().toISOString();
    return;
  }
  const syncedAt = new Date().toISOString();
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) {
    const chunk = rows.slice(i, i + WRITE_CHUNK).map((r) => ({ ...r, synced_at: syncedAt }));
    const { error } = await sb.from("stock_themes").upsert(chunk, { onConflict: "theme_no,stock_code" });
    if (error) throw new Error(`stock_themes 저장 실패: ${error.message}`);
  }
  const { error } = await sb.from("stock_themes").delete().lt("synced_at", syncedAt);
  if (error) console.warn("[themes] 옛 소속 정리 실패", error.message);
}

/** 소속표를 마지막으로 받은 시각 (없으면 null) */
export async function themeMembershipsSyncedAt(): Promise<string | null> {
  const sb = getSupabaseServer();
  if (!sb) return memSyncedAt.at;
  const { data, error } = await sb
    .from("stock_themes")
    .select("synced_at")
    .order("synced_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data?.synced_at as string | undefined) ?? null;
}

/** 종목코드들 → 소속 테마 */
export async function themesForCodes(codes: string[]): Promise<Map<string, ThemeTag[]>> {
  const out = new Map<string, ThemeTag[]>();
  const unique = [...new Set(codes)];
  const sb = getSupabaseServer();
  if (!sb) {
    const map = memDb().themeMembers;
    for (const c of unique) {
      const t = map.get(c);
      if (t?.length) out.set(c, t);
    }
    return out;
  }
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const { data, error } = await sb
      .from("stock_themes")
      .select("theme_no, theme_name, stock_code")
      .in("stock_code", unique.slice(i, i + IN_CHUNK));
    if (error) {
      console.warn("[themes] 소속표 조회 실패", error.message);
      return out;
    }
    for (const r of (data ?? []) as { theme_no: string; theme_name: string; stock_code: string }[]) {
      const list = out.get(r.stock_code) ?? [];
      list.push({ theme_no: r.theme_no, theme_name: r.theme_name });
      out.set(r.stock_code, list);
    }
  }
  return out;
}

/** 이 날짜보다 앞선 가장 최근 장 마감 순위 */
export async function readDailyRankBefore(date: string): Promise<ThemeRankPayload | null> {
  const sb = getSupabaseServer();
  if (!sb) {
    const dates = [...memDb().themeDaily.keys()].filter((d) => d < date).sort();
    return dates.length ? (memDb().themeDaily.get(dates[dates.length - 1]) ?? null) : null;
  }
  const { data, error } = await sb
    .from("theme_rank_daily")
    .select("payload")
    .lt("trade_date", date)
    .order("trade_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.warn("[themes] 전일 순위 조회 실패", error.message);
    return null;
  }
  return (data?.payload as ThemeRankPayload | undefined) ?? null;
}

/** 저장된 순위가 그 거래일의 확정 값인지 (계산한 시각 기준, 기준 %가 지금과 같을 때만) */
function savedFinal(p: ThemeRankPayload, next: ThemeRankPayload): boolean {
  return (
    p.min_change_pct === next.min_change_pct && !!p.updated_at && isFinalTradeDate(p.trade_date, new Date(p.updated_at))
  );
}

/**
 * 장 마감 순위 저장. 그날 것이 이미 확정 값으로 있으면 그대로 두고,
 * 확정 전(애프터마켓 중)에 저장됐거나 기준 %가 바뀌기 전 값이면 새 값으로 바꿉니다.
 */
export async function saveDailyRank(rank: ThemeRankPayload): Promise<void> {
  const sb = getSupabaseServer();
  if (!sb) {
    const map = memDb().themeDaily;
    const prev = map.get(rank.trade_date);
    if (!prev || !savedFinal(prev, rank)) map.set(rank.trade_date, rank);
    return;
  }
  const { data: existing } = await sb
    .from("theme_rank_daily")
    .select("payload")
    .eq("trade_date", rank.trade_date)
    .maybeSingle();
  const prev = existing?.payload as ThemeRankPayload | undefined;
  if (prev && savedFinal(prev, rank)) return;
  const { error } = await sb
    .from("theme_rank_daily")
    .upsert({ trade_date: rank.trade_date, payload: rank, saved_at: new Date().toISOString() }, { onConflict: "trade_date" });
  if (error) {
    console.warn("[themes] 장 마감 순위 저장 실패", error.message);
    return;
  }
  const cutoff = new Date(Date.parse(`${rank.trade_date}T00:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  await sb.from("theme_rank_daily").delete().lt("trade_date", cutoff);
}
