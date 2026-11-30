import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RadarExtractedMeta, RadarImpact, RadarTag } from "@/types";
import type { DartListRow } from "@/lib/analysis/dartRadarRules";
import { getSupabaseServer } from "@/lib/supabase/server";
import { memDb, type RadarTable } from "./memoryStore";

/**
 * [공시·테마 레이더] 저장소 (Supabase 005_radar.sql 테이블 ↔ 데모 모드 인메모리).
 * Vercel 서버리스는 인스턴스가 바뀌면 메모리가 사라지므로 스캔 커서·락·회로 차단 시각은 모두 DB 에 둡니다.
 * DB 읽기·쓰기 오류는 경고만 남기고 빈 값으로 넘어가 화면이 멈추지 않게 합니다 (락만은 실패 = 못 얻음).
 */

export interface PendingEntry extends DartListRow {
  attempts: number;
  /** 레이더가 목록에서 처음 본 시각 (ISO) */
  found_at: string;
}

export interface ScanRow {
  target_date: string; // YYYYMMDD
  last_rcept_no: string | null;
  pending_queue: PendingEntry[];
  done_rcept_nos: string[];
  listed_complete: boolean;
  scanned_count: number;
  matched_count: number;
  scanning_until: string | null;
  updated_at: string;
}

export interface RadarItemRow {
  rcept_no: string;
  target_date: string;
  rcept_dt: string;
  corp_code: string;
  stock_code: string;
  stock_name: string;
  corp_cls: string;
  report_nm: string;
  tags: RadarTag[];
  extracted_meta: RadarExtractedMeta & { found_at?: string };
  ai_summary: string | null;
  ai_impact: RadarImpact | null;
  created_at: string;
}

export interface NewsRow {
  id: string;
  keyword_tag: string;
  title: string;
  link: string;
  publisher: string | null;
  published_at: string;
  cluster_count: number;
  matched_stocks: unknown;
  ai_summary: string | null;
  created_at: string;
}

export interface GrowthRow {
  stock_code: string;
  stock_name: string;
  market: string;
  custom_sector: string;
  base_year: number;
  fs_div: "CFS" | "OFS";
  op_profits: { year: number; amount: number }[];
  growth_rates: number[];
  cagr_pct: number | string;
  market_cap: number | string | null;
  updated_at: string;
}

export interface MetaRow {
  key: string;
  value: Record<string, unknown>;
  locked_until: string | null;
  updated_at: string;
}

function mem(table: RadarTable) {
  return memDb().radar[table];
}

function warn(what: string, err: { message: string } | null) {
  if (err) console.warn(`[radar] ${what} 실패`, err.message);
}

const nowIso = () => new Date().toISOString();

function normalizeScan(raw: Record<string, unknown> | null): ScanRow | null {
  if (!raw) return null;
  return {
    target_date: String(raw.target_date),
    last_rcept_no: (raw.last_rcept_no as string | null) ?? null,
    pending_queue: Array.isArray(raw.pending_queue) ? (raw.pending_queue as PendingEntry[]) : [],
    done_rcept_nos: Array.isArray(raw.done_rcept_nos) ? (raw.done_rcept_nos as string[]) : [],
    listed_complete: raw.listed_complete === true,
    scanned_count: Number(raw.scanned_count ?? 0),
    matched_count: Number(raw.matched_count ?? 0),
    scanning_until: (raw.scanning_until as string | null) ?? null,
    updated_at: String(raw.updated_at ?? nowIso()),
  };
}

// ─────────────────────────────────────────────────────────────
// 스캔 커서 · 분산 락
// ─────────────────────────────────────────────────────────────

export async function getScan(date: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<ScanRow | null> {
  if (!sb) return normalizeScan((mem("dart_radar_scans").get(date) as Record<string, unknown>) ?? null);
  const { data, error } = await sb.from("dart_radar_scans").select("*").eq("target_date", date).maybeSingle();
  warn("스캔 커서 조회", error);
  return normalizeScan(data as Record<string, unknown> | null);
}

/**
 * 락 얻기: 행이 없으면 만들고, scanning_until 이 비었거나 지난 경우에만 lockMs 뒤로 바꿉니다 (조건부 UPDATE 1번).
 * 다른 요청이 잡고 있으면 null.
 */
export async function tryLockScan(date: string, lockMs: number, sb: SupabaseClient | null = getSupabaseServer()): Promise<ScanRow | null> {
  const now = nowIso();
  const until = new Date(Date.now() + lockMs).toISOString();
  if (!sb) {
    const table = mem("dart_radar_scans");
    const cur = normalizeScan((table.get(date) as Record<string, unknown>) ?? null);
    if (cur?.scanning_until && cur.scanning_until > now) return null;
    const next: ScanRow = cur
      ? { ...cur, scanning_until: until }
      : {
          target_date: date,
          last_rcept_no: null,
          pending_queue: [],
          done_rcept_nos: [],
          listed_complete: false,
          scanned_count: 0,
          matched_count: 0,
          scanning_until: until,
          updated_at: now,
        };
    table.set(date, next as unknown as Record<string, unknown>);
    return next;
  }
  const ins = await sb.from("dart_radar_scans").upsert({ target_date: date }, { onConflict: "target_date", ignoreDuplicates: true });
  warn("스캔 행 만들기", ins.error);
  const { data, error } = await sb
    .from("dart_radar_scans")
    .update({ scanning_until: until })
    .eq("target_date", date)
    .or(`scanning_until.is.null,scanning_until.lt."${now}"`)
    .select("*")
    .maybeSingle();
  if (error) {
    warn("스캔 락", error);
    return null;
  }
  return normalizeScan(data as Record<string, unknown> | null);
}

/** 커서 저장 (release=true 면 락도 풂). updated_at 은 touch=true 일 때만 바꿈 (= 마지막 동기화 시각) */
export async function saveScan(
  row: ScanRow,
  { release, touch }: { release: boolean; touch: boolean },
  sb: SupabaseClient | null = getSupabaseServer(),
): Promise<ScanRow> {
  const next: ScanRow = {
    ...row,
    scanning_until: release ? null : row.scanning_until,
    updated_at: touch ? nowIso() : row.updated_at,
  };
  if (!sb) {
    mem("dart_radar_scans").set(row.target_date, next as unknown as Record<string, unknown>);
    return next;
  }
  const { error } = await sb.from("dart_radar_scans").upsert(next, { onConflict: "target_date" });
  warn("스캔 커서 저장", error);
  return next;
}

// ─────────────────────────────────────────────────────────────
// 판정을 통과한 공시
// ─────────────────────────────────────────────────────────────

export async function listItems(date: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<RadarItemRow[]> {
  if (!sb) {
    return ([...mem("dart_radar_items").values()] as unknown as RadarItemRow[])
      .filter((r) => r.target_date === date)
      .sort((a, b) => b.rcept_no.localeCompare(a.rcept_no));
  }
  const { data, error } = await sb
    .from("dart_radar_items")
    .select("*")
    .eq("target_date", date)
    .order("rcept_no", { ascending: false })
    .limit(300);
  warn("레이더 공시 조회", error);
  return (data ?? []) as RadarItemRow[];
}

/** 접수번호 여러 개 → 레이더가 원문까지 확인한 공시 (고성장주 최근 공시에 겹쳐 보여 주기용) */
export async function listItemsByRceptNos(rceptNos: string[], sb: SupabaseClient | null = getSupabaseServer()): Promise<RadarItemRow[]> {
  const uniq = [...new Set(rceptNos)];
  if (!uniq.length) return [];
  if (!sb) return uniq.map((n) => mem("dart_radar_items").get(n) as unknown as RadarItemRow | undefined).filter((r): r is RadarItemRow => !!r);
  const out: RadarItemRow[] = [];
  for (let i = 0; i < uniq.length; i += 200) {
    const { data, error } = await sb.from("dart_radar_items").select("*").in("rcept_no", uniq.slice(i, i + 200));
    warn("레이더 공시 접수번호 조회", error);
    out.push(...((data ?? []) as RadarItemRow[]));
  }
  return out;
}

export async function upsertItems(rows: RadarItemRow[], sb: SupabaseClient | null = getSupabaseServer()): Promise<void> {
  if (!rows.length) return;
  if (!sb) {
    for (const r of rows) mem("dart_radar_items").set(r.rcept_no, r as unknown as Record<string, unknown>);
    return;
  }
  const { error } = await sb.from("dart_radar_items").upsert(rows, { onConflict: "rcept_no" });
  warn("레이더 공시 저장", error);
}

export async function saveItemAi(
  updates: { rcept_no: string; ai_summary: string; ai_impact: RadarImpact }[],
  sb: SupabaseClient | null = getSupabaseServer(),
): Promise<void> {
  if (!sb) {
    for (const u of updates) {
      const r = mem("dart_radar_items").get(u.rcept_no);
      if (r) Object.assign(r, { ai_summary: u.ai_summary, ai_impact: u.ai_impact });
    }
    return;
  }
  await Promise.all(
    updates.map(async (u) => {
      const { error } = await sb
        .from("dart_radar_items")
        .update({ ai_summary: u.ai_summary, ai_impact: u.ai_impact })
        .eq("rcept_no", u.rcept_no);
      warn("AI 해설 저장", error);
    }),
  );
}

/** 7일보다 오래된 공시·커서 지우기 (YYYYMMDD 문자열 비교) */
export async function pruneRadar(beforeDate: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<void> {
  if (!sb) {
    for (const t of ["dart_radar_items", "dart_radar_scans"] as const) {
      for (const [k, v] of mem(t)) if (String(v.target_date) < beforeDate) mem(t).delete(k);
    }
    return;
  }
  const a = await sb.from("dart_radar_items").delete().lt("target_date", beforeDate);
  warn("오래된 레이더 공시 정리", a.error);
  const b = await sb.from("dart_radar_scans").delete().lt("target_date", beforeDate);
  warn("오래된 스캔 커서 정리", b.error);
}

// ─────────────────────────────────────────────────────────────
// 공용 상태 (뉴스 쿨다운·락, DART 회로 차단)
// ─────────────────────────────────────────────────────────────

export async function getMeta(key: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<MetaRow | null> {
  if (!sb) return (mem("radar_meta").get(key) as unknown as MetaRow) ?? null;
  const { data, error } = await sb.from("radar_meta").select("*").eq("key", key).maybeSingle();
  warn("레이더 상태 조회", error);
  return (data as MetaRow | null) ?? null;
}

export async function tryLockMeta(key: string, lockMs: number, sb: SupabaseClient | null = getSupabaseServer()): Promise<MetaRow | null> {
  const now = nowIso();
  const until = new Date(Date.now() + lockMs).toISOString();
  if (!sb) {
    const cur = (mem("radar_meta").get(key) as unknown as MetaRow) ?? null;
    if (cur?.locked_until && cur.locked_until > now) return null;
    const next: MetaRow = cur ? { ...cur, locked_until: until } : { key, value: {}, locked_until: until, updated_at: new Date(0).toISOString() };
    mem("radar_meta").set(key, next as unknown as Record<string, unknown>);
    return next;
  }
  const ins = await sb
    .from("radar_meta")
    .upsert({ key, updated_at: new Date(0).toISOString() }, { onConflict: "key", ignoreDuplicates: true });
  warn("레이더 상태 행 만들기", ins.error);
  const { data, error } = await sb
    .from("radar_meta")
    .update({ locked_until: until })
    .eq("key", key)
    .or(`locked_until.is.null,locked_until.lt."${now}"`)
    .select("*")
    .maybeSingle();
  if (error) {
    warn("레이더 상태 락", error);
    return null;
  }
  return (data as MetaRow | null) ?? null;
}

/** 값 저장 + 락 풀기. touch=true 면 updated_at(마지막 갱신 시각)도 지금으로 */
export async function saveMeta(
  key: string,
  value: Record<string, unknown>,
  { touch, lockedUntil = null }: { touch: boolean; lockedUntil?: string | null },
  sb: SupabaseClient | null = getSupabaseServer(),
): Promise<void> {
  const prev = await getMeta(key, sb);
  const row: MetaRow = {
    key,
    value,
    locked_until: lockedUntil,
    updated_at: touch ? nowIso() : (prev?.updated_at ?? new Date(0).toISOString()),
  };
  if (!sb) {
    mem("radar_meta").set(key, row as unknown as Record<string, unknown>);
    return;
  }
  const { error } = await sb.from("radar_meta").upsert(row, { onConflict: "key" });
  warn("레이더 상태 저장", error);
}

// ─────────────────────────────────────────────────────────────
// 키워드 뉴스
// ─────────────────────────────────────────────────────────────

export async function listNews(sinceIso: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<NewsRow[]> {
  if (!sb) {
    return ([...mem("keyword_news_items").values()] as unknown as NewsRow[])
      .filter((r) => r.published_at >= sinceIso)
      .sort((a, b) => b.published_at.localeCompare(a.published_at));
  }
  const { data, error } = await sb
    .from("keyword_news_items")
    .select("*")
    .gte("published_at", sinceIso)
    .order("published_at", { ascending: false })
    .limit(200);
  warn("키워드 뉴스 조회", error);
  return (data ?? []) as NewsRow[];
}

export async function upsertNews(rows: NewsRow[], sb: SupabaseClient | null = getSupabaseServer()): Promise<void> {
  if (!rows.length) return;
  if (!sb) {
    for (const r of rows) mem("keyword_news_items").set(r.id, r as unknown as Record<string, unknown>);
    return;
  }
  const { error } = await sb.from("keyword_news_items").upsert(rows, { onConflict: "id" });
  warn("키워드 뉴스 저장", error);
}

export async function pruneNews(beforeIso: string, sb: SupabaseClient | null = getSupabaseServer()): Promise<void> {
  if (!sb) {
    for (const [k, v] of mem("keyword_news_items")) if (String(v.published_at) < beforeIso) mem("keyword_news_items").delete(k);
    return;
  }
  const { error } = await sb.from("keyword_news_items").delete().lt("published_at", beforeIso);
  warn("오래된 키워드 뉴스 정리", error);
}

// ─────────────────────────────────────────────────────────────
// 고성장주
// ─────────────────────────────────────────────────────────────

export async function listGrowth(sb: SupabaseClient | null = getSupabaseServer()): Promise<GrowthRow[]> {
  if (!sb) return [...mem("high_growth_stocks").values()] as unknown as GrowthRow[];
  const { data, error } = await sb.from("high_growth_stocks").select("*").order("cagr_pct", { ascending: false }).limit(500);
  warn("고성장주 조회", error);
  return (data ?? []) as GrowthRow[];
}
