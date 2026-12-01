import "server-only";
import type {
  HeatmapItem,
  StockIssue,
  MarketSnapshotItem,
  SurgeCoverage,
  SurgeItem,
  SurgeReason,
  SurgeReasonsResponse,
  SurgeResponse,
  SurgeSeenIn,
  SurgeSourceLink,
} from "@/types";
import { normalizeStockCode, STOCK_CODE_RE } from "@/lib/stockCode";
import { kstDate } from "@/lib/time/kst";
import { getStock } from "@/lib/repo/stocks";
import { getMeta, saveMeta } from "@/lib/repo/radar";
import { fetchDailyBars, fetchRiseList } from "@/lib/adapters/marketData";
import { explainSurgeReasons, type SurgeExplainInput, type SurgeExplainItem } from "@/lib/adapters/gemini";
import { isGoogleNewsUrl, resolveOriginalUrls, type NewsItem } from "@/lib/adapters/googleNews";
import type { DartDisclosure } from "@/lib/adapters/opendart";
import { UpstreamError, isRetryableAi, noticeOf } from "@/lib/adapters/upstream";
import { SURGE_MIN_PCT, SURGE_RULE_TEXT, baseBarIndex, findSurgeCandle, surgeFacts, type SurgeCandle } from "@/lib/analysis/surgeCandle";
import { filterNews } from "@/lib/analysis/newsFilter";
import { pickSurgeNews, surgeNewsLabel, surgeNewsTiming, type PickedSurgeNews } from "@/lib/analysis/surgeNews";
import { readCache } from "@/lib/repo/cache";
import { stockNames } from "@/lib/analysis/stockAliases";
import { getHeatmap } from "./marketHeatmap";
import { resolveStock } from "./resolveStock";
import { collectSources } from "./stockIssue";

/**
 * [급등 장대양봉] 전 거래일에 10% 넘게 오르며 장대양봉이 나온 종목 + AI "왜 올랐나" 정리.
 *
 * 후보 고르기 (일봉은 종목마다 1회씩만 받으므로 후보 수를 줄이는 게 핵심):
 *  - 네이버 상승률 순위(코스피·코스닥 각 100)를 받고, 1위 종목의 일봉으로 순위가 "전 거래일 것"인지 확인합니다.
 *    장 시작 전·휴장일이면 순위 자체가 전 거래일 것이라, 10% 이상 종목만 일봉을 확인하면 빠짐없이 찾습니다 (coverage "all").
 *  - 장중·장 마감 뒤에는 순위가 오늘 것이라, 오늘 상승 상위 + 거래대금 상위 종목 중에서 찾습니다 (coverage "partial").
 *  - 관심종목은 화면이 코드를 보내 주면 늘 함께 확인합니다.
 * 전 거래일 자료라 하루 동안 바뀌지 않으므로, 목록과 AI 정리 모두 한 번 만든 뒤 그날(KST) 내내 그대로 씁니다.
 * 서버 메모리 + radar_meta 표(키 surge_list · surge_reasons)에 함께 저장해 서버가 새로 떠도 다시 만들지 않습니다.
 */

const SCAN_DAYS = 75; // 20일 평균 거래량 + 여유 (달력 기준)
const CONCURRENCY = 8;
const PARTIAL_RISE = 40;
const PARTIAL_TRADING = 60;
const MAX_EXTRA = 40;
const META_LIST = "surge_list";
const META_REASONS = "surge_reasons";
/** AI 정리 저장 키 앞머리. 기사 고르는 방식이 바뀌면 올려서 그날 이미 저장된 예전 정리를 쓰지 않게 함 */
const REASONS_VERSION = "v2";
/** AI 에게 한 번에 묻는 종목 수. 더 많으면 여러 묶음으로 나눠 동시에 물어봄 */
const AI_BATCH = 25;
const NEWS_PER_STOCK = 7;
const DART_PER_STOCK = 4;
const SOURCE_LINKS = 2;

interface Eval {
  at: number;
  today: string;
  /** 오늘 이전 마지막 일봉 날짜 */
  base: string | null;
  /** 받은 일봉의 마지막 날짜 (오늘 봉이 있으면 오늘) */
  latest: string | null;
  hit: SurgeCandle | null;
}

interface Candidate {
  stock_code: string;
  stock_name: string;
  market: string;
}

interface Scan {
  today: string;
  at: number;
  coverage: SurgeCoverage;
  base_date: string | null;
  hits: (Candidate & { candle: SurgeCandle })[];
  scanned: Set<string>;
  notices: string[];
}

const g = globalThis as unknown as {
  __surgeEval?: Map<string, Eval>;
  __surgeScan?: Scan;
  __surgeInflight?: Promise<Scan>;
  __surgeAi?: Map<string, { today: string; body: SurgeReasonsResponse }>;
};
const evalStore = (g.__surgeEval ??= new Map());
const aiStore = (g.__surgeAi ??= new Map());

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** 종목 1개 일봉 판정 (30분 보관). 일봉을 못 받으면 null */
async function evaluate(c: Candidate, today: string): Promise<Eval | null> {
  const hit = evalStore.get(c.stock_code);
  if (hit && hit.today === today) return hit; // 전 거래일 봉은 그날 안 바뀜
  try {
    const { bars } = await fetchDailyBars(c.stock_code, c.market, SCAN_DAYS);
    const i = baseBarIndex(bars, today);
    const e: Eval = {
      at: Date.now(),
      today,
      base: i >= 0 ? bars[i].time : null,
      latest: bars.at(-1)?.time ?? null,
      hit: findSurgeCandle(bars, today),
    };
    evalStore.set(c.stock_code, e);
    while (evalStore.size > 600) evalStore.delete(evalStore.keys().next().value!);
    return e;
  } catch {
    return null;
  }
}

function toCandidate(i: MarketSnapshotItem): Candidate {
  return { stock_code: i.stock_code, stock_name: i.stock_name, market: i.market };
}

async function marketSnapshot(): Promise<{ items: HeatmapItem[]; top: HeatmapItem[] }> {
  try {
    const h = await getHeatmap("ALL", false);
    return { items: h.items, top: h.top_trading };
  } catch {
    return { items: [], top: [] };
  }
}

async function scanMarket(today: string): Promise<Scan> {
  const notices: string[] = [];
  const [rise, snap] = await Promise.all([
    fetchRiseList().catch(() => ({ items: [] as MarketSnapshotItem[], notices: ["상승률 순위를 받지 못했어요."] })),
    marketSnapshot(),
  ]);
  notices.push(...rise.notices);
  const riseSorted = [...rise.items].sort((a, b) => b.change_pct - a.change_pct);

  // 상승률 1위의 일봉에 오늘 봉이 없으면 → 순위가 전 거래일 것 (장 시작 전·휴장일)
  let coverage: SurgeCoverage = "partial";
  if (riseSorted.length) {
    const probe = await evaluate(toCandidate(riseSorted[0]), today);
    if (probe?.latest && probe.latest < today) coverage = "all";
  }

  let candidates: Candidate[];
  if (coverage === "all") {
    candidates = riseSorted.filter((i) => i.change_pct >= SURGE_MIN_PCT - 0.05).map(toCandidate);
  } else {
    const byCode = new Map<string, Candidate>();
    for (const i of riseSorted.slice(0, PARTIAL_RISE)) byCode.set(i.stock_code, toCandidate(i));
    const trading = [...snap.items, ...snap.top].sort((a, b) => b.trading_value - a.trading_value);
    for (const i of trading) {
      if (byCode.size >= PARTIAL_RISE + PARTIAL_TRADING) break;
      byCode.set(i.stock_code, toCandidate(i));
    }
    candidates = [...byCode.values()];
  }

  const evals = await mapLimit(candidates, CONCURRENCY, (c) => evaluate(c, today));
  const scanned = new Set<string>();
  const hits: Scan["hits"] = [];
  let base_date: string | null = null;
  let failed = 0;
  evals.forEach((e, i) => {
    if (!e) {
      failed++;
      return;
    }
    scanned.add(candidates[i].stock_code);
    if (e.base && (!base_date || e.base > base_date)) base_date = e.base;
    if (e.hit) hits.push({ ...candidates[i], candle: e.hit });
  });
  // 일봉을 못 받은 종목은 조용히 빼고 찾음 (화면 안내 없이 로그로만 남김)
  console.info("[surge]", JSON.stringify({ coverage, candidates: candidates.length, hits: hits.length, failed }));
  return { today, at: Date.now(), coverage, base_date, hits, scanned, notices };
}

/** DB 에 저장할 모양 (Set → 배열) */
type StoredScan = Omit<Scan, "scanned"> & { scanned: string[] };

async function loadStoredScan(today: string): Promise<Scan | null> {
  const row = await getMeta(META_LIST).catch(() => null);
  const v = row?.value as StoredScan | undefined;
  if (!v || v.today !== today || !Array.isArray(v.hits) || !Array.isArray(v.scanned)) return null;
  return { ...v, scanned: new Set(v.scanned) };
}

/** 그날 처음 한 번만 찾고, 이후에는 메모리 → DB 순으로 저장된 결과를 씀 */
async function getScan(today: string): Promise<Scan> {
  const last = g.__surgeScan;
  if (last && last.today === today) return last;
  g.__surgeInflight ??= (async () => {
    const stored = await loadStoredScan(today);
    if (stored) return stored;
    const s = await scanMarket(today);
    // 일봉을 하나도 못 받았으면(외부 장애) 저장하지 않음 → 다음에 다시 시도
    if (s.scanned.size) {
      const value: StoredScan = { ...s, scanned: [...s.scanned] };
      await saveMeta(META_LIST, value as unknown as Record<string, unknown>, { touch: true }).catch(() => undefined);
    }
    return s;
  })()
    .then((s) => {
      if (s.scanned.size) g.__surgeScan = s;
      return s;
    })
    .finally(() => {
      g.__surgeInflight = undefined;
    });
  return g.__surgeInflight;
}

/** 화면이 보낸 관심종목 코드 (최대 40개, 형식이 틀린 건 버림) */
export function parseCodes(raw: string | null): string[] {
  if (!raw) return [];
  const codes = raw
    .split(",")
    .map((c) => normalizeStockCode(c.trim()))
    .filter((c) => STOCK_CODE_RE.test(c));
  return [...new Set(codes)].slice(0, MAX_EXTRA);
}

export async function getSurgeList(extraCodes: string[]): Promise<SurgeResponse> {
  const today = kstDate();
  const [scan, snap] = await Promise.all([getScan(today), marketSnapshot()]);
  const hits = [...scan.hits];
  let scanned = scan.scanned.size;
  let base_date = scan.base_date;

  // 관심종목 중 아직 안 본 종목
  const extra = extraCodes.filter((c) => !scan.scanned.has(c));
  if (extra.length) {
    const masters = await Promise.all(extra.map((c) => getStock(c).catch(() => null)));
    const cands: Candidate[] = extra.map((c, i) => ({
      stock_code: c,
      stock_name: masters[i]?.stock_name ?? c,
      market: masters[i]?.market ?? "UNKNOWN",
    }));
    const evals = await mapLimit(cands, CONCURRENCY, (c) => evaluate(c, today));
    evals.forEach((e, i) => {
      if (!e) return;
      scanned++;
      if (e.base && (!base_date || e.base > base_date)) base_date = e.base;
      if (e.hit) hits.push({ ...cands[i], candle: e.hit });
    });
  }

  const heat = new Map(snap.items.map((i) => [i.stock_code, i]));
  const lead = new Map(snap.top.map((i) => [i.stock_code, i]));
  const items: SurgeItem[] = await Promise.all(
    hits.map(async (h) => {
      const live = heat.get(h.stock_code) ?? lead.get(h.stock_code);
      const master = live ? null : await getStock(h.stock_code).catch(() => null);
      const seen_in: SurgeSeenIn[] = [];
      if (heat.has(h.stock_code)) seen_in.push("heatmap");
      if (lead.has(h.stock_code)) seen_in.push("leading");
      const market = h.market === "KOSPI" || h.market === "KOSDAQ" ? h.market : (master?.market ?? "UNKNOWN");
      return {
        stock_code: h.stock_code,
        stock_name: master?.stock_name ?? h.stock_name,
        market,
        custom_sector: live?.custom_sector ?? master?.custom_sector ?? "기타",
        date: h.candle.date,
        close: h.candle.close,
        prev_close: h.candle.prev_close,
        change_pct: h.candle.change_pct,
        body_pct: h.candle.body_pct,
        volume_ratio: h.candle.volume_ratio,
        // 장 시작 전·휴장일 스냅샷은 전 거래일 등락률이라 "오늘"로 보여 주지 않음
        today_change_pct: scan.coverage === "partial" && live ? live.change_pct : null,
        seen_in,
      };
    }),
  );
  items.sort((a, b) => b.change_pct - a.change_pct);

  return {
    base_date,
    coverage: scan.coverage,
    items,
    scanned,
    rule: SURGE_RULE_TEXT,
    updated_at: new Date(scan.at).toISOString(),
    notices: scan.notices,
  };
}

// ─────────────────────────────────────────────────────────────
// AI "왜 올랐나" 한꺼번에 정리
// ─────────────────────────────────────────────────────────────

/** YYYY-MM-DD(KST) 자정에서 days 일 전 (ISO) */
function daysBefore(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00+09:00`);
  return new Date(d.getTime() - days * 86_400_000).toISOString();
}

interface StockMaterial {
  item: SurgeItem;
  /** 점수 높은 순 (당일 주가 기사 우선, 전망·추측은 뒤로) */
  news: PickedSurgeNews<NewsItem>[];
  disclosures: DartDisclosure[];
  /** 같은 종목 [뉴스·공시] 탭 AI 요약 (급등한 날 장중 ~ 다음 거래일 장 전에 만든 것만) */
  issueSummary: string | null;
  failed: boolean;
}

/** 이슈 탭이 이미 만들어 둔 AI 요약 재사용 (DB 1회 조회, 없으면 null). 다른 날 요약은 다른 주가 이야기라 쓰지 않음 */
async function issueSummaryFor(code: string, surgeDate: string): Promise<string | null> {
  const hit = await readCache<StockIssue>("stock_issue_cache", code, { allowExpired: true }).catch(() => null);
  const p = hit?.payload;
  if (!p?.ai_generated || !p.generated_at) return null;
  const t = surgeNewsTiming(p.generated_at, surgeDate);
  if (t !== "intraday" && t !== "after" && t !== "next") return null;
  const text = [p.one_line_summary, p.summary].filter(Boolean).join(" — ");
  return text ? Array.from(text).slice(0, 300).join("") : null;
}

async function gatherMaterial(item: SurgeItem): Promise<StockMaterial> {
  let corpCode: string | null = null;
  try {
    corpCode = (await resolveStock(item.stock_code)).corpCode;
  } catch {
    // 종목표에 없으면 공시 없이 기사만
  }
  const names = stockNames(item.stock_code, item.stock_name);
  const [[newsRes, dartRes], issueSummary] = await Promise.all([
    collectSources(item.stock_code, names, corpCode, false),
    issueSummaryFor(item.stock_code, item.date),
  ]);
  // 기준일 3일 전 ~ 다음 거래일 장 시작 전 기사만, 오른 이유가 적혀 있을 법한 기사부터
  const since = daysBefore(item.date, 3);
  const news =
    newsRes.status === "fulfilled" ? pickSurgeNews(filterNews(newsRes.value, names).clusters, names, item.date, NEWS_PER_STOCK) : [];
  const disclosures =
    dartRes.status === "fulfilled" && dartRes.value
      ? dartRes.value.filter((d) => d.rcept_dt >= since.slice(0, 10)).slice(0, DART_PER_STOCK)
      : [];
  return { item, news, disclosures, issueSummary, failed: newsRes.status === "rejected" && dartRes.status === "rejected" };
}

/** AI 없이: 가장 많이 보도된 기사 또는 최근 공시 제목을 그대로 */
function fallbackReason(m: StockMaterial): SurgeReason {
  const base = { stock_code: m.item.stock_code, stock_name: m.item.stock_name, change_pct: m.item.change_pct, ai_generated: false as const };
  if (m.news.length) {
    const n = m.news[0].news;
    return { ...base, theme: "관련 기사", reason: n.title, basis: "NEWS", sources: [{ title: n.title, url: n.url, press: n.press }] };
  }
  if (m.disclosures.length) {
    const d = m.disclosures[0];
    return { ...base, theme: "관련 공시", reason: d.report_nm, basis: "DISCLOSURE", sources: [{ title: d.report_nm, url: d.url, press: "DART" }] };
  }
  return { ...base, theme: "이유 확인 어려움", reason: "최근 기사·공시를 찾지 못했어요.", basis: "UNCLEAR", sources: [] };
}

async function sourceLinks(m: StockMaterial, newsRefs: number[], dartRefs: number[]): Promise<SurgeSourceLink[]> {
  const news = newsRefs.map((n) => m.news[n - 1]?.news).filter(Boolean).slice(0, SOURCE_LINKS);
  const resolved = await resolveOriginalUrls(news.map((n) => ({ ...n, via_google: isGoogleNewsUrl(n.url) })));
  const dart = dartRefs.map((n) => m.disclosures[n - 1]).filter(Boolean).slice(0, SOURCE_LINKS);
  return [
    ...dart.map((d) => ({ title: d.report_nm, url: d.url, press: "DART" })),
    ...resolved.map((n) => ({ title: n.title, url: n.url, press: n.press })),
  ];
}

export async function getSurgeReasons(extraCodes: string[]): Promise<SurgeReasonsResponse> {
  const list = await getSurgeList(extraCodes);
  const now = new Date().toISOString();
  const targets = list.items;
  const empty = (notice: string): SurgeReasonsResponse => ({
    ok: true,
    ai_generated: false,
    base_date: list.base_date,
    reasons: [],
    notice,
    generated_at: now,
    cached: false,
  });
  if (!targets.length) return empty("물어볼 종목이 없어요.");

  // 같은 날·같은 종목 묶음이면 한 번 만든 정리를 그날 내내 씀 (메모리 → DB)
  const today = kstDate();
  const key = `${REASONS_VERSION}:${list.base_date}:${targets.map((t) => t.stock_code).sort().join(",")}`;
  const hit = aiStore.get(key);
  if (hit && hit.today === today) return { ...hit.body, cached: true };
  const stored = (await getMeta(META_REASONS).catch(() => null))?.value as
    | { today?: string; entries?: Record<string, SurgeReasonsResponse> }
    | undefined;
  const storedBody = stored?.today === today ? stored.entries?.[key] : undefined;
  // 예전 모양(테마 묶음)으로 저장된 정리는 쓰지 않음
  if (storedBody && Array.isArray(storedBody.reasons)) {
    aiStore.set(key, { today, body: storedBody });
    return { ...storedBody, cached: true };
  }

  const materials = await mapLimit(targets, 5, gatherMaterial);

  const input: SurgeExplainInput[] = materials.map((m, i) => ({
    index: i + 1,
    stockName: m.item.stock_name,
    facts: surgeFacts(m.item, m.item.today_change_pct),
    news: m.news.map((p, j) => ({
      n: j + 1,
      title: p.news.title,
      press: p.news.press,
      label: surgeNewsLabel(p.tag, p.news.published_at),
      reported_by: p.reported_by,
      speculative: p.tag.speculative || p.tag.indirect,
    })),
    disclosures: m.disclosures.map((d, j) => ({ n: j + 1, title: d.report_nm, date: d.rcept_dt.slice(5) })),
    issueSummary: m.issueSummary,
  }));

  // 종목이 많으면 AI_BATCH 개씩 나눠 동시에 물어봄 (번호는 전체 기준이라 그대로 합칠 수 있음)
  const batches: SurgeExplainInput[][] = [];
  for (let i = 0; i < input.length; i += AI_BATCH) batches.push(input.slice(i, i + AI_BATCH));
  const settled = await Promise.allSettled(batches.map((b) => explainSurgeReasons(list.base_date ?? "전 거래일", b)));
  const firstErr = settled.find((r): r is PromiseRejectedResult => r.status === "rejected")?.reason;
  const done = settled.filter((r): r is PromiseFulfilledResult<Map<number, SurgeExplainItem>> => r.status === "fulfilled");
  const ai: Map<number, SurgeExplainItem> | null = done.length ? new Map(done.flatMap((r) => [...r.value])) : null;
  const complete = done.length === batches.length;
  let notice: string | null = null;
  let retry = false;
  if (firstErr !== undefined) {
    notice = !ai
      ? firstErr instanceof UpstreamError && firstErr.kind === "missing_key"
        ? "Gemini 키(GEMINI_API_KEY)가 없어 AI 정리 대신 관련 기사·공시 제목을 모아 드려요."
        : `${noticeOf(firstErr, "gemini")} 우선 관련 기사·공시 제목을 모아 드려요.`
      : "일부 종목은 AI 정리가 안 돼 관련 기사·공시 제목을 모아 드려요.";
    retry = isRetryableAi(firstErr);
  }

  const reasons: SurgeReason[] = await Promise.all(
    materials.map(async (m, i) => {
      const r = ai?.get(i + 1);
      if (!r) return fallbackReason(m);
      return {
        stock_code: m.item.stock_code,
        stock_name: m.item.stock_name,
        change_pct: m.item.change_pct,
        theme: r.theme,
        reason: r.reason,
        basis: r.basis,
        confidence: r.confidence,
        sources: await sourceLinks(m, r.news_refs, r.dart_refs),
      };
    }),
  );

  const failedSources = materials.filter((m) => m.failed).length;
  const notes = [notice, failedSources ? `${failedSources}개 종목은 기사·공시를 받지 못했어요.` : null].filter(
    (n): n is string => !!n,
  );
  const body: SurgeReasonsResponse = {
    ok: ai !== null,
    ai_generated: ai !== null,
    base_date: list.base_date,
    reasons,
    notice: notes.length ? notes.join(" ") : null,
    ...(retry ? { retry: true } : {}),
    generated_at: now,
    cached: false,
  };
  // AI 가 모든 묶음에 성공한 정리만 저장 (하나라도 실패하면 다음에 다시 물어봄). 관심종목이 달라 묶음이 여러 개여도 그날 것만 남김
  if (ai && complete) {
    aiStore.set(key, { today, body });
    while (aiStore.size > 20) aiStore.delete(aiStore.keys().next().value!);
    const entries = { ...(stored?.today === today ? (stored.entries ?? {}) : {}), [key]: body };
    await saveMeta(META_REASONS, { today, entries }, { touch: true }).catch(() => undefined);
  }
  return body;
}
