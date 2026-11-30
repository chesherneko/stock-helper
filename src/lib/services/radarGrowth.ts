import "server-only";
import type { GrowthDisclosureItem, GrowthDisclosuresResponse, HighGrowthItem, HighGrowthResponse } from "@/types";
import { dartApiKey } from "@/lib/adapters/env";
import { dartViewerUrl } from "@/lib/adapters/dartCommon";
import { DartCircuitOpenError, dartLimitedJson, radarDartLimiter } from "@/lib/adapters/dartRateLimiter";
import { UpstreamError } from "@/lib/adapters/upstream";
import { classifyGrowthDisclosure } from "@/lib/analysis/growthDisclosures";
import { getMeta, listGrowth, listItemsByRceptNos, saveMeta, tryLockMeta, type GrowthRow } from "@/lib/repo/radar";
import { getCorpCodes } from "@/lib/repo/stocks";
import { breakerActive, restDartBreaker, toDartItem } from "@/lib/services/radarDart";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [공시·테마 레이더] 3년 고성장주 (SPEC_RADAR 4.3) — 목록은 high_growth_stocks 조회만 (외부 API 호출 0회).
 * 최근 공시 모아보기는 고성장주마다 DART list.json 1번씩 (3시간 저장, 아침 배치가 미리 받음).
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

// ─────────────────────────────────────────────────────────────
// 3년 고성장주 → 최근 공시 모아보기
// ─────────────────────────────────────────────────────────────

const DISC_KEY = "growth_disclosures";
export const GROWTH_DISC_DAYS = 30;
/** 저장해 둔 목록을 그대로 쓰는 시간. [새로고침]은 10분 안이면 다시 받지 않음 */
const DISC_TTL_MS = 3 * 60 * 60_000;
const DISC_FORCE_TTL_MS = 10 * 60_000;
const DISC_LOCK_MS = 70_000;
/** 라우트 maxDuration(60초) 안에서 끝내기 위한 마감 */
const DISC_DEADLINE_MS = 45_000;

interface StoredDisclosure {
  rcept_no: string;
  rcept_dt: string;
  report_nm: string;
  flr_nm: string;
  stock_code: string;
}

interface StoredValue {
  items?: StoredDisclosure[];
  covered?: number;
  total?: number;
  /** 받을 때의 고성장주 종목코드 (월 배치로 목록이 바뀌었는지 보기용) */
  codes?: string[];
}

function ymdKst(at: number): string {
  return new Date(at + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, "");
}

/** 고성장주마다 list.json 1번 (공용 제한기: 동시성 2·250ms, 차단 신호면 1시간 쉼) */
async function collectGrowthDisclosures(key: string, codes: string[]): Promise<{ value: StoredValue; notices: string[] }> {
  const notices: string[] = [];
  const corp = await getCorpCodes(codes);
  const limiter = radarDartLimiter();
  const deadline = Date.now() + DISC_DEADLINE_MS;
  const end = ymdKst(Date.now());
  const bgn = ymdKst(Date.now() - (GROWTH_DISC_DAYS - 1) * 86_400_000);
  const items: StoredDisclosure[] = [];
  let covered = 0;
  let late = 0;
  let tripped: string | null = null;

  await Promise.all(
    codes.map(async (code) => {
      const corpCode = corp.get(code);
      if (!corpCode) return;
      if (tripped || Date.now() > deadline) {
        late++;
        return;
      }
      try {
        const json = await dartLimitedJson(limiter, key, "list.json", {
          corp_code: corpCode,
          bgn_de: bgn,
          end_de: end,
          page_no: "1",
          page_count: "100",
        });
        covered++;
        for (const d of (json.list ?? []) as Record<string, unknown>[]) {
          const rcept = String(d.rcept_no ?? "");
          if (!/^\d{14}$/.test(rcept) || !d.report_nm) continue;
          const dt = String(d.rcept_dt ?? "");
          items.push({
            rcept_no: rcept,
            rcept_dt: /^\d{8}$/.test(dt) ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6)}` : dt,
            report_nm: String(d.report_nm).replace(/\s+/g, " ").trim(),
            flr_nm: String(d.flr_nm ?? "").trim(),
            stock_code: code,
          });
        }
      } catch (err) {
        if (err instanceof DartCircuitOpenError) tripped = err.reason;
        else if (!(err instanceof UpstreamError)) console.error("[radar] 고성장주 공시", code, err);
      }
    }),
  );

  if (tripped) {
    await restDartBreaker(tripped);
    notices.push("Open DART 요청이 많아 잠시 쉬어요. 받은 회사의 공시만 보여드려요.");
  }
  const missing = codes.length - corp.size;
  if (missing > 0) notices.push(`DART 고유번호가 없는 ${missing}곳은 빠졌어요.`);
  if (late > 0) notices.push(`시간 안에 ${late}곳을 다 받지 못했어요. 잠시 뒤 새로고침하면 채워져요.`);
  items.sort((a, b) => b.rcept_no.localeCompare(a.rcept_no));
  return { value: { items, covered, total: codes.length, codes: [...codes].sort() }, notices };
}

async function refreshGrowthDisclosures(codes: string[]): Promise<{ notices: string[]; busy: boolean }> {
  const key = dartApiKey();
  if (!key) return { notices: ["Open DART 키(OPENDART_API_KEY)가 설정되지 않아 공시를 받을 수 없어요."], busy: false };
  const blocked = await breakerActive();
  if (blocked) return { notices: [blocked], busy: false };
  const locked = await tryLockMeta(DISC_KEY, DISC_LOCK_MS);
  if (!locked) return { notices: ["다른 화면에서 공시를 받는 중이에요. 잠시 뒤 새로고침하면 함께 보여요."], busy: true };
  try {
    const { value, notices } = await collectGrowthDisclosures(key, codes);
    // 하나도 못 받았으면 예전 목록은 그대로 두되, 시각은 바꿔 실패한 요청이 계속 몰리지 않게 함
    if ((value.covered ?? 0) > 0) await saveMeta(DISC_KEY, value as Record<string, unknown>, { touch: true });
    else {
      await saveMeta(DISC_KEY, locked.value, { touch: true });
      notices.push("Open DART 에서 공시 목록을 받지 못해 저장된 목록만 보여드려요.");
    }
    return { notices, busy: false };
  } catch (err) {
    await saveMeta(DISC_KEY, locked.value, { touch: false });
    throw err;
  }
}

/** GET /api/radar/growth/disclosures 본체 */
export async function getGrowthDisclosures(force = false): Promise<GrowthDisclosuresResponse> {
  const growth = await getHighGrowth();
  const stocks = new Map(growth.items.map((i) => [i.stock.stock_code, i.stock]));
  const codes = [...stocks.keys()];
  const notices: string[] = [];
  let busy = false;

  const meta = await getMeta(DISC_KEY);
  const age = meta ? Date.now() - new Date(meta.updated_at).getTime() : Infinity;
  // 고성장주 목록이 바뀌었으면(월 배치 뒤) 바로 다시 받음
  const listChanged = ((meta?.value as StoredValue | undefined)?.codes ?? []).join(",") !== [...codes].sort().join(",");
  if (codes.length && (age >= (force || listChanged ? DISC_FORCE_TTL_MS : DISC_TTL_MS))) {
    const r = await refreshGrowthDisclosures(codes);
    notices.push(...r.notices);
    busy = r.busy;
  }

  const after = await getMeta(DISC_KEY);
  const value = (after?.value ?? {}) as StoredValue;
  const stored = (value.items ?? []).filter((i) => stocks.has(i.stock_code));
  const radarRows = new Map((await listItemsByRceptNos(stored.map((i) => i.rcept_no))).map((r) => [r.rcept_no, r]));

  const items: GrowthDisclosureItem[] = stored.map((i) => {
    const stock = stocks.get(i.stock_code)!;
    const row = radarRows.get(i.rcept_no);
    const dart = row ? toDartItem(row, stock) : null;
    return {
      rcept_no: i.rcept_no,
      rcept_dt: i.rcept_dt,
      report_nm: i.report_nm,
      flr_nm: i.flr_nm,
      url: dartViewerUrl(i.rcept_no),
      stock,
      kind: dart ? "NOTABLE" : classifyGrowthDisclosure(i.report_nm, i.stock_code),
      radar: dart ? { tags: dart.tags, headline: dart.headline, summary: dart.summary, impact: dart.impact, ai_generated: dart.ai_generated } : null,
    };
  });

  return {
    days: GROWTH_DISC_DAYS,
    items,
    covered: value.covered ?? 0,
    total: codes.length,
    synced_at: after && new Date(after.updated_at).getTime() > 0 ? new Date(after.updated_at).toISOString() : null,
    busy,
    notices: [...growth.notices, ...notices],
    source: getSupabaseServer() ? "supabase" : "memory",
  };
}

/** 아침 배치용: 고성장주 최근 공시 미리 받아 두기 (실패해도 던지지 않음) */
export async function syncGrowthDisclosures(): Promise<string> {
  try {
    const growth = await getHighGrowth();
    const codes = growth.items.map((i) => i.stock.stock_code);
    if (!codes.length) return "고성장주 목록이 비어 있어 건너뛰었어요.";
    const r = await refreshGrowthDisclosures(codes);
    const v = ((await getMeta(DISC_KEY))?.value ?? {}) as StoredValue;
    return `고성장주 ${v.covered ?? 0}/${codes.length}곳, 최근 ${GROWTH_DISC_DAYS}일 공시 ${v.items?.length ?? 0}건${r.notices.length ? ` (안내: ${r.notices.join(" / ")})` : ""}`;
  } catch (err) {
    return `고성장주 공시 받기 실패: ${err instanceof Error ? err.message : String(err)}`;
  }
}
