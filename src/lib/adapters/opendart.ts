import "server-only";
import type { DartReportRef, FsDiv } from "@/types";
import type { DartAccountRow, DartReport } from "@/lib/analysis/financialSignal";
import { dartApiKey } from "./env";
import {
  DART_NO_DATA,
  type CorpCodeEntry,
  dartGetJson,
  dartViewerUrl,
  downloadListedCorpCodes,
  requireDartKey,
} from "./dartCommon";

/** [Phase 2] Open DART 어댑터 — 공시 목록, 재무제표(CFS→OFS 폴백), corpCode 즉석 조회 */

export interface DartDisclosure {
  rcept_no: string;
  report_nm: string;
  rcept_dt: string; // YYYY-MM-DD
  flr_nm: string; // 공시 제출인
  url: string;
}

export interface DartFinancialReports {
  fs_div: FsDiv;
  /** 사업보고서(11011) — 보통 1건으로 3개년, 부족하면 직전 연도 보고서 1건 추가 */
  annualReports: DartReport[];
  /** 가장 최근 분기·반기 보고서 1건 (없으면 빈 배열) */
  quarterReports: DartReport[];
  /** 어떤 API 로 받았는지 (상세 All 이 없으면 요약 Single 로 대체) */
  api: "fnlttSinglAcntAll" | "fnlttSinglAcnt";
}

// ─────────────────────────────────────────────────────────────
// 날짜 도우미 (한국 시간 기준)
// ─────────────────────────────────────────────────────────────

function kstNow(now = new Date()): Date {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000);
}

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

function dashed(yyyymmdd: string): string {
  return /^\d{8}$/.test(yyyymmdd) ? `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6)}` : yyyymmdd;
}

// ─────────────────────────────────────────────────────────────
// 공시 목록 (list.json)
// ─────────────────────────────────────────────────────────────

interface RawDisclosure {
  rcept_no?: string;
  report_nm?: string;
  rcept_dt?: string;
  flr_nm?: string;
}

async function listRaw(
  corpCode: string,
  bgn: Date,
  end: Date,
  extra: Record<string, string> = {},
): Promise<DartDisclosure[]> {
  const key = requireDartKey(dartApiKey());
  const json = await dartGetJson(key, "list.json", {
    corp_code: corpCode,
    bgn_de: ymd(bgn),
    end_de: ymd(end),
    page_no: "1",
    page_count: "100",
    ...extra,
  });
  if (json.status === DART_NO_DATA) return [];
  return ((json.list ?? []) as RawDisclosure[])
    .filter((d) => d.rcept_no && d.report_nm)
    .map((d) => ({
      rcept_no: String(d.rcept_no),
      report_nm: String(d.report_nm).replace(/\s+/g, " ").trim(),
      rcept_dt: dashed(String(d.rcept_dt ?? "")),
      flr_nm: String(d.flr_nm ?? ""),
      url: dartViewerUrl(String(d.rcept_no)),
    }));
}

/** 최근 N일 공시 (최신순). 데이터 없음(013)은 빈 배열. */
export async function listRecentDisclosures(corpCode: string, days = 7): Promise<DartDisclosure[]> {
  const end = kstNow();
  const bgn = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
  return listRaw(corpCode, bgn, end);
}

/** 가장 최근 정기보고서(사업·반기·분기) — "DART 원문 바로가기" 버튼용 */
export async function findLatestPeriodicReport(corpCode: string): Promise<DartReportRef | null> {
  const end = kstNow();
  const bgn = new Date(end.getTime() - 460 * 24 * 60 * 60 * 1000);
  const list = await listRaw(corpCode, bgn, end, { pblntf_ty: "A" });
  const hit = list.find((d) => /(사업|반기|분기)보고서/.test(d.report_nm));
  return hit ? { report_nm: hit.report_nm, rcept_no: hit.rcept_no, rcept_dt: hit.rcept_dt, url: hit.url } : null;
}

// ─────────────────────────────────────────────────────────────
// 재무제표 (fnlttSinglAcntAll → 없으면 fnlttSinglAcnt), 연결(CFS) → 개별(OFS) 폴백
// ─────────────────────────────────────────────────────────────

type ReprtCode = DartReport["reprt_code"];

interface RawAccount extends DartAccountRow {
  fs_div?: string;
}

/** 상세(All) 조회: fs_div 지정. 013 이면 null */
async function fetchAll(key: string, corpCode: string, year: number, reprt: ReprtCode, fs: FsDiv): Promise<DartReport | null> {
  const json = await dartGetJson(key, "fnlttSinglAcntAll.json", {
    corp_code: corpCode,
    bsns_year: String(year),
    reprt_code: reprt,
    fs_div: fs,
  });
  const rows = (json.list ?? []) as RawAccount[];
  if (json.status === DART_NO_DATA || rows.length === 0) return null;
  return { bsns_year: year, reprt_code: reprt, rows };
}

/** 요약(Single) 조회: 한 번에 CFS·OFS 가 함께 오므로 원하는 구분만 골라냄 */
async function fetchSingle(key: string, corpCode: string, year: number, reprt: ReprtCode, fs: FsDiv): Promise<DartReport | null> {
  const json = await dartGetJson(key, "fnlttSinglAcnt.json", {
    corp_code: corpCode,
    bsns_year: String(year),
    reprt_code: reprt,
  });
  if (json.status === DART_NO_DATA) return null;
  const rows = ((json.list ?? []) as RawAccount[]).filter((r) => r.fs_div === fs);
  return rows.length ? { bsns_year: year, reprt_code: reprt, rows } : null;
}

/** 연결 → 개별 순으로 시도해 처음 데이터가 나온 구분을 돌려줌 */
async function fetchWithFsFallback(
  key: string,
  corpCode: string,
  year: number,
  reprt: ReprtCode,
  order: FsDiv[],
): Promise<{ fs_div: FsDiv; report: DartReport; api: DartFinancialReports["api"] } | null> {
  for (const fs of order) {
    const r = await fetchAll(key, corpCode, year, reprt, fs);
    if (r) return { fs_div: fs, report: r, api: "fnlttSinglAcntAll" };
  }
  for (const fs of order) {
    const r = await fetchSingle(key, corpCode, year, reprt, fs);
    if (r) return { fs_div: fs, report: r, api: "fnlttSinglAcnt" };
  }
  return null;
}

/** 분기 말 + 45일(제출 기한)이 지난 최근 분기 후보 (최신순) */
function quarterCandidates(now: Date): { year: number; reprt: ReprtCode }[] {
  const k = kstNow(now);
  const out: { year: number; reprt: ReprtCode }[] = [];
  const ends: { m: number; reprt: ReprtCode }[] = [
    { m: 9, reprt: "11014" },
    { m: 6, reprt: "11012" },
    { m: 3, reprt: "11013" },
  ];
  for (let y = k.getUTCFullYear(); y >= k.getUTCFullYear() - 1; y--) {
    for (const e of ends) {
      const periodEnd = Date.UTC(y, e.m, 0); // 해당 월 말일
      if (periodEnd + 45 * 24 * 60 * 60 * 1000 <= k.getTime()) out.push({ year: y, reprt: e.reprt });
    }
  }
  return out;
}

/**
 * 최근 3개년 연간 + 최근 분기 재무 원자료.
 * - 연결(CFS) 결과가 없으면 개별(OFS)로 자동 폴백
 * - status 013(데이터 없음)은 오류가 아니라 "없음"으로 처리
 * - 데이터가 전혀 없으면 null
 */
export async function fetchFinancialReports(corpCode: string, now = new Date()): Promise<DartFinancialReports | null> {
  const key = requireDartKey(dartApiKey());
  const thisYear = kstNow(now).getUTCFullYear();

  // 1) 연간: 작년 사업보고서 → 없으면(3월 말 이전 등) 재작년
  let annual: Awaited<ReturnType<typeof fetchWithFsFallback>> = null;
  for (const year of [thisYear - 1, thisYear - 2]) {
    annual = await fetchWithFsFallback(key, corpCode, year, "11011", ["CFS", "OFS"]);
    if (annual) break;
  }

  // 분기는 연간과 같은 구분으로만 조회해 연결·개별 숫자가 섞이지 않게 합니다.
  const fsOrder: FsDiv[] = annual ? [annual.fs_div] : ["CFS", "OFS"];

  const annualReports: DartReport[] = annual ? [annual.report] : [];
  // 전전기 금액이 없는 보고서면 직전 연도 사업보고서로 3번째 해를 보충
  if (annual && !annual.report.rows.some((r) => (r.bfefrmtrm_amount ?? "").replace(/[-,\s]/g, "") !== "")) {
    const prev = await fetchWithFsFallback(key, corpCode, annual.report.bsns_year - 1, "11011", [annual.fs_div]);
    if (prev) annualReports.push(prev.report);
  }

  // 2) 최근 분기: 최대 3개 후보까지 시도
  const quarterReports: DartReport[] = [];
  let quarterApi: DartFinancialReports["api"] | null = null;
  let quarterFs: FsDiv | null = null;
  for (const c of quarterCandidates(now).slice(0, 3)) {
    const q = await fetchWithFsFallback(key, corpCode, c.year, c.reprt, fsOrder);
    if (q) {
      quarterReports.push(q.report);
      quarterApi = q.api;
      quarterFs = q.fs_div;
      break;
    }
  }

  if (!annual && !quarterReports.length) return null;
  return {
    fs_div: annual?.fs_div ?? quarterFs ?? "CFS",
    annualReports,
    quarterReports,
    api: annual?.api ?? quarterApi ?? "fnlttSinglAcntAll",
  };
}

// ─────────────────────────────────────────────────────────────
// corp_code 즉석 조회 (seed:dart 를 아직 안 돌렸거나 데모 모드일 때)
// ─────────────────────────────────────────────────────────────

const CORP_CACHE_TTL = 24 * 60 * 60 * 1000;
const g = globalThis as unknown as {
  __dartCorpMap?: { at: number; map: Map<string, CorpCodeEntry> };
  __dartCorpMapLoading?: Promise<Map<string, CorpCodeEntry>>;
};

/** stock_code → corp_code. corpCode.xml 을 내려받아 하루 동안 서버 메모리에 보관합니다. */
export async function lookupCorpCode(stockCode: string): Promise<string | null> {
  const key = requireDartKey(dartApiKey());
  const cached = g.__dartCorpMap;
  if (cached && Date.now() - cached.at < CORP_CACHE_TTL) return cached.map.get(stockCode)?.corp_code ?? null;

  if (!g.__dartCorpMapLoading) {
    g.__dartCorpMapLoading = downloadListedCorpCodes(key)
      .then((list) => {
        const map = new Map(list.map((e) => [e.stock_code, e]));
        g.__dartCorpMap = { at: Date.now(), map };
        return map;
      })
      .finally(() => {
        g.__dartCorpMapLoading = undefined;
      });
  }
  const map = await g.__dartCorpMapLoading;
  return map.get(stockCode)?.corp_code ?? null;
}
