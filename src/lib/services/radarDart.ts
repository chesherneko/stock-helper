import "server-only";
import type { RadarDartItem, RadarDartResponse, RadarDay, RadarImpact, StockSearchItem } from "@/types";
import { dartApiKey, geminiApiKeys } from "@/lib/adapters/env";
import { dartViewerUrl } from "@/lib/adapters/dartCommon";
import {
  DartCircuitOpenError,
  type DartRateLimiter,
  dartLimitedDocument,
  dartLimitedJson,
  radarDartLimiter,
} from "@/lib/adapters/dartRateLimiter";
import { explainRadarDisclosures } from "@/lib/adapters/gemini";
import { UpstreamError } from "@/lib/adapters/upstream";
import {
  type DartListRow,
  type JudgeInput,
  type JudgeResult,
  buildChips,
  buildHeadline,
  codeSummary,
  defaultImpact,
  extractDocumentText,
  isRadarCandidate,
  judgeDisclosure,
  radarFacts,
} from "@/lib/analysis/dartRadarRules";
import { kstDate } from "@/lib/briefing/kst";
import {
  type PendingEntry,
  type RadarItemRow,
  type ScanRow,
  getMeta,
  getScan,
  listItems,
  pruneRadar,
  saveItemAi,
  saveMeta,
  saveScan,
  tryLockScan,
  upsertItems,
} from "@/lib/repo/radar";
import { getStocksByCodes } from "@/lib/repo/stocks";
import { getSupabaseServer } from "@/lib/supabase/server";

/**
 * [공시·테마 레이더] DART 공시 증분 스캐너 (SPEC_RADAR 0장·4.1).
 *
 * 한 번의 요청에서 하는 일
 *  1) 락(dart_radar_scans.scanning_until) 얻기 — 못 얻으면 DB 결과만 돌려줌 (여러 기기가 동시에 눌러도 수집은 1곳만)
 *  2) list.json: 주요사항보고(B)·거래소공시(I) 를 최신순 1페이지부터, 지난번 커서(last_rcept_no) 를 만나면 멈춤
 *     → 제목 규칙으로 고른 코스피·코스닥 후보를 pending_queue 에 쌓음
 *  3) pending_queue 에서 이번 요청 예산(최대 15건·20초)만큼만 document.xml 을 받아 코드 규칙으로 판정
 *  4) 커서·대기열·결과를 DB 에 먼저 저장(중간 커밋)하고, 남은 시간이 있으면 새로 걸린 공시만 Gemini 1번 묶음 해설
 * 모든 DART 요청은 dartRateLimiter(동시성 2, 250ms)를 거치고, 차단 신호(020·429·403)가 오면 즉시 멈춘 뒤 1시간 쉽니다.
 */

/** 오늘 공시: 마지막 확인 뒤 이 시간 안에는 DB 결과만 */
export const TODAY_COOLDOWN_MS = 3 * 60_000;
/** 한 요청에서 받을 공시 원문 최대 수 · 시간 예산 */
export const DOCS_PER_REQUEST = 15;
export const DOC_BUDGET_MS = 20_000;
/** 라우트 maxDuration(60초) 안에서 끝내기 위한 전체 마감 */
const REQUEST_DEADLINE_MS = 50_000;
const LOCK_MS = 70_000;
/** list.json 종류별 최대 페이지 (100건 × 30 = 3,000건) */
const MAX_LIST_PAGES = 30;
/** 주요사항보고(유상증자·자사주) · 거래소공시(공급계약·자율공시·투자판단·소각) */
const LIST_TYPES = ["B", "I"] as const;
const MAX_DOC_ATTEMPTS = 3;
/** 차단 신호 뒤 DART 를 다시 부르지 않는 시간 */
const BREAKER_REST_MS = 60 * 60_000;
const RETAIN_DAYS = 7;
const AI_MIN_REMAINING_MS = 12_000;
/** AI 해설은 한 번에 최대 20건씩 묶어서 */
const AI_BATCH = 20;
/** 대기열을 다 훑은 뒤에만 AI 를 부르고, 같은 날짜는 3분에 한 번 (해설 없는 공시가 20건 넘게 쌓이면 바로) */
const AI_MIN_GAP_MS = 3 * 60_000;
/** 한 요청에서 AI 묶음을 최대 몇 번까지 (20건 × 2 = 40건, 남은 건 화면이 잠시 뒤 다시 물어볼 때) */
const AI_MAX_BATCHES_PER_REQUEST = 2;
/** AI 가 해설을 못 돌려준 횟수 (서버 메모리). 계속 실패하는 공시가 묶음 앞자리를 차지하지 않게 뒤로 미룸 */
const aiMisses = new Map<string, number>();

// ─────────────────────────────────────────────────────────────
// 날짜 (KST, YYYYMMDD)
// ─────────────────────────────────────────────────────────────

export function kstYmd(at: Date = new Date()): string {
  return kstDate(at).replace(/-/g, "");
}

function shiftYmd(ymd: string, days: number): string {
  const d = new Date(Date.UTC(+ymd.slice(0, 4), +ymd.slice(4, 6) - 1, +ymd.slice(6, 8) + days));
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

/** 바로 앞 평일 (공휴일은 모르므로 공시가 0건이면 서비스가 하루 더 거슬러 감) */
export function prevWeekday(ymd: string): string {
  let d = shiftYmd(ymd, -1);
  for (;;) {
    const wd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8))).getUTCDay();
    if (wd !== 0 && wd !== 6) return d;
    d = shiftYmd(d, -1);
  }
}

const dashed = (ymd: string) => `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;

// ─────────────────────────────────────────────────────────────
// 스캔 엔진
// ─────────────────────────────────────────────────────────────

interface RawListItem {
  rcept_no?: string;
  corp_code?: string;
  corp_name?: string;
  stock_code?: string;
  corp_cls?: string;
  report_nm?: string;
  rcept_dt?: string;
}

export interface ScanBudget {
  maxDocs: number;
  docBudgetMs: number;
  /** 이 시각(ms)까지 모든 일을 끝냄 */
  deadline: number;
  /** false 면 이번에는 목록을 다시 훑지 않고 대기열만 처리 */
  relist: boolean;
}

export interface ScanOutcome {
  scan: ScanRow;
  newItems: RadarItemRow[];
  notices: string[];
  tripped: boolean;
}

/** list.json 을 종류별로 최신순으로 읽다가 커서(lastRceptNo) 이하를 만나면 멈춤 */
async function collectList(
  limiter: DartRateLimiter,
  key: string,
  date: string,
  lastRceptNo: string | null,
  deadline: number,
): Promise<{ rows: DartListRow[]; maxSeen: string | null; complete: boolean; notice: string | null }> {
  const rows: DartListRow[] = [];
  let maxSeen: string | null = null;
  let complete = true;
  let notice: string | null = null;
  for (const ty of LIST_TYPES) {
    let page = 1;
    let reachedCursor = false;
    while (!reachedCursor) {
      if (Date.now() > deadline - 15_000) {
        complete = false;
        notice = "공시 목록이 많아 다음 새로고침 때 이어서 훑을게요.";
        break;
      }
      const json = await dartLimitedJson(limiter, key, "list.json", {
        bgn_de: date,
        end_de: date,
        pblntf_ty: ty,
        sort: "date",
        sort_mth: "desc",
        page_no: String(page),
        page_count: "100",
      });
      const list = (json.list ?? []) as RawListItem[];
      for (const r of list) {
        const rcept = String(r.rcept_no ?? "");
        if (!/^\d{14}$/.test(rcept)) continue;
        if (lastRceptNo && rcept <= lastRceptNo) {
          reachedCursor = true;
          break;
        }
        if (!maxSeen || rcept > maxSeen) maxSeen = rcept;
        if (r.corp_cls !== "Y" && r.corp_cls !== "K") continue;
        rows.push({
          rcept_no: rcept,
          corp_code: String(r.corp_code ?? ""),
          corp_name: String(r.corp_name ?? "").trim(),
          stock_code: String(r.stock_code ?? "").trim().toUpperCase(),
          corp_cls: r.corp_cls,
          report_nm: String(r.report_nm ?? "").replace(/\s+/g, " ").trim(),
          rcept_dt: String(r.rcept_dt ?? date),
        });
      }
      const totalPage = Number(json.total_page ?? 1);
      if (json.status === "013" || !list.length || page >= totalPage) break;
      if (page >= MAX_LIST_PAGES) {
        complete = false;
        notice = "공시가 아주 많아 일부만 훑었어요.";
        break;
      }
      page++;
    }
    if (!complete) break;
  }
  return { rows, maxSeen, complete, notice };
}

function toItemRow(p: PendingEntry, date: string, judged: ReturnType<typeof judgeDisclosure>): RadarItemRow {
  return {
    rcept_no: p.rcept_no,
    target_date: date,
    rcept_dt: p.rcept_dt,
    corp_code: p.corp_code,
    stock_code: p.stock_code,
    stock_name: p.corp_name,
    corp_cls: p.corp_cls,
    report_nm: p.report_nm,
    tags: judged.tags,
    extracted_meta: { ...judged.meta, found_at: p.found_at },
    ai_summary: null,
    ai_impact: null,
    created_at: new Date().toISOString(),
  };
}

// ─────────────────────────────────────────────────────────────
// 자사주 비율: 본문에 발행주식총수가 없으면 정기보고서의 주식 총수로 계산
// ─────────────────────────────────────────────────────────────

const gShares = globalThis as unknown as { __radarTotalShares?: Map<string, { at: number; v: number | null }> };
const SHARES_TTL_MS = 12 * 60 * 60_000;

/** 최근 정기보고서(3분기 → 반기 → 1분기 → 지난해 사업보고서)의 보통주 발행주식 총수. 못 찾으면 null */
export async function fetchTotalShares(limiter: DartRateLimiter, key: string, corpCode: string, now = new Date()): Promise<number | null> {
  const cache = (gShares.__radarTotalShares ??= new Map());
  const hit = cache.get(corpCode);
  if (hit && Date.now() - hit.at < SHARES_TTL_MS) return hit.v;
  const year = Number(kstYmd(now).slice(0, 4));
  const tries: [number, string][] = [
    [year, "11014"],
    [year, "11012"],
    [year, "11013"],
    [year - 1, "11011"],
  ];
  let found: number | null = null;
  for (const [y, code] of tries) {
    const json = await dartLimitedJson(limiter, key, "stockTotqySttus.json", { corp_code: corpCode, bsns_year: String(y), reprt_code: code });
    const list = (json.list ?? []) as Record<string, unknown>[];
    if (!list.length) continue;
    const pick = list.find((r) => /보통/.test(String(r.se ?? ""))) ?? list.find((r) => /합계/.test(String(r.se ?? "")));
    const v = Number(String(pick?.istc_totqy ?? "").replace(/,/g, ""));
    if (Number.isFinite(v) && v > 0) {
      found = v;
      break;
    }
  }
  cache.set(corpCode, { at: Date.now(), v: found });
  return found;
}

/**
 * 판정 + (자사주인데 금액 기준은 못 넘었고 본문에 발행주식총수가 없어 비율을 못 구했으면) 주식 총수를 받아 한 번 더.
 * 주식 총수 조회가 실패해도 첫 판정을 그대로 돌려줌 (차단 신호는 위로 던짐).
 */
async function judgeWithShares(limiter: DartRateLimiter, key: string, corpCode: string, input: JudgeInput): Promise<JudgeResult> {
  const first = judgeDisclosure(input);
  const needShares =
    first.meta.buybackType !== null && !first.tags.includes("BIG_BUYBACK") && first.meta.sharesRatioPct === null && (first.buybackShares ?? 0) > 0;
  if (!needShares || !/^\d{8}$/.test(corpCode)) return first;
  try {
    const total = await fetchTotalShares(limiter, key, corpCode);
    return total ? judgeDisclosure({ ...input, totalShares: total }) : first;
  } catch (err) {
    if (err instanceof DartCircuitOpenError) throw err;
    return first;
  }
}

// ─────────────────────────────────────────────────────────────
// 판정 규칙 버전: 규칙을 고치면 올려서, 이미 훑은 날짜도 처음부터 다시 판정
// ─────────────────────────────────────────────────────────────

/** 2: 원문 줄바꿈 때문에 금액·비율을 못 읽던 문제 수정, 자사주 비율에 정기보고서 주식 총수 사용 */
export const RADAR_RULES_VERSION = 3;

async function rulesVersionOf(date: string): Promise<number | null> {
  const v = (await getMeta("radar_rules"))?.value?.[date];
  return typeof v === "number" ? v : null;
}

async function markRulesVersion(date: string): Promise<void> {
  const prev = ((await getMeta("radar_rules"))?.value ?? {}) as Record<string, number>;
  const keep = Object.fromEntries(Object.entries(prev).filter(([d]) => d >= shiftYmd(date, -RETAIN_DAYS)));
  await saveMeta("radar_rules", { ...keep, [date]: RADAR_RULES_VERSION }, { touch: true });
}

/** 락을 잡고, 예전 규칙으로 훑은 날짜면 커서·대기열을 비워 처음부터 다시 훑게 함 (결과는 같은 접수번호로 덮어씀) */
async function lockScanCurrent(date: string): Promise<ScanRow | null> {
  const locked = await tryLockScan(date, LOCK_MS);
  if (!locked) return null;
  if ((await rulesVersionOf(date)) === RADAR_RULES_VERSION) return locked;
  const started = locked.listed_complete || !!locked.last_rcept_no || locked.done_rcept_nos.length > 0 || locked.pending_queue.length > 0;
  await markRulesVersion(date);
  if (!started) return locked;
  return {
    ...locked,
    last_rcept_no: null,
    pending_queue: [],
    done_rcept_nos: [],
    listed_complete: false,
    scanned_count: 0,
    matched_count: 0,
  };
}

/**
 * 락을 쥔 상태에서 1회 스캔. 커서·대기열·결과를 저장하고 락을 풉니다 (AI 해설은 호출 측에서).
 */
export async function runScan(locked: ScanRow, key: string, budget: ScanBudget, limiter = radarDartLimiter()): Promise<ScanOutcome> {
  const date = locked.target_date;
  const notices: string[] = [];
  let scan: ScanRow = { ...locked };
  let tripped = false;
  const newItems: RadarItemRow[] = [];
  let listedNow = false;

  try {
    // ① 목록 훑기
    if (budget.relist) {
      try {
        const cursorRceptNo = scan.listed_complete ? scan.last_rcept_no : null;
        const res = await collectList(limiter, key, date, cursorRceptNo, budget.deadline);
        const known = new Set([...scan.done_rcept_nos, ...scan.pending_queue.map((p) => p.rcept_no)]);
        const now = new Date().toISOString();
        const fresh = res.rows.filter((r) => !known.has(r.rcept_no));
        const candidates = fresh.filter(isRadarCandidate).map<PendingEntry>((r) => ({ ...r, attempts: 0, found_at: now }));
        scan = {
          ...scan,
          pending_queue: [...scan.pending_queue, ...candidates],
          // 커서 없이 처음부터 다시 훑은 경우(목록을 끝까지 못 본 적이 있음)는 이번에 본 건수가 전체
          scanned_count: cursorRceptNo ? scan.scanned_count + res.rows.length : Math.max(scan.scanned_count, res.rows.length),
        };
        if (res.complete) {
          scan.listed_complete = true;
          if (res.maxSeen && (!scan.last_rcept_no || res.maxSeen > scan.last_rcept_no)) scan.last_rcept_no = res.maxSeen;
        }
        if (res.notice) notices.push(res.notice);
        listedNow = true;
      } catch (err) {
        if (err instanceof DartCircuitOpenError) throw err;
        notices.push(err instanceof UpstreamError ? err.message : "공시 목록을 받지 못했어요.");
        if (!(err instanceof UpstreamError)) console.error("[radar] list.json", err);
      }
      // 중간 커밋 (뒤에서 시간이 끊겨도 목록 진행분은 남김)
      scan = await saveScan(scan, { release: false, touch: false });
    }

    // ② 대기열에서 원문 판정 (최신 접수번호부터, 동시성 2 는 제한기가 지킴)
    const queue = [...scan.pending_queue].sort((a, b) => b.rcept_no.localeCompare(a.rcept_no));
    const take = queue.slice(0, budget.maxDocs);
    const docDeadline = Math.min(Date.now() + budget.docBudgetMs, budget.deadline - 8_000);
    const done = new Set(scan.done_rcept_nos);
    const retry = new Map<string, PendingEntry>();
    let cursor = 0;
    const worker = async () => {
      while (cursor < take.length && !tripped) {
        if (Date.now() > docDeadline) return;
        const p = take[cursor++];
        try {
          const zip = await dartLimitedDocument(limiter, key, p.rcept_no);
          if (!zip) {
            // 원문이 아직 준비되지 않음: 몇 번 더 기다려 봄
            if (p.attempts + 1 >= MAX_DOC_ATTEMPTS) done.add(p.rcept_no);
            else retry.set(p.rcept_no, { ...p, attempts: p.attempts + 1 });
            continue;
          }
          const judged = await judgeWithShares(limiter, key, p.corp_code, {
            report_nm: p.report_nm,
            stock_name: p.corp_name,
            text: extractDocumentText(zip),
          });
          if (judged.tags.length) newItems.push(toItemRow(p, date, judged));
          done.add(p.rcept_no);
        } catch (err) {
          if (err instanceof DartCircuitOpenError) {
            tripped = true;
            return;
          }
          if (!(err instanceof UpstreamError)) console.error("[radar] document.xml", p.rcept_no, err);
          if (p.attempts + 1 >= MAX_DOC_ATTEMPTS) done.add(p.rcept_no);
          else retry.set(p.rcept_no, { ...p, attempts: p.attempts + 1 });
        }
      }
    };
    await Promise.all([worker(), worker()]);

    scan = {
      ...scan,
      pending_queue: scan.pending_queue
        .filter((p) => !done.has(p.rcept_no))
        .map((p) => retry.get(p.rcept_no) ?? p),
      done_rcept_nos: [...done],
      matched_count: scan.matched_count + newItems.length,
    };
    if (tripped) throw new DartCircuitOpenError("document");
  } catch (err) {
    if (!(err instanceof DartCircuitOpenError)) throw err;
    tripped = true;
    notices.push(err.message);
    await restDartBreaker(err.reason);
  } finally {
    await upsertItems(newItems);
    // 목록을 다시 훑었을 때만 "마지막 동기화" 시각을 바꿈 (대기열만 처리한 경우는 그대로)
    scan = await saveScan(scan, { release: true, touch: listedNow });
  }
  return { scan, newItems, notices, tripped };
}

// ─────────────────────────────────────────────────────────────
// AI 묶음 해설 (대기열을 다 훑은 뒤 해설이 없는 공시를 모아 한 번에, 최대 20건)
// ─────────────────────────────────────────────────────────────

async function fillAi(
  rows: RadarItemRow[],
  budgetMs: number,
  skip: Set<string> = new Set(),
): Promise<{ updated: Map<string, { summary: string; impact: RadarImpact }>; tried: string[]; notice: string | null }> {
  const updated = new Map<string, { summary: string; impact: RadarImpact }>();
  // 해설 없는 공시 중, 이번 요청에서 아직 안 보낸 것부터 · 실패가 적은 것부터
  const targets = rows
    .filter((r) => !r.ai_summary && !skip.has(r.rcept_no))
    .sort((a, b) => (aiMisses.get(a.rcept_no) ?? 0) - (aiMisses.get(b.rcept_no) ?? 0))
    .slice(0, AI_BATCH);
  const tried = targets.map((r) => r.rcept_no);
  if (!targets.length || geminiApiKeys().length === 0 || budgetMs < 5_000) return { updated, tried: [], notice: null };
  try {
    const out = await explainRadarDisclosures(
      targets.map((r, i) => ({
        index: i + 1,
        stockName: r.stock_name,
        facts: radarFacts(r.report_nm, r.tags, r.extracted_meta),
      })),
      budgetMs,
    );
    const saves: { rcept_no: string; ai_summary: string; ai_impact: RadarImpact }[] = [];
    targets.forEach((r, i) => {
      const hit = out.get(i + 1);
      if (!hit) {
        aiMisses.set(r.rcept_no, (aiMisses.get(r.rcept_no) ?? 0) + 1);
        return;
      }
      aiMisses.delete(r.rcept_no);
      updated.set(r.rcept_no, hit);
      saves.push({ rcept_no: r.rcept_no, ai_summary: hit.summary, ai_impact: hit.impact });
    });
    await saveItemAi(saves);
    return { updated, tried, notice: null };
  } catch (err) {
    for (const r of targets) aiMisses.set(r.rcept_no, (aiMisses.get(r.rcept_no) ?? 0) + 1);
    return {
      updated,
      tried,
      notice: err instanceof UpstreamError ? `AI 해설을 만들지 못해 기본 설명을 보여드려요. (${err.message})` : "AI 해설을 만들지 못해 기본 설명을 보여드려요.",
    };
  }
}

// ─────────────────────────────────────────────────────────────
// 화면 응답
// ─────────────────────────────────────────────────────────────

function marketOf(corpCls: string): StockSearchItem["market"] {
  return corpCls === "Y" ? "KOSPI" : corpCls === "K" ? "KOSDAQ" : "UNKNOWN";
}

function toDartItem(r: RadarItemRow, stock: StockSearchItem | undefined): RadarDartItem {
  const meta = r.extracted_meta;
  return {
    rcept_no: r.rcept_no,
    rcept_dt: /^\d{8}$/.test(r.rcept_dt) ? dashed(r.rcept_dt) : r.rcept_dt,
    found_at: meta.found_at ?? r.created_at,
    stock: stock ?? { stock_code: r.stock_code, stock_name: r.stock_name, market: marketOf(r.corp_cls), custom_sector: "기타" },
    report_nm: r.report_nm,
    headline: buildHeadline(r.report_nm, meta),
    tags: r.tags,
    meta: { ...meta, partners: meta.partners ?? [] },
    chips: buildChips({ ...meta, partners: meta.partners ?? [] }),
    summary: r.ai_summary ?? codeSummary(r.tags, meta),
    impact: r.ai_impact ?? defaultImpact(r.tags),
    ai_generated: !!r.ai_summary,
    url: dartViewerUrl(r.rcept_no),
  };
}

async function buildResponse(day: RadarDay, scan: ScanRow | null, date: string, rows: RadarItemRow[], busy: boolean, notices: string[]): Promise<RadarDartResponse> {
  const stocks = await getStocksByCodes(rows.map((r) => r.stock_code));
  return {
    day,
    target_date: dashed(date),
    items: rows.sort((a, b) => b.rcept_no.localeCompare(a.rcept_no)).map((r) => toDartItem(r, stocks.get(r.stock_code))),
    pending_count: scan?.pending_queue.length ?? 0,
    scanned_count: scan?.scanned_count ?? 0,
    synced_at: scan && (scan.listed_complete || scan.last_rcept_no) ? scan.updated_at : null,
    busy,
    notices: [...new Set(notices)],
    source: getSupabaseServer() ? "supabase" : "memory",
  };
}

/**
 * 그날 목록을 그날이 끝나기 전에만 훑었는지 (KST 자정 전).
 * 전일 공시는 "오늘" 화면에서 이미 훑은 같은 날짜 기록을 그대로 이어 쓰므로,
 * 하루가 끝난 뒤 한 번만 커서 뒤(늦은 오후·저녁 공시)를 더 훑으면 됩니다.
 */
export function listedBeforeDayEnd(scan: ScanRow): boolean {
  const d = scan.target_date;
  const dayEnd = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1) - 9 * 3_600_000;
  return new Date(scan.updated_at).getTime() < dayEnd;
}

/** 이번 요청에서 DART 를 불러야 하는지 */
function needsScan(day: RadarDay, scan: ScanRow | null, now = Date.now()): boolean {
  if (!scan || !scan.listed_complete || scan.pending_queue.length > 0) return true;
  if (day === "prev") return listedBeforeDayEnd(scan);
  return now - new Date(scan.updated_at).getTime() >= TODAY_COOLDOWN_MS;
}

/** 휴일로 보이는 날(목록을 끝까지 봤는데 코스피·코스닥 공시가 0건)인지 */
const looksLikeHoliday = (scan: ScanRow | null) => !!scan && scan.listed_complete && scan.scanned_count === 0 && scan.pending_queue.length === 0;

/** 차단 신호를 받았을 때 1시간 동안 DART 를 다시 부르지 않도록 DB 에 기록 (모든 서버 인스턴스 공유) */
async function restDartBreaker(reason: string): Promise<void> {
  await saveMeta("dart_breaker", { reason, at: new Date().toISOString() }, {
    touch: true,
    lockedUntil: new Date(Date.now() + BREAKER_REST_MS).toISOString(),
  });
}

async function breakerActive(): Promise<string | null> {
  const m = await getMeta("dart_breaker");
  if (m?.locked_until && new Date(m.locked_until).getTime() > Date.now()) {
    const t = new Date(m.locked_until);
    const hhmm = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false }).format(t);
    return `Open DART 요청이 많아 잠시 쉬는 중이에요. ${hhmm} 뒤에 새 공시를 다시 확인해요. 지금은 저장된 결과만 보여드려요.`;
  }
  return null;
}

/**
 * AI 를 지금 부를지: 그날 공시를 다 훑었고(대기열 0), 해설 없는 공시가 있고,
 * 같은 날짜로 3분 안에 부른 적이 없거나 해설 없는 공시가 한 묶음(20건) 넘게 쌓였을 때만.
 * → 15건씩 이어받는 동안 매번 부르지 않고, 다 모은 뒤 한 번에 보냄.
 */
async function aiDue(date: string, scan: ScanRow | null, rows: RadarItemRow[]): Promise<boolean> {
  if (!scan || scan.pending_queue.length > 0) return false;
  const waiting = rows.filter((r) => !r.ai_summary).length;
  if (waiting === 0) return false;
  if (waiting >= AI_BATCH) return true;
  const last = (await getMeta("radar_ai"))?.value?.[date];
  return typeof last !== "string" || Date.now() - new Date(last).getTime() >= AI_MIN_GAP_MS;
}

/** 때가 되었으면 AI 묶음 해설을 붙여 rows 를 고쳐 씀. 실패 안내 문장을 돌려줌 */
async function maybeFillAi(date: string, scan: ScanRow | null, rows: RadarItemRow[], deadline: number): Promise<string | null> {
  if (deadline - Date.now() <= AI_MIN_REMAINING_MS || !(await aiDue(date, scan, rows))) return null;
  await markAiRun(date);
  // 시간이 남는 동안 20건씩 이어서 (한 번 보낸 공시는 이번 요청에서 다시 안 보냄)
  const sent = new Set<string>();
  let notice: string | null = null;
  for (let i = 0; i < AI_MAX_BATCHES_PER_REQUEST; i++) {
    const remaining = deadline - Date.now();
    if (remaining <= AI_MIN_REMAINING_MS) break;
    const ai = await fillAi(rows, Math.min(15_000, remaining - 5_000), sent);
    if (!ai.tried.length) break;
    ai.tried.forEach((n) => sent.add(n));
    for (const r of rows) {
      const hit = ai.updated.get(r.rcept_no);
      if (hit) Object.assign(r, { ai_summary: hit.summary, ai_impact: hit.impact });
    }
    notice = ai.notice;
    if (notice) break;
  }
  return notice;
}

async function markAiRun(date: string): Promise<void> {
  const prev = ((await getMeta("radar_ai"))?.value ?? {}) as Record<string, string>;
  // 최근 7일치만 남김
  const keep = Object.fromEntries(Object.entries(prev).filter(([d]) => d >= shiftYmd(date, -RETAIN_DAYS)));
  await saveMeta("radar_ai", { ...keep, [date]: new Date().toISOString() }, { touch: true });
}

/**
 * GET /api/radar/dart 본체. day=today 는 3분 쿨다운 증분, prev 는 직전 평일 전수(아침 배치가 미리 채워 둠).
 */
export async function getDartRadar(day: RadarDay, opts: { now?: Date } = {}): Promise<RadarDartResponse> {
  const started = Date.now();
  const deadline = started + REQUEST_DEADLINE_MS;
  const today = kstYmd(opts.now);
  let date = day === "today" ? today : prevWeekday(today);
  const notices: string[] = [];

  // 전일: 휴일이면 하루씩 더 거슬러 감 (최대 4일)
  let scan = await getScan(date);
  if (day === "prev") {
    for (let i = 0; i < 4 && looksLikeHoliday(scan); i++) {
      date = prevWeekday(date);
      scan = await getScan(date);
    }
  }

  const key = dartApiKey();
  if (!key) {
    notices.push("Open DART 키(OPENDART_API_KEY)가 설정되지 않아 새 공시를 확인할 수 없어요.");
    return buildResponse(day, scan, date, await listItems(date), false, notices);
  }
  // 예전 판정 규칙으로 훑은 날짜는 다시 훑어야 함
  const stale = !!scan && (await rulesVersionOf(date)) !== RADAR_RULES_VERSION;
  if (!stale && !needsScan(day, scan)) {
    // DART 는 부르지 않지만, 다 훑고 나서 미뤄 둔 AI 해설이 있으면 이때 묶어서
    const rows = await listItems(date);
    await maybeFillAi(date, scan, rows, deadline);
    return buildResponse(day, scan, date, rows, false, notices);
  }

  const blocked = await breakerActive();
  if (blocked) {
    notices.push(blocked);
    return buildResponse(day, scan, date, await listItems(date), false, notices);
  }

  let newItems: RadarItemRow[] = [];
  for (let hop = 0; hop < 3; hop++) {
    const locked = await lockScanCurrent(date);
    if (!locked) {
      notices.push("다른 화면에서 공시를 불러오는 중이에요. 잠시 뒤 새로고침하면 함께 보여요.");
      return buildResponse(day, scan, date, await listItems(date), true, notices);
    }
    const relist =
      !locked.listed_complete ||
      (day === "today" ? Date.now() - new Date(locked.updated_at).getTime() >= TODAY_COOLDOWN_MS : listedBeforeDayEnd(locked));
    const out = await runScan(locked, key, { maxDocs: DOCS_PER_REQUEST, docBudgetMs: DOC_BUDGET_MS, deadline, relist });
    scan = out.scan;
    newItems = out.newItems;
    notices.push(...out.notices);
    if (out.tripped) break;
    // 전일인데 공시가 하나도 없으면 휴일로 보고 하루 더 거슬러 감 (시간이 남을 때만)
    if (day === "prev" && looksLikeHoliday(scan) && deadline - Date.now() > 25_000) {
      date = prevWeekday(date);
      scan = await getScan(date);
      if (!needsScan(day, scan)) break;
      continue;
    }
    break;
  }

  if (day === "today" && newItems.length) void pruneRadar(shiftYmd(today, -RETAIN_DAYS)).catch(() => {});

  const rows = await listItems(date);
  const ai = await maybeFillAi(date, scan, rows, deadline);
  if (ai && newItems.length) notices.push(ai);
  return buildResponse(day, scan, date, rows, false, notices);
}

/**
 * 아침 배치용: 직전 평일 공시를 끝까지 훑음 (대기열이 빌 때까지 반복, 시간 예산 안에서).
 * 실패해도 던지지 않고 요약 문장만 돌려줍니다.
 */
export async function syncPrevDayDart(totalBudgetMs = 4 * 60_000): Promise<string> {
  const key = dartApiKey();
  if (!key) return "OPENDART_API_KEY 가 없어 전일 공시 스캔을 건너뛰었어요.";
  const blocked = await breakerActive();
  if (blocked) return blocked;
  const end = Date.now() + totalBudgetMs;
  let date = prevWeekday(kstYmd());
  let matched = 0;
  let rounds = 0;
  for (let holidayHops = 0; holidayHops < 4; ) {
    if (Date.now() > end - 30_000) break;
    const locked = await lockScanCurrent(date);
    if (!locked) return `다른 곳에서 ${dashed(date)} 공시를 스캔하는 중이라 건너뛰었어요.`;
    const out = await runScan(locked, key, {
      maxDocs: 40,
      docBudgetMs: 45_000,
      deadline: Math.min(end, Date.now() + 55_000),
      relist: !locked.listed_complete || listedBeforeDayEnd(locked),
    });
    rounds++;
    matched += out.newItems.length;
    if (out.tripped) return `차단 신호가 와서 멈췄어요 (${dashed(date)}, 새로 걸린 공시 ${matched}건).`;
    if (looksLikeHoliday(out.scan)) {
      date = prevWeekday(date);
      holidayHops++;
      continue;
    }
    if (out.scan.listed_complete && out.scan.pending_queue.length === 0) {
      // 다 훑은 뒤 해설 없는 공시를 20건씩 묶어 한 번에 (보통 1~2번)
      let rows = await listItems(date);
      const sent = new Set<string>();
      for (let i = 0; i < 6 && rows.some((r) => !r.ai_summary && !sent.has(r.rcept_no)); i++) {
        const ai = await fillAi(rows, 30_000, sent);
        ai.tried.forEach((n) => sent.add(n));
        if (ai.notice) break;
        rows = rows.map((r) => (ai.updated.has(r.rcept_no) ? { ...r, ai_summary: ai.updated.get(r.rcept_no)!.summary } : r));
      }
      await markAiRun(date);
      return `${dashed(date)} 공시 ${out.scan.scanned_count}건 훑음, 레이더에 걸린 공시 ${rows.length}건 (이번에 새로 ${matched}건, ${rounds}회).`;
    }
  }
  return `${dashed(date)} 공시 스캔이 시간 안에 끝나지 않아 다음에 이어서 해요 (새로 ${matched}건).`;
}
