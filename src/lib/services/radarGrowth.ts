import "server-only";
import type {
  GrowthDisclosuresResponse,
  HighGrowthItem,
  HighGrowthResponse,
  RadarDartItem,
  RadarExtractedMeta,
  RadarImpact,
  RadarTag,
  StockSearchItem,
} from "@/types";
import { dartApiKey, geminiApiKeys } from "@/lib/adapters/env";
import { DartCircuitOpenError, dartLimitedDocument, dartLimitedJson, radarDartLimiter } from "@/lib/adapters/dartRateLimiter";
import { explainRadarDisclosures } from "@/lib/adapters/gemini";
import { UpstreamError } from "@/lib/adapters/upstream";
import { extractDocumentText, isRadarCandidate, radarFacts } from "@/lib/analysis/dartRadarRules";
import { getMeta, listGrowth, listItemsByRceptNos, saveMeta, tryLockMeta, type GrowthRow, type RadarItemRow } from "@/lib/repo/radar";
import { getCorpCodes } from "@/lib/repo/stocks";
import { RADAR_RULES_VERSION, breakerActive, judgeWithShares, restDartBreaker, toDartItem } from "@/lib/services/radarDart";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [공시·테마 레이더] 3년 고성장주 (SPEC_RADAR 4.3) — 목록은 high_growth_stocks 조회만 (외부 API 호출 0회).
 * 눈여겨볼 공시(DART 공시 레이더 [3년 고성장주] 칩)는 고성장주마다 DART list.json 1번 + 새 후보만 원문 판정 (3시간 저장, 아침 배치가 미리 받음).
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
// 3년 고성장주 → 눈여겨볼 공시 (DART 공시 레이더의 [3년 고성장주] 칩)
// ─────────────────────────────────────────────────────────────

const DISC_KEY = "growth_disclosures";
export const GROWTH_DISC_DAYS = 30;
/** 저장해 둔 결과를 그대로 쓰는 시간. [새로고침]은 10분 안이면 다시 받지 않음 */
const DISC_TTL_MS = 3 * 60 * 60_000;
const DISC_FORCE_TTL_MS = 10 * 60_000;
const DISC_LOCK_MS = 70_000;
/** 라우트 maxDuration(60초) 안에서 끝내기 위한 마감 */
const DISC_DEADLINE_MS = 48_000;
/** 한 번에 원문을 확인할 최대 건수 (남으면 다음 갱신 때) */
const DISC_MAX_DOCS = 20;
const DISC_AI_BATCH = 20;

interface StoredNotable {
  rcept_no: string;
  rcept_dt: string; // YYYYMMDD
  report_nm: string;
  stock_code: string;
  stock_name: string;
  corp_code: string;
  corp_cls: string;
  /** 원문 판정 결과. 아직 원문을 못 봤으면 null */
  tags: RadarTag[] | null;
  meta: RadarExtractedMeta | null;
  found_at: string;
  ai_summary: string | null;
  ai_impact: RadarImpact | null;
}

interface StoredValue {
  items?: StoredNotable[];
  covered?: number;
  total?: number;
  /** 받을 때의 고성장주 종목코드 (월 배치로 목록이 바뀌었는지 보기용) */
  codes?: string[];
  /** 판정 규칙 버전 (다르면 원문을 다시 판정) */
  rules?: number;
}

function ymdKst(at: number): string {
  return new Date(at + 9 * 3_600_000).toISOString().slice(0, 10).replace(/-/g, "");
}

/**
 * 1) 고성장주마다 list.json 1번 → 제목이 레이더 후보인 공시만 고름
 * 2) 처음 보는 후보만 원문(document.xml)으로 판정 (이미 판정한 건 예전 결과 재사용, 레이더가 본 건 레이더 결과 사용)
 * 3) 모두 고른 뒤 AI 해설이 없는 것만 모아 1번(최대 20건) 묶어 보냄
 * 공용 제한기(동시성 2·250ms)·차단기를 같이 씁니다.
 */
async function collectGrowthNotables(
  key: string,
  growth: HighGrowthItem[],
  prev: StoredValue,
): Promise<{ value: StoredValue; notices: string[] }> {
  const notices: string[] = [];
  const codes = growth.map((g) => g.stock.stock_code);
  const names = new Map(growth.map((g) => [g.stock.stock_code, g.stock.stock_name]));
  const corp = await getCorpCodes(codes);
  const limiter = radarDartLimiter();
  const deadline = Date.now() + DISC_DEADLINE_MS;
  const end = ymdKst(Date.now());
  const bgn = ymdKst(Date.now() - (GROWTH_DISC_DAYS - 1) * 86_400_000);
  const prevBy = new Map(prev.rules === RADAR_RULES_VERSION ? (prev.items ?? []).map((i) => [i.rcept_no, i]) : []);
  const found: StoredNotable[] = [];
  let covered = 0;
  let late = 0;
  let tripped: string | null = null;

  // ① 목록
  await Promise.all(
    codes.map(async (code) => {
      const corpCode = corp.get(code);
      if (!corpCode) return;
      if (tripped || Date.now() > deadline - 20_000) {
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
          const reportNm = String(d.report_nm ?? "").replace(/\s+/g, " ").trim();
          const corpCls = String(d.corp_cls ?? "Y");
          if (!/^\d{14}$/.test(rcept) || !reportNm) continue;
          if (!isRadarCandidate({ corp_cls: corpCls === "K" ? "K" : "Y", stock_code: code, report_nm: reportNm })) continue;
          const old = prevBy.get(rcept);
          found.push(
            old ?? {
              rcept_no: rcept,
              rcept_dt: String(d.rcept_dt ?? end),
              report_nm: reportNm,
              stock_code: code,
              stock_name: names.get(code) ?? String(d.corp_name ?? code),
              corp_code: corpCode,
              corp_cls: corpCls,
              tags: null,
              meta: null,
              found_at: new Date().toISOString(),
              ai_summary: null,
              ai_impact: null,
            },
          );
        }
      } catch (err) {
        if (err instanceof DartCircuitOpenError) tripped = err.reason;
        else if (!(err instanceof UpstreamError)) console.error("[radar] 고성장주 공시 목록", code, err);
      }
    }),
  );

  // ② 레이더가 이미 본 공시는 그 결과를 그대로
  const radarRows = new Map((await listItemsByRceptNos(found.map((f) => f.rcept_no))).map((r) => [r.rcept_no, r]));
  for (const f of found) {
    const r = radarRows.get(f.rcept_no);
    if (!r) continue;
    f.tags = r.tags;
    f.meta = r.extracted_meta;
    if (r.ai_summary) {
      f.ai_summary = r.ai_summary;
      f.ai_impact = r.ai_impact;
    }
  }

  // ③ 처음 보는 후보만 원문 판정
  const todo = found.filter((f) => !f.tags).sort((a, b) => b.rcept_no.localeCompare(a.rcept_no)).slice(0, DISC_MAX_DOCS);
  let cursor = 0;
  const worker = async () => {
    while (cursor < todo.length && !tripped) {
      if (Date.now() > deadline - 18_000) return;
      const f = todo[cursor++];
      try {
        const zip = await dartLimitedDocument(limiter, key, f.rcept_no);
        if (!zip) continue;
        const judged = await judgeWithShares(limiter, key, f.corp_code, {
          report_nm: f.report_nm,
          stock_name: f.stock_name,
          text: extractDocumentText(zip),
        });
        f.tags = judged.tags;
        f.meta = judged.meta;
      } catch (err) {
        if (err instanceof DartCircuitOpenError) tripped = err.reason;
        else if (!(err instanceof UpstreamError)) console.error("[radar] 고성장주 공시 원문", f.rcept_no, err);
      }
    }
  };
  await Promise.all([worker(), worker()]);

  // ④ 다 고른 뒤 AI 해설이 없는 것만 한 번에
  const needAi = found.filter((f) => f.tags && f.meta && !f.ai_summary).slice(0, DISC_AI_BATCH);
  const aiBudget = deadline - Date.now() - 3_000;
  if (needAi.length && geminiApiKeys().length && aiBudget >= 6_000) {
    try {
      const out = await explainRadarDisclosures(
        needAi.map((f, i) => ({ index: i + 1, stockName: f.stock_name, facts: radarFacts(f.report_nm, f.tags!, f.meta!) })),
        Math.min(15_000, aiBudget),
      );
      needAi.forEach((f, i) => {
        const hit = out.get(i + 1);
        if (hit) {
          f.ai_summary = hit.summary;
          f.ai_impact = hit.impact;
        }
      });
    } catch {
      notices.push("AI 해설을 만들지 못해 기본 설명을 보여드려요.");
    }
  }

  if (tripped) {
    await restDartBreaker(tripped);
    notices.push("Open DART 요청이 많아 잠시 쉬어요. 받은 것만 보여드려요.");
  }
  const missing = codes.length - corp.size;
  if (missing > 0) notices.push(`DART 고유번호가 없는 ${missing}곳은 빠졌어요.`);
  if (late > 0) notices.push(`시간 안에 ${late}곳을 다 받지 못했어요. 잠시 뒤 새로고침하면 채워져요.`);
  const unjudged = found.filter((f) => !f.tags).length;
  if (unjudged > 0) notices.push(`원문을 아직 못 본 공시 ${unjudged}건은 다음 새로고침 때 이어서 확인해요.`);
  found.sort((a, b) => b.rcept_no.localeCompare(a.rcept_no));
  return { value: { items: found, covered, total: codes.length, codes: [...codes].sort(), rules: RADAR_RULES_VERSION }, notices };
}

async function refreshGrowthNotables(growth: HighGrowthItem[]): Promise<{ notices: string[]; busy: boolean }> {
  const key = dartApiKey();
  if (!key) return { notices: ["Open DART 키(OPENDART_API_KEY)가 설정되지 않아 공시를 받을 수 없어요."], busy: false };
  const blocked = await breakerActive();
  if (blocked) return { notices: [blocked], busy: false };
  const locked = await tryLockMeta(DISC_KEY, DISC_LOCK_MS);
  if (!locked) return { notices: ["다른 화면에서 공시를 받는 중이에요. 잠시 뒤 새로고침하면 함께 보여요."], busy: true };
  try {
    const { value, notices } = await collectGrowthNotables(key, growth, locked.value as StoredValue);
    if ((value.covered ?? 0) > 0) await saveMeta(DISC_KEY, value as Record<string, unknown>, { touch: true });
    else {
      // 하나도 못 받았으면 예전 결과는 두고, 시각만 바꿔 실패한 요청이 계속 몰리지 않게 함
      await saveMeta(DISC_KEY, locked.value, { touch: true });
      notices.push("Open DART 에서 공시 목록을 받지 못해 저장된 결과만 보여드려요.");
    }
    return { notices, busy: false };
  } catch (err) {
    await saveMeta(DISC_KEY, locked.value, { touch: false });
    throw err;
  }
}

function toNotableItem(f: StoredNotable, stock: StockSearchItem): RadarDartItem {
  const row: RadarItemRow = {
    rcept_no: f.rcept_no,
    target_date: f.rcept_dt,
    rcept_dt: f.rcept_dt,
    corp_code: f.corp_code,
    stock_code: f.stock_code,
    stock_name: f.stock_name,
    corp_cls: f.corp_cls,
    report_nm: f.report_nm,
    tags: f.tags ?? [],
    extracted_meta: { ...(f.meta as RadarExtractedMeta), found_at: f.found_at },
    ai_summary: f.ai_summary,
    ai_impact: f.ai_impact,
    created_at: f.found_at,
  };
  return toDartItem(row, stock);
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
  const prev = (meta?.value ?? {}) as StoredValue;
  // 고성장주 목록이 바뀌었으면(월 배치 뒤) 쿨다운만 지나면 다시 받음
  const listChanged = (prev.codes ?? []).join(",") !== [...codes].sort().join(",") || prev.rules !== RADAR_RULES_VERSION;
  if (codes.length && age >= (force || listChanged ? DISC_FORCE_TTL_MS : DISC_TTL_MS)) {
    const r = await refreshGrowthNotables(growth.items);
    notices.push(...r.notices);
    busy = r.busy;
  }

  const after = await getMeta(DISC_KEY);
  const value = (after?.value ?? {}) as StoredValue;
  const items = (value.items ?? [])
    .filter((f) => stocks.has(f.stock_code) && f.tags && f.meta)
    .map((f) => toNotableItem(f, stocks.get(f.stock_code)!));

  return {
    days: GROWTH_DISC_DAYS,
    items,
    codes,
    synced_at: after && new Date(after.updated_at).getTime() > 0 ? new Date(after.updated_at).toISOString() : null,
    busy,
    notices: [...growth.notices, ...notices],
    source: getSupabaseServer() ? "supabase" : "memory",
  };
}

/** 아침 배치용: 고성장주 눈여겨볼 공시 미리 받아 두기 (실패해도 던지지 않음) */
export async function syncGrowthDisclosures(): Promise<string> {
  try {
    const growth = await getHighGrowth();
    if (!growth.items.length) return "고성장주 목록이 비어 있어 건너뛰었어요.";
    const r = await refreshGrowthNotables(growth.items);
    const v = ((await getMeta(DISC_KEY))?.value ?? {}) as StoredValue;
    return `고성장주 ${v.covered ?? 0}/${growth.items.length}곳, 최근 ${GROWTH_DISC_DAYS}일 눈여겨볼 공시 ${v.items?.length ?? 0}건${r.notices.length ? ` (안내: ${r.notices.join(" / ")})` : ""}`;
  } catch (err) {
    return `고성장주 공시 받기 실패: ${err instanceof Error ? err.message : String(err)}`;
  }
}
