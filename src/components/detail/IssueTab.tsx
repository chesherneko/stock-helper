"use client";

import { useCallback, useState } from "react";
import { BookOpen, ExternalLink, FileText, Loader2 } from "lucide-react";
import type { NewsLink, RiskLevel, SentimentBadge, StockIssueResponse, StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { useStockResource, type StockFetcher } from "@/lib/client/useStockResource";
import { timeAgo } from "@/lib/format/date";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { LoadingBox, SkeletonLines } from "@/components/ui/Skeleton";
import { RefreshRow, SectionTitle } from "./DetailCommon";
import { AutoRetryNote, ErrorBox, NoticeList, SourceTag } from "@/components/ui/Notice";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { NewsReaderSheet } from "@/components/news/NewsReaderSheet";

const SENTIMENT: Record<SentimentBadge, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재" },
  DANGER: { tone: "danger", icon: "🔴", label: "악재주의" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "단순수급" },
  MIXED: { tone: "info", icon: "🟠", label: "호재·우려 공존" },
};

const RISK: Record<RiskLevel, { tone: BadgeTone; icon: string; label: string; ring: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재성", ring: "border-emerald-500/50" },
  DANGER: { tone: "danger", icon: "🔴", label: "위험", ring: "border-up/50" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "확인 필요", ring: "border-amber-500/50" },
};

/** "기사 23건 중 5건 반영 · 의견 2 · 제외 16" */
const EFFECT_LABEL = {
  POSITIVE: "호재로 보는 이유",
  NEGATIVE: "악재로 보는 이유",
  NEUTRAL: "주가 영향",
} as const;

type IssueSection = "summary" | "news" | "dart";

/**
 * 1) 빠른 응답(기사·공시 목록 + 기본 정리)을 먼저 그리고 2) AI 요약이 오면 바꿔 끼움.
 * AI 요약 요청이 실패하면 먼저 받은 목록은 그대로 두고 안내만 덧붙임.
 */
const fetchIssue: StockFetcher<StockIssueResponse> = async (code, force, signal, emit) => {
  if (force) return api.getIssue(code, true, signal);
  const quick = await api.getIssue(code, false, signal, "quick");
  if (!quick.ai_pending) return quick;
  emit(quick);
  try {
    return await api.getIssue(code, false, signal);
  } catch {
    return {
      ...quick,
      ai_pending: false,
      ai_retry: true,
      notices: [...quick.notices, "AI 요약을 받지 못해 기본 정리를 보여 드려요. 잠시 뒤 다시 시도해요."],
    };
  }
};

/** 같은 종목을 5분 안에 다시 열면 바로 보여 줌 (서버 캐시는 10분) */
export const ISSUE_CLIENT_CACHE = { kind: "issue", ttlMs: 5 * 60_000 };

export function IssueTab({ stock }: { stock: StockSearchItem }) {
  const { data, error, loading, refreshing, refresh, retry, reload } = useStockResource<StockIssueResponse>(
    stock.stock_code,
    fetchIssue,
    ISSUE_CLIENT_CACHE,
  );
  const autoRetry = useAutoRetry(!!data?.ai_retry, reload, stock.stock_code);
  const [reading, setReading] = useState<NewsLink | null>(null);
  const closeReader = useCallback(() => setReading(null), []);
  const [section, setSection] = useState<IssueSection>("summary");

  if (loading) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        <LoadingBox message="뉴스와 공시를 모아 정리하고 있어요…" rows={4} />
        <SkeletonLines rows={3} />
      </div>
    );
  }
  if (error || !data) return <ErrorBox message={error ?? "이슈를 불러오지 못했어요."} onRetry={retry} />;

  const s = SENTIMENT[data.sentiment_badge];
  const sensitiveCount = data.dart_alerts.filter((a) => a.is_sensitive).length;

  return (
    <div className="flex flex-col gap-4">
      <ChipGroup<IssueSection>
        layout="sticky"
        label="뉴스·공시 항목 고르기"
        value={section}
        onChange={setSection}
        items={[
          { id: "summary", label: "요약" },
          { id: "news", label: "뉴스", count: data.news_links.length },
          { id: "dart", label: "공시", count: data.dart_alerts.length },
        ]}
      />

      <AutoRetryNote state={autoRetry} busy={refreshing} />

      {section === "summary" && (
        <>
          {/* 배지 + 1줄 요약 */}
          <section className="rounded-2xl border border-line p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge tone={s.tone} icon={s.icon} className="px-3 py-1 text-base">
                {s.label}
              </Badge>
              <SourceTag ai={data.ai_generated} />
              {data.ai_pending && (
                <span role="status" className="inline-flex items-center gap-1.5 text-sm text-muted">
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  AI가 요약을 정리하고 있어요…
                </span>
              )}
            </div>
            <div className="space-y-2">
              <p className="text-xl font-bold leading-snug tracking-tight">{data.one_line_summary}</p>
              {data.summary && data.summary !== data.one_line_summary && (
                <p className="text-base leading-relaxed">{data.summary}</p>
              )}
            </div>
          </section>

          {/* 왜 움직였을까 (3줄 상세 원인) */}
          <section className="rounded-2xl bg-surface-2 p-4">
            <SectionTitle>왜 움직였을까?</SectionTitle>
            {data.reason_items && data.reason_items.length > 0 ? (
              <ol className="space-y-3">
                {data.reason_items.map((r, i) => (
                  <li key={i} className="flex gap-3 text-base leading-relaxed">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-sm font-bold tabular-nums">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p>
                        {r.basis === "opinion" && (
                          <span className="mr-1.5 rounded-md bg-surface px-1.5 py-0.5 text-xs font-semibold text-muted">의견·전망</span>
                        )}
                        {r.text}
                      </p>
                      {r.why && (
                        <p className="mt-1 text-sm leading-relaxed text-muted">
                          <span className="font-semibold text-ink">{EFFECT_LABEL[r.effect ?? "NEUTRAL"]}</span> {r.why}
                        </p>
                      )}
                      {(r.sources.length > 0 || r.dart.length > 0) && r.basis !== "headline" && (
                        <details className="mt-1 text-sm text-muted">
                          <summary className="cursor-pointer select-none py-1 hover:text-ink">
                            근거 {r.sources.length + r.dart.length}건 보기
                          </summary>
                          <ul className="mt-1 space-y-1 border-l-2 border-line pl-3">
                            {r.dart.map((d) => (
                              <li key={d.url}>
                                <a href={d.url} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                                  [공시] {d.title}
                                </a>
                              </li>
                            ))}
                            {r.sources.map((src) => (
                              <li key={src.url}>
                                <a href={src.url} target="_blank" rel="noopener noreferrer" className="hover:text-ink hover:underline">
                                  [{src.press}] {src.title}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </details>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <ol className="space-y-2.5">
                {data.three_line_reasons.map((r, i) => (
                  <li key={i} className="flex gap-3 text-base leading-relaxed">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface text-sm font-bold tabular-nums">
                      {i + 1}
                    </span>
                    <span className="pt-0.5">{r}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

        </>
      )}

      {section === "news" && (
        <section className="flex flex-col gap-3">
          <SectionTitle>핵심 뉴스</SectionTitle>
          {data.news_links.length === 0 ? (
            <p className="rounded-2xl bg-surface-2 p-4 text-[0.9375rem] text-muted">
              {data.sources.news === "ok" || data.sources.news === "empty"
                ? "최근 관련 뉴스가 없어요."
                : "뉴스를 불러오지 못했어요."}
            </p>
          ) : (
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {data.news_links.map((n) => (
                <li key={n.url} className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => setReading(n)}
                    className="flex min-h-12 min-w-0 flex-1 items-start gap-3 p-4 text-left hover:bg-surface-2"
                  >
                    <BookOpen className="mt-1 size-4 shrink-0 text-muted" aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-base font-semibold leading-snug">{n.title}</span>
                      <span className="mt-0.5 block text-sm text-muted">
                        {n.kind === "FACT" ? "사실 보도 · " : n.kind === "OPINION" ? "의견·전망 · " : ""}
                        {n.press}
                        {n.reported_by && n.reported_by > 1 ? ` 외 ${n.reported_by - 1}곳` : ""} · {timeAgo(n.published_at)} · 눌러서 본문 읽기
                      </span>
                    </span>
                  </button>
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${n.title} 원문 새 창으로 열기`}
                    className="flex min-w-12 items-center justify-center border-l border-line text-muted hover:bg-surface-2 hover:text-ink"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {section === "dart" && (
        <section className="flex flex-col gap-3">
          <SectionTitle aside={sensitiveCount > 0 ? <span className="text-sm font-semibold text-up">주의 공시 {sensitiveCount}건</span> : undefined}>
            최근 7일 공시
          </SectionTitle>
          {data.dart_alerts.length === 0 ? (
            <p className="rounded-2xl bg-surface-2 p-4 text-[0.9375rem] text-muted">
              {data.sources.dart === "ok" || data.sources.dart === "empty"
                ? "최근 7일 동안 올라온 공시가 없어요."
                : "공시 정보를 불러오지 못했어요."}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {data.dart_alerts.slice(0, 10).map((a) => {
                const r = RISK[a.risk_level];
                return (
                  <li
                    key={a.rcept_no}
                    className={`rounded-2xl border bg-surface p-4 ${a.is_sensitive ? `${r.ring} border-2` : "border-line"}`}
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={r.tone} icon={r.icon}>
                        {r.label}
                      </Badge>
                      {a.keyword && (
                        <span className="rounded-md bg-surface-2 px-2 py-0.5 text-sm font-bold">{a.keyword}</span>
                      )}
                      <span className="ml-auto text-sm text-muted tabular-nums">{a.rcept_dt}</span>
                    </div>
                    <p className="mb-1 text-base font-semibold leading-snug">{a.easy_explanation}</p>
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1.5 text-[0.9375rem] text-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      <FileText className="size-4 shrink-0" aria-hidden />
                      <span className="line-clamp-2">{a.raw_title}</span>
                      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                      <span className="sr-only">(DART 원문, 새 창)</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <NoticeList notices={data.notices} />
      {!data.ai_pending && (
        <RefreshRow generatedAt={data.generated_at} cached={data.cached} refreshing={refreshing} onRefresh={refresh} />
      )}
      <NewsReaderSheet news={reading} onClose={closeReader} />
    </div>
  );
}
