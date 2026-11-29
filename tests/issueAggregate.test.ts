import { describe, expect, it } from "vitest";
import type { DartAlert, NewsLink } from "@/types";
import type { IssueSummaryOutput } from "@/lib/adapters/gemini";
import type { NewsCluster, NewsFilterResult } from "@/lib/analysis/newsFilter";
import { aggregateIssue } from "@/lib/analysis/issueAggregate";

type Assessment = IssueSummaryOutput["news_assessments"][number];

function cluster(title: string, size: number, hour = 1): NewsCluster {
  const lead: NewsLink = {
    title,
    press: `매체${hour}`,
    published_at: `2026-11-28T${String(hour).padStart(2, "0")}:00:00Z`,
    url: `https://example.com/${hour}`,
  };
  return { lead, size, presses: Array.from({ length: size }, (_, i) => `매체${hour}-${i}`) };
}

function filtered(clusters: NewsCluster[]): NewsFilterResult {
  return { clusters, dropped: { unrelated: 2, promo: 1, roundup: 0, duplicate: 1 }, total: clusters.length + 4 };
}

function fact(index: number, impact: Assessment["impact"], materiality: Assessment["materiality"] = "MAJOR"): Assessment {
  return { index, relevance: "DIRECT", kind: "FACT", impact, materiality };
}

function ai(assessments: Assessment[], extra: Partial<IssueSummaryOutput> = {}): IssueSummaryOutput {
  return {
    news_assessments: assessments,
    one_line_summary: "AI 한 줄 요약",
    summary: "AI 종합 요약",
    summary_news_refs: [1],
    summary_dart_refs: [],
    reasons: [],
    dart_alerts: [],
    ...extra,
  };
}

const dangerAlert: DartAlert = {
  raw_title: "유상증자결정",
  easy_explanation: "",
  risk_level: "DANGER",
  is_sensitive: true,
  keyword: "유상증자",
  rcept_no: "1",
  rcept_dt: "2026-11-28",
  url: "https://dart.fss.or.kr/1",
};

describe("이슈 배지 집계", () => {
  it("영향 큰 호재 사실 보도가 뚜렷하면 POSITIVE (매체 수 가중)", () => {
    const cs = [cluster("수주 공시", 2, 2), cluster("실적 개선", 1, 1)];
    const r = aggregateIssue(filtered(cs), cs, [], new Map(), ai([fact(1, "POSITIVE"), fact(2, "POSITIVE")]));
    expect(r.sentiment_badge).toBe("POSITIVE");
    expect(r.stats).toMatchObject({ facts: 2, major_facts: 2, positive: 2, negative: 0, score: 3 });
    expect(r.stats.dropped_unrelated).toBe(2);
  });

  it("위험 공시가 있으면 뉴스와 상관없이 DANGER", () => {
    const cs = [cluster("수주 공시", 3)];
    const r = aggregateIssue(filtered(cs), cs, [dangerAlert], new Map(), ai([fact(1, "POSITIVE")]));
    expect(r.sentiment_badge).toBe("DANGER");
    expect(r.badge_reason).toContain("유상증자");
  });

  it("호재와 악재가 함께 의미 있게 있으면 MIXED", () => {
    const cs = [cluster("호재", 2, 2), cluster("악재", 1, 1)];
    const r = aggregateIssue(filtered(cs), cs, [], new Map(), ai([fact(1, "POSITIVE"), fact(2, "NEGATIVE")]));
    expect(r.sentiment_badge).toBe("MIXED");
  });

  it("소소한 일만 있으면 NEUTRAL, 의견 기사는 절반만 반영", () => {
    const cs = [cluster("작은 소식", 3)];
    const minor = aggregateIssue(filtered(cs), cs, [], new Map(), ai([fact(1, "POSITIVE", "MINOR")]));
    expect(minor.sentiment_badge).toBe("NEUTRAL");
    expect(minor.badge_reason).toBe("주가를 크게 움직일 만한 소식은 없었어요");

    const opinion: Assessment = { index: 1, relevance: "DIRECT", kind: "OPINION", impact: "POSITIVE", materiality: "MAJOR" };
    const op = aggregateIssue(filtered(cs), cs, [], new Map(), ai([opinion]));
    expect(op.sentiment_badge).toBe("NEUTRAL"); // 3매체 × 0.5 = 1.5 < 기준 2
    expect(op.stats.opinions).toBe(1);
  });

  it("근거 없는 이유 줄은 버리고, 사실 근거 줄을 먼저 둔다", () => {
    const cs = [cluster("사실 기사", 1, 2), cluster("전망 기사", 1, 1)];
    const opinion: Assessment = { index: 2, relevance: "DIRECT", kind: "OPINION", impact: "NEUTRAL", materiality: "MINOR" };
    const r = aggregateIssue(
      filtered(cs),
      cs,
      [],
      new Map(),
      ai([fact(1, "POSITIVE"), opinion], {
        summary_news_refs: [99], // 없는 번호 → AI 요약을 쓰지 않음
        reasons: [
          { text: "전망만 있는 줄", effect: "NEUTRAL", why: "", news_refs: [2], dart_refs: [] },
          { text: "근거 없는 줄", effect: "POSITIVE", why: "", news_refs: [99], dart_refs: [] },
          { text: "사실 근거 줄", effect: "POSITIVE", why: "이유", news_refs: [1], dart_refs: [] },
        ],
      }),
    );
    expect(r.reason_items.map((i) => [i.text, i.basis])).toEqual([
      ["사실 근거 줄", "fact"],
      ["전망만 있는 줄", "opinion"],
    ]);
    expect(r.one_line_summary).toBe("사실 근거 줄");
    expect(r.summary).toBe("사실 근거 줄 전망만 있는 줄");
    expect(r.news_links.map((l) => l.kind)).toEqual(["FACT", "OPINION"]);
  });
});
