import type { DartAlert, NewsLink, NewsStats, ReasonItem, SentimentBadge } from "@/types";
import type { IssueSummaryOutput } from "@/lib/adapters/gemini";
import type { NewsCluster, NewsFilterResult } from "./newsFilter";

/**
 * AI 기사별 판정 + DART 공시 → 코드 집계.
 * - 배지는 AI 가 정하지 않고 코드가 점수로 정합니다. 요약이 전체 기사를 다루므로 배지도 전체를 봅니다.
 *   · 사실 보도(영향 큰 일): 매체 수 가중 1배 / 의견·전망(영향 큰 일): 0.5배 / 소소한 일: 0
 *   · 민감 공시: 호재 +2, 위험 공시는 바로 악재주의
 * - 한쪽이 반대쪽의 3배 이상이면 그 방향, 양쪽이 모두 의미 있게 있으면 "호재·우려 공존",
 *   어느 쪽도 기준에 못 미치면 중립.
 * - 이유 줄은 근거 번호가 유효한 것만 남깁니다 (근거 없는 줄, 걸러진 기사만 가리키는 줄은 버림).
 */

/** 같은 내용을 여러 매체가 보도하면 가중 (최대 3배) */
const MAX_PRESS_WEIGHT = 3;
const DART_POSITIVE = 2;
const DART_DANGER = 3;
export const BADGE_THRESHOLD = 2;
/** 한쪽이 반대쪽의 3배 이상일 때만 방향 배지 */
const DOMINANCE = 3;
/** 의견·전망은 사실의 절반만 반영 */
const OPINION_WEIGHT = 0.5;
/** 반대쪽이 이만큼 이상이면 "공존"으로 볼 만큼 의미 있다고 판단 (의견 기사 2건 또는 사실 보도 1건) */
const MIXED_MIN = 1;

export interface Aggregated {
  sentiment_badge: SentimentBadge;
  badge_reason: string;
  one_line_summary: string;
  summary: string;
  reason_items: ReasonItem[];
  news_links: NewsLink[];
  stats: NewsStats;
}

function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : s;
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
  const majorFacts: number[] = [];
  const opinions: number[] = [];
  let unrelated = 0;
  let promo = 0;
  let indirect = 0;
  let positive = 0;
  let negative = 0;
  let posWeight = 0;
  let negWeight = 0;
  let posMajor = 0;
  let negMajor = 0;
  let posOpinion = 0;
  let negOpinion = 0;

  sentClusters.forEach((c, i) => {
    const idx = i + 1;
    // 판정이 빠진 기사는 보수적으로 "간접·의견" 취급 → 집계 제외
    const a = byIdx.get(idx) ?? { relevance: "INDIRECT", kind: "OPINION", impact: "NEUTRAL", materiality: "MINOR" };
    if (a.relevance === "UNRELATED") unrelated++;
    else if (a.kind === "PROMO") promo++;
    else if (a.relevance === "INDIRECT") indirect++;
    else if (a.kind === "FACT") {
      facts.push(idx);
      if (a.impact === "POSITIVE") positive++;
      if (a.impact === "NEGATIVE") negative++;
      if (a.materiality !== "MAJOR") return; // 소소한 일은 배지 점수 제외
      majorFacts.push(idx);
      const w = Math.min(c.size, MAX_PRESS_WEIGHT);
      if (a.impact === "POSITIVE") {
        posWeight += w;
        posMajor++;
      } else if (a.impact === "NEGATIVE") {
        negWeight += w;
        negMajor++;
      }
    } else {
      opinions.push(idx);
      if (a.materiality !== "MAJOR") return;
      const w = Math.min(c.size, MAX_PRESS_WEIGHT) * OPINION_WEIGHT;
      if (a.impact === "POSITIVE") {
        posWeight += w;
        posOpinion++;
      } else if (a.impact === "NEGATIVE") {
        negWeight += w;
        negOpinion++;
      }
    }
  });

  // 민감 공시는 코드 규칙(disclosureKeywords)의 위험도로 반영
  const sensitive = alerts.filter((a) => a.is_sensitive);
  const posDart = sensitive.filter((a) => a.risk_level === "POSITIVE").length;
  const negDart = sensitive.filter((a) => a.risk_level === "DANGER").length;
  posWeight += posDart * DART_POSITIVE;
  negWeight += negDart * DART_DANGER;
  const score = posWeight - negWeight;

  const describe = (facts: number, opinions: number, disclosures: number) =>
    [facts ? `사실 보도 ${facts}건` : null, disclosures ? `공시 ${disclosures}건` : null, opinions ? `전망 ${opinions}건` : null]
      .filter(Boolean)
      .join(", ");

  let sentiment_badge: SentimentBadge;
  let badge_reason: string;
  if (negDart > 0) {
    sentiment_badge = "DANGER";
    badge_reason = `주의가 필요한 공시(${sensitive.find((a) => a.risk_level === "DANGER")?.keyword ?? "민감 공시"})가 있어요`;
  } else if (posWeight >= BADGE_THRESHOLD && posWeight >= negWeight * DOMINANCE) {
    sentiment_badge = "POSITIVE";
    badge_reason = `호재 쪽이 뚜렷해요 (${describe(posMajor, posOpinion, posDart)})`;
  } else if (negWeight >= BADGE_THRESHOLD && negWeight >= posWeight * DOMINANCE) {
    sentiment_badge = "DANGER";
    badge_reason = `악재 쪽이 뚜렷해요 (${describe(negMajor, negOpinion, 0)})`;
  } else if (Math.max(posWeight, negWeight) >= BADGE_THRESHOLD && Math.min(posWeight, negWeight) >= MIXED_MIN) {
    sentiment_badge = "MIXED";
    badge_reason = `호재(${describe(posMajor, posOpinion, posDart)})와 악재(${describe(negMajor, negOpinion, 0)})가 함께 있어요`;
  } else {
    sentiment_badge = "NEUTRAL";
    badge_reason =
      posWeight || negWeight
        ? "영향 큰 소식이 적어 한쪽으로 판단하지 않았어요"
        : facts.length
          ? "주가를 크게 움직일 만한 소식은 없었어요"
          : "확인된 사실 보도가 없어요";
  }

  // 이유 줄: 유효한 근거만 남기고, 사실 근거 여부 표시
  const usable = new Set([...facts, ...opinions]);
  const weightOf = (newsRefs: number[], dartRefs: number[]) =>
    dartRefs.length * 3 +
    newsRefs.reduce(
      (s, n) => s + (majorFacts.includes(n) ? 2 : facts.includes(n) ? 1 : 0) * Math.min(sentClusters[n - 1].size, MAX_PRESS_WEIGHT),
      0,
    );
  const scored: { item: ReasonItem; weight: number }[] = [];
  for (const r of ai.reasons) {
    const newsRefs = r.news_refs.filter((n) => usable.has(n));
    const dartRefs = r.dart_refs.filter((d) => dartByIndex.has(d));
    if (!newsRefs.length && !dartRefs.length) continue; // 근거 없음 → 버림
    const hasFact = dartRefs.length > 0 || newsRefs.some((n) => facts.includes(n));
    scored.push({
      weight: weightOf(newsRefs, dartRefs),
      item: {
        text: r.text,
        basis: hasFact ? "fact" : "opinion",
        effect: r.effect,
        why: r.why || undefined,
        sources: newsRefs.map((n) => {
          const lead = sentClusters[n - 1].lead;
          return { title: lead.title, press: lead.press, url: lead.url };
        }),
        dart: dartRefs.map((d) => dartByIndex.get(d)!),
      },
    });
  }
  // 사실 근거 줄 먼저, 그 안에서 중요도(영향 큰 사실·매체 수·공시) 순
  scored.sort((a, b) => Number(b.item.basis === "fact") - Number(a.item.basis === "fact") || b.weight - a.weight);
  const reason_items = scored.map((s) => s.item);

  // 한 줄 요약: 근거가 걸러진 기사뿐이면 AI 문장을 쓰지 않고 가장 중요한 근거 줄로 대신
  const summaryOk =
    ai.summary_dart_refs.some((d) => dartByIndex.has(d)) || ai.summary_news_refs.some((n) => usable.has(n));
  const one_line_summary = summaryOk
    ? ai.one_line_summary
    : reason_items[0]
      ? truncate(reason_items[0].text, 50)
      : "최근 눈에 띄는 사실 보도가 없어요";
  // 종합 요약: 근거가 맞지 않거나 비었으면 남은 이유 줄을 이어서 대신
  const summary =
    summaryOk && ai.summary ? ai.summary : reason_items.map((r) => r.text).join(" ");

  // 화면 기사 목록: 사실 보도(영향 큰 것, 매체 수 많은 순) → 의견
  const toLink = (idx: number, kind: "FACT" | "OPINION"): NewsLink => {
    const c = sentClusters[idx - 1];
    return { ...c.lead, kind, impact: byIdx.get(idx)?.impact, reported_by: c.size };
  };
  const factOrder = [...facts].sort(
    (a, b) =>
      Number(majorFacts.includes(b)) - Number(majorFacts.includes(a)) ||
      sentClusters[b - 1].size - sentClusters[a - 1].size ||
      sentClusters[b - 1].lead.published_at.localeCompare(sentClusters[a - 1].lead.published_at),
  );
  const news_links = [...factOrder.map((i) => toLink(i, "FACT")), ...opinions.map((i) => toLink(i, "OPINION"))].slice(0, 6);

  return {
    sentiment_badge,
    badge_reason,
    one_line_summary,
    summary,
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
      major_facts: majorFacts.length,
      opinions: opinions.length,
      positive,
      negative,
      score,
    },
  };
}
