import "server-only";
import { timed } from "@/lib/net/timing";
import type {
  DartAlert,
  NewsLink,
  NewsStats,
  ReasonItem,
  SentimentBadge,
  SourceStatus,
  StockIssue,
  StockIssueResponse,
} from "@/types";
import { readCache, writeCache } from "@/lib/repo/cache";
import { listRecentDisclosures, type DartDisclosure } from "@/lib/adapters/opendart";
import { isGoogleNewsUrl, preferRecent, resolveOriginalUrls, searchNews, type NewsItem } from "@/lib/adapters/googleNews";
import { summarizeIssue, type IssueSummaryOutput } from "@/lib/adapters/gemini";
import { UpstreamError, isRetryableAi, noticeOf } from "@/lib/adapters/upstream";
import { dartApiKey } from "@/lib/adapters/env";
import { matchDisclosureRule } from "@/lib/analysis/disclosureKeywords";
import { filterNews, type NewsCluster, type NewsFilterResult } from "@/lib/analysis/newsFilter";
import { aggregateIssue } from "@/lib/analysis/issueAggregate";
import { stockNames } from "@/lib/analysis/stockAliases";
import { resolveStock } from "./resolveStock";

/** 정상 결과 캐시 10분, 키가 없어 빠진 결과는 2분, 일시 오류가 난 결과는 저장하지 않음 */
export const ISSUE_TTL_MS = 10 * 60 * 1000;
const PARTIAL_TTL_MS = 2 * 60 * 1000;
const MAX_DISCLOSURES = 15;
const MAX_NEWS_FETCH = 30; // 거른 뒤에도 충분히 남도록 넉넉히
const MAX_NEWS_FOR_AI = 15;
const MAX_NEWS_LINKS = 5;

function statusOf(err: unknown): SourceStatus {
  return err instanceof UpstreamError && err.kind === "missing_key" ? "missing_key" : "error";
}

function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : s;
}

function buildAlerts(disclosures: DartDisclosure[], ai: IssueSummaryOutput | null): DartAlert[] {
  const aiByIndex = new Map(ai?.dart_alerts.map((a) => [a.index, a]) ?? []);
  const alerts = disclosures.map((d, i): DartAlert => {
    const rule = matchDisclosureRule(d.report_nm);
    const fromAi = aiByIndex.get(i + 1);
    return {
      raw_title: d.report_nm, // 제목은 항상 원본 (AI 가 바꾸지 못함)
      easy_explanation: fromAi?.easy_explanation ?? rule?.explanation ?? "회사가 알린 공시예요. 자세한 내용은 원문에서 확인하세요.",
      // 민감 키워드는 코드 판정 우선
      risk_level: rule?.risk ?? fromAi?.risk_level ?? "NEUTRAL",
      is_sensitive: rule !== null,
      keyword: rule?.keyword,
      rcept_no: d.rcept_no,
      rcept_dt: d.rcept_dt,
      url: d.url,
    };
  });
  // 민감 공시를 위로, 같은 그룹 안에서는 최신순
  return alerts.sort((a, b) => Number(b.is_sensitive) - Number(a.is_sensitive) || b.rcept_dt.localeCompare(a.rcept_dt));
}

/** Gemini 를 못 쓸 때: 코드 필터를 통과한 기사 제목 + 민감 공시로 기본 정리 */
function fallbackSummary(
  alerts: DartAlert[],
  clusters: NewsCluster<NewsItem>[],
  fetchedAnything: boolean,
): Pick<StockIssue, "sentiment_badge" | "one_line_summary" | "reason_items"> {
  if (!fetchedAnything) {
    return {
      sentiment_badge: "NEUTRAL",
      one_line_summary: "뉴스·공시를 불러오지 못했어요",
      reason_items: [],
    };
  }
  const sensitive = alerts.filter((a) => a.is_sensitive);
  const badge: SentimentBadge = sensitive.some((a) => a.risk_level === "DANGER")
    ? "DANGER"
    : sensitive.some((a) => a.risk_level === "POSITIVE")
      ? "POSITIVE"
      : "NEUTRAL";
  const one = sensitive.length
    ? `최근 7일 '${sensitive[0].keyword}' 공시가 있어요`
    : clusters.length
      ? clusters[0].lead.title
      : "최근 눈에 띄는 뉴스·공시가 없어요";
  const reason_items: ReasonItem[] = [
    ...sensitive.slice(0, 2).map((a): ReasonItem => ({
      text: a.easy_explanation,
      basis: "fact",
      sources: [],
      dart: [{ title: a.raw_title, url: a.url }],
    })),
    ...[...clusters]
      .sort((x, y) => y.size - x.size)
      .map((c): ReasonItem => ({
        text: c.lead.title,
        basis: "headline",
        sources: [{ title: c.lead.title, press: c.lead.press, url: c.lead.url }],
        dart: [],
      })),
  ].slice(0, 3);
  return { sentiment_badge: badge, one_line_summary: truncate(one, 40), reason_items };
}

function statsFromFilter(f: NewsFilterResult): NewsStats {
  return {
    total: f.total,
    dropped_unrelated: f.dropped.unrelated,
    dropped_promo: f.dropped.promo,
    dropped_roundup: f.dropped.roundup,
    dropped_duplicate: f.dropped.duplicate,
    dropped_indirect: 0,
    facts: 0,
    opinions: 0,
    positive: 0,
    negative: 0,
    score: 0,
  };
}

/**
 * 뉴스·공시 원자료 잠깐 보관 (서버 메모리 2분).
 * 화면은 "목록 먼저(quick) → AI 요약(full)" 두 번 부르는데, 두 번째 요청이 구글·DART 를 다시 부르지 않게 합니다.
 * 같은 종목 동시 요청은 외부 호출 1번으로 합칩니다.
 */
const SOURCES_TTL_MS = 2 * 60_000;
type Sources = [PromiseSettledResult<NewsItem[]>, PromiseSettledResult<DartDisclosure[] | null>];
const gs = globalThis as unknown as {
  __issueSources?: Map<string, { at: number; value: Sources }>;
  __issueSourcesInflight?: Map<string, Promise<Sources>>;
};
const sourcesStore = (gs.__issueSources ??= new Map());
const sourcesInflight = (gs.__issueSourcesInflight ??= new Map());

/**
 * 뉴스(구글, 최근 7일) + 공시(DART, 최근 7일) 원자료.
 * [급등 장대양봉] AI 이유 정리도 같은 보관함을 써서, 같은 종목 이슈 탭과 외부 호출을 나눠 씁니다.
 */
export async function collectSources(code: string, names: string[], corpCode: string | null, force: boolean): Promise<Sources> {
  const key = `${code}:${corpCode ?? ""}`;
  const hit = sourcesStore.get(key);
  if (!force && hit && Date.now() - hit.at < SOURCES_TTL_MS) return hit.value;
  let job = force ? undefined : sourcesInflight.get(key);
  if (!job) {
    // 뉴스 + 공시 병렬 수집 (한쪽이 실패해도 다른 쪽은 그대로 사용)
    job = Promise.allSettled([
      timed("google_news", () => searchNews(names, MAX_NEWS_FETCH)),
      corpCode ? timed("dart_list", () => listRecentDisclosures(corpCode, 7)) : Promise.resolve(null),
    ]).then((value) => {
      // 둘 다 실패한 결과는 보관하지 않음 (다음 요청에서 바로 다시 시도)
      if (value.some((r) => r.status === "fulfilled")) {
        sourcesStore.set(key, { at: Date.now(), value });
        while (sourcesStore.size > 100) sourcesStore.delete(sourcesStore.keys().next().value!);
      }
      return value;
    });
    if (!force) {
      sourcesInflight.set(key, job);
      void job.finally(() => sourcesInflight.delete(key));
    }
  }
  return job;
}

/**
 * mode "quick": 캐시가 없으면 AI 요약·원문 링크 풀기를 건너뛰고 기사·공시 목록과 기본 정리만 바로 돌려줍니다
 * (ai_pending: true, 캐시에 저장하지 않음). 화면은 이어서 mode "full" 로 AI 요약을 받아 바꿔 끼웁니다.
 */
export async function getStockIssue(rawCode: unknown, force: boolean, mode: "full" | "quick" = "full"): Promise<StockIssueResponse> {
  const { stock, corpCode, notices, corpLookupFailed } = await timed("resolve", () => resolveStock(rawCode));

  if (!force) {
    const hit = await readCache<StockIssue>("stock_issue_cache", stock.stock_code);
    if (hit) return { ...hit.payload, cached: true, expires_at: hit.expires_at };
  }

  const names = stockNames(stock.stock_code, stock.stock_name);
  const [newsRes, dartRes] = await collectSources(stock.stock_code, names, corpCode, force);

  let newsStatus: SourceStatus;
  let filtered: NewsFilterResult<NewsItem> = { clusters: [], dropped: { unrelated: 0, promo: 0, roundup: 0, duplicate: 0 }, total: 0 };
  let sentClusters: NewsCluster<NewsItem>[] = [];
  if (newsRes.status === "fulfilled") {
    // 1차 필터(코드): 무관·광고·시황 나열 제외, 중복 묶기 → 24~48시간 기사 우선
    filtered = filterNews(newsRes.value, names);
    const recent = new Set(preferRecent(filtered.clusters.map((c) => c.lead)));
    // 많은 매체가 보도한 기사부터 (같으면 최신순) → AI 가 비중을 알 수 있게
    sentClusters = filtered.clusters
      .filter((c) => recent.has(c.lead))
      .sort((a, b) => b.size - a.size || b.lead.published_at.localeCompare(a.lead.published_at))
      .slice(0, MAX_NEWS_FOR_AI);
    newsStatus = newsRes.value.length ? "ok" : "empty";
  } else {
    newsStatus = statusOf(newsRes.reason);
    notices.push(noticeOf(newsRes.reason, "google"));
  }

  let dartStatus: SourceStatus;
  let disclosures: DartDisclosure[] = [];
  if (dartRes.status === "fulfilled") {
    if (dartRes.value === null) {
      // corp_code 없음: 키가 없으면 안내, 키가 있으면 resolveStock 이 이미 안내를 넣었음
      if (!dartApiKey()) {
        dartStatus = "missing_key";
        notices.push("Open DART 키(OPENDART_API_KEY)가 설정되지 않아 공시를 불러올 수 없어요.");
      } else {
        dartStatus = corpLookupFailed ? "error" : "skipped";
      }
    } else {
      disclosures = dartRes.value.slice(0, MAX_DISCLOSURES);
      dartStatus = disclosures.length ? "ok" : "empty";
    }
  } else {
    dartStatus = statusOf(dartRes.reason);
    notices.push(noticeOf(dartRes.reason, "dart"));
  }

  // 빠른 단계: AI 에 보낼 자료가 있으면 목록 + 기본 정리만 먼저 돌려줌
  const needsAi = sentClusters.length > 0 || disclosures.length > 0;
  if (mode === "quick" && needsAi) {
    const alerts = buildAlerts(disclosures, null);
    const fb = fallbackSummary(alerts, sentClusters, true);
    const reasons = fb.reason_items ?? [];
    return {
      stock_code: stock.stock_code,
      stock_name: stock.stock_name,
      sentiment_badge: fb.sentiment_badge,
      one_line_summary: fb.one_line_summary,
      three_line_reasons: reasons.length
        ? reasons.map((r) => r.text)
        : ["확인된 사실 근거가 부족해요. 아래 기사와 공시 원문을 직접 확인해 주세요."],
      reason_items: reasons,
      news_stats: statsFromFilter(filtered),
      dart_alerts: alerts,
      news_links: sentClusters.slice(0, MAX_NEWS_LINKS).map((c) => ({
        title: c.lead.title,
        press: c.lead.press,
        published_at: c.lead.published_at,
        url: c.lead.url,
        reported_by: c.size,
      })),
      ai_generated: false,
      ai_pending: true,
      sources: { news: newsStatus, dart: dartStatus, ai: "skipped" },
      notices: [...new Set(notices)],
      generated_at: new Date().toISOString(),
      cached: false,
      expires_at: null,
    };
  }

  // 2단계(AI): 기사별 판정 + 근거 번호가 달린 요약 (자료가 없으면 호출하지 않음)
  let ai: IssueSummaryOutput | null = null;
  let aiStatus: SourceStatus = "skipped";
  let aiRetry = false;
  if (needsAi) {
    try {
      ai = await timed("gemini", () => summarizeIssue({
        stockName: stock.stock_name,
        stockCode: stock.stock_code,
        // 뉴스는 제목·언론사·시각·보도 매체 수만 전달 (본문은 넣지 않음)
        news: sentClusters.map((c, i) => ({
          index: i + 1,
          title: c.lead.title,
          press: c.lead.press,
          published_at: c.lead.published_at,
          reported_by: c.size,
        })),
        disclosures: disclosures.map((d, i) => ({ index: i + 1, title: d.report_nm, date: d.rcept_dt })),
      }));
      aiStatus = "ok";
    } catch (err) {
      aiStatus = statusOf(err);
      aiRetry = isRetryableAi(err);
      notices.push(noticeOf(err, "gemini"));
    }
  }

  const dart_alerts = buildAlerts(disclosures, ai);
  const dartByIndex = new Map(disclosures.map((d, i) => [i + 1, { title: d.report_nm, url: d.url }]));

  // 3단계(코드): 집계로 배지 결정, 근거 없는 이유 제거
  let sentiment_badge: SentimentBadge;
  let one_line_summary: string;
  let badge_reason: string | undefined;
  let summary: string | undefined;
  let reason_items: ReasonItem[];
  let links: NewsLink[];
  let news_stats: NewsStats;
  if (ai) {
    const agg = aggregateIssue(filtered, sentClusters, dart_alerts, dartByIndex, ai);
    sentiment_badge = agg.sentiment_badge;
    one_line_summary = agg.one_line_summary;
    summary = agg.summary || undefined;
    badge_reason = agg.badge_reason;
    reason_items = agg.reason_items;
    links = agg.news_links;
    news_stats = agg.stats;
  } else {
    const fb = fallbackSummary(dart_alerts, sentClusters, [newsStatus, dartStatus].some((st) => st === "ok" || st === "empty"));
    sentiment_badge = fb.sentiment_badge;
    one_line_summary = fb.one_line_summary;
    reason_items = fb.reason_items ?? [];
    links = sentClusters.slice(0, MAX_NEWS_LINKS).map((c) => ({ ...c.lead, reported_by: c.size }));
    news_stats = statsFromFilter(filtered);
  }

  // 화면에 보일 기사만 구글 중간 링크 → 원문 링크로 풀기 (실패하면 구글 링크 유지)
  const resolved = await timed("google_links", () =>
    resolveOriginalUrls(links.map((l) => ({ ...l, via_google: isGoogleNewsUrl(l.url) }))),
  );
  const news_links: NewsLink[] = resolved.map(({ title, press, published_at, url, kind, impact, reported_by }) => ({
    title,
    press,
    published_at,
    url,
    kind,
    impact,
    reported_by,
  }));

  const issue: StockIssue = {
    stock_code: stock.stock_code,
    stock_name: stock.stock_name,
    sentiment_badge,
    badge_reason,
    one_line_summary,
    summary,
    three_line_reasons: reason_items.length
      ? reason_items.map((r) => r.text)
      : ["확인된 사실 근거가 부족해요. 아래 기사와 공시 원문을 직접 확인해 주세요."],
    reason_items,
    news_stats,
    dart_alerts,
    news_links,
    ai_generated: ai !== null,
    sources: { news: newsStatus, dart: dartStatus, ai: aiStatus },
    notices: [...new Set(notices)],
    ...(aiRetry ? { ai_retry: true } : {}),
    generated_at: new Date().toISOString(),
  };

  // 집계 현황은 화면에 보이지 않고 서버 로그로만 남김 (판정 기준 조정용)
  console.info(
    "[issue]",
    JSON.stringify({
      code: stock.stock_code,
      badge: sentiment_badge,
      badge_reason,
      stats: news_stats,
      sources: issue.sources,
    }),
  );

  const statuses = [newsStatus, dartStatus, aiStatus];
  // 일시 오류(503 등)가 섞인 결과는 저장하지 않음 → 새로고침하면 바로 다시 시도
  if (statuses.includes("error")) return { ...issue, cached: false, expires_at: null };
  const complete = statuses.every((s) => s === "ok" || s === "empty" || s === "skipped");
  const saved = await writeCache("stock_issue_cache", stock.stock_code, issue, complete ? ISSUE_TTL_MS : PARTIAL_TTL_MS);
  return { ...issue, cached: false, expires_at: saved.expires_at };
}
