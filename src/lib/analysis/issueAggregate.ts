import type { DartAlert, NewsLink, NewsStats, ReasonItem, SentimentBadge } from "@/types";
import type { IssueSummaryOutput } from "@/lib/adapters/gemini";
import type { NewsCluster, NewsFilterResult } from "./newsFilter";

/**
 * AI 기사별 판정 + DART 공시 → 코드 집계.
 * - 배지는 AI 가 정하지 않고, "이 종목 직접 + 사실 보도" 기사와 민감 공시만으로 점수를 매겨 정합니다.
 * - 이유 줄은 근거 번호가 유효한 것만 남깁니다 (근거 없는 줄, 걸러진 기사만 가리키는 줄은 버림).
 */

/** 같은 내용을 여러 매체가 보도하면 가중 (최대 3배) */
const MAX_PRESS_WEIGHT = 3;
const DART_POSITIVE = 2;
const DART_DANGER = -3;
export const BADGE_THRESHOLD = 2;

export interface Aggregated {
  sentiment_badge: SentimentBadge;
  reason_items: ReasonItem[];
  news_links: NewsLink[];
  stats: NewsStats;
}

export function aggregateIssue(
  filtered: NewsFilterResult,
  sentClusters: NewsCluster[], // AI 에 보낸 묶음 (index = 배열 위치 + 1)
  alerts: DartAlert[],
  dartByIndex: Map<number, { title: string; url: string }>,
  ai: IssueSummaryOutput,
): Aggregated {
  const byIdx = new Map(ai.news_assessments.map((a) => [a.index, a]));
  const facts: number[] = [];
  const opinions: number[] = [];
  let unrelated = 0;
  let promo = 0;
  let indirect = 0;
  let positive = 0;
  let negative = 0;
  let score = 0;

  sentClusters.forEach((c, i) => {
    const idx = i + 1;
    // 판정이 빠진 기사는 보수적으로 "간접·의견" 취급 → 집계 제외
    const a = byIdx.get(idx) ?? { relevance: "INDIRECT", kind: "OPINION", impact: "NEUTRAL" };
    if (a.relevance === "UNRELATED") unrelated++;
    else if (a.kind === "PROMO") promo++;
    else if (a.relevance === "INDIRECT") indirect++;
    else if (a.kind === "FACT") {
      facts.push(idx);
      const w = Math.min(c.size, MAX_PRESS_WEIGHT);
      if (a.impact === "POSITIVE") {
        positive++;
        score += w;
      } else if (a.impact === "NEGATIVE") {
        negative++;
        score -= w;
      }
    } else opinions.push(idx);
  });

  // 민감 공시는 코드 규칙(disclosureKeywords)의 위험도로 반영
  const sensitive = alerts.filter((a) => a.is_sensitive);
  for (const a of sensitive) {
    if (a.risk_level === "POSITIVE") score += DART_POSITIVE;
    if (a.risk_level === "DANGER") score += DART_DANGER;
  }

  const sentiment_badge: SentimentBadge = sensitive.some((a) => a.risk_level === "DANGER")
    ? "DANGER"
    : score >= BADGE_THRESHOLD
      ? "POSITIVE"
      : score <= -BADGE_THRESHOLD
        ? "DANGER"
        : "NEUTRAL";

  // 이유 줄: 유효한 근거만 남기고, 사실 근거 여부 표시
  const usable = new Set([...facts, ...opinions]);
  const reason_items: ReasonItem[] = [];
  for (const r of ai.reasons) {
    const newsRefs = r.news_refs.filter((n) => usable.has(n));
    const dartRefs = r.dart_refs.filter((d) => dartByIndex.has(d));
    if (!newsRefs.length && !dartRefs.length) continue; // 근거 없음 → 버림
    const hasFact = dartRefs.length > 0 || newsRefs.some((n) => facts.includes(n));
    reason_items.push({
      text: r.text,
      basis: hasFact ? "fact" : "opinion",
      sources: newsRefs.map((n) => {
        const lead = sentClusters[n - 1].lead;
        return { title: lead.title, press: lead.press, url: lead.url };
      }),
      dart: dartRefs.map((d) => dartByIndex.get(d)!),
    });
  }
  // 사실 근거 줄을 먼저
  reason_items.sort((a, b) => Number(b.basis === "fact") - Number(a.basis === "fact"));

  // 화면 기사 목록: 사실 보도(매체 수 많은 순) → 의견
  const toLink = (idx: number, kind: "FACT" | "OPINION"): NewsLink => {
    const c = sentClusters[idx - 1];
    return { ...c.lead, kind, impact: byIdx.get(idx)?.impact, reported_by: c.size };
  };
  const news_links = [
    ...facts
      .map((i) => toLink(i, "FACT"))
      .sort((a, b) => (b.reported_by ?? 1) - (a.reported_by ?? 1) || b.published_at.localeCompare(a.published_at)),
    ...opinions.map((i) => toLink(i, "OPINION")),
  ].slice(0, 6);

  return {
    sentiment_badge,
    reason_items,
    news_links,
    stats: {
      total: filtered.total,
      dropped_unrelated: filtered.dropped.unrelated + unrelated,
      dropped_promo: filtered.dropped.promo + promo,
      dropped_roundup: filtered.dropped.roundup,
      dropped_duplicate: filtered.dropped.duplicate,
      dropped_indirect: indirect,
      facts: facts.length,
      opinions: opinions.length,
      positive,
      negative,
      score,
    },
  };
}
