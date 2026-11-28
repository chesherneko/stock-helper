"use client";

import { useState } from "react";
import { BookOpen, ExternalLink, FileText } from "lucide-react";
import type { NewsLink, NewsStats, RiskLevel, SentimentBadge, StockIssueResponse, StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { timeAgo, useStockResource } from "@/lib/client/useStockResource";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList, RefreshRow, SectionTitle, SourceTag } from "./DetailCommon";
import { NewsReader } from "./NewsReader";

const SENTIMENT: Record<SentimentBadge, { tone: BadgeTone; icon: string; label: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재" },
  DANGER: { tone: "danger", icon: "🔴", label: "악재주의" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "단순수급" },
};

const RISK: Record<RiskLevel, { tone: BadgeTone; icon: string; label: string; ring: string }> = {
  POSITIVE: { tone: "good", icon: "🟢", label: "호재성", ring: "border-emerald-500/50" },
  DANGER: { tone: "danger", icon: "🔴", label: "위험", ring: "border-up/50" },
  NEUTRAL: { tone: "neutral", icon: "🟡", label: "확인 필요", ring: "border-amber-500/50" },
};

/** "기사 23건 중 5건 반영 · 의견 2 · 제외 16" */
function StatsLine({ stats, ai }: { stats: NewsStats; ai: boolean }) {
  const excluded =
    stats.dropped_unrelated + stats.dropped_promo + stats.dropped_roundup + stats.dropped_duplicate + stats.dropped_indirect;
  const parts = [
    stats.dropped_duplicate ? `중복 ${stats.dropped_duplicate}` : null,
    stats.dropped_unrelated ? `무관 ${stats.dropped_unrelated}` : null,
    stats.dropped_promo ? `광고·낚시 ${stats.dropped_promo}` : null,
    stats.dropped_roundup ? `시황 나열 ${stats.dropped_roundup}` : null,
    stats.dropped_indirect ? `업종 기사 ${stats.dropped_indirect}` : null,
  ].filter(Boolean);
  return (
    <p className="mb-3 rounded-xl bg-surface-2 px-3 py-2 text-sm leading-relaxed text-muted">
      {ai ? (
        <>
          기사 {stats.total}건 중 <b className="text-ink">사실 보도 {stats.facts}건</b>으로 판단
          {stats.major_facts !== undefined && stats.facts > 0 ? ` (주가에 영향 큰 일 ${stats.major_facts}건)` : ""}
          {stats.opinions ? ` · 의견·전망 ${stats.opinions}건은 참고만` : ""}
        </>
      ) : (
        <>기사 {stats.total}건 중 {stats.total - excluded}건 남김 (AI 판정 없이 코드로만 거름)</>
      )}
      {excluded > 0 && (
        <>
          <br />
          걸러낸 기사 {excluded}건{parts.length ? ` (${parts.join(", ")})` : ""}
        </>
      )}
    </p>
  );
}

const fetchIssue = (code: string, force: boolean, signal: AbortSignal) => api.getIssue(code, force, signal);

export function IssueTab({ stock }: { stock: StockSearchItem }) {
  const { data, error, loading, refreshing, refresh, retry } = useStockResource<StockIssueResponse>(
    stock.stock_code,
    fetchIssue,
  );
  const [reading, setReading] = useState<NewsLink | null>(null);

  if (loading) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        <section className="rounded-2xl border border-line p-5">
          <p className="mb-3 text-[0.9375rem] text-muted">뉴스와 공시를 모아 정리하고 있어요…</p>
          <SkeletonLines rows={4} />
        </section>
        <SkeletonLines rows={3} />
      </div>
    );
  }
  if (error || !data) return <ErrorBox message={error ?? "이슈를 불러오지 못했어요."} onRetry={retry} />;

  if (reading) return <NewsReader news={reading} onBack={() => setReading(null)} />;

  const s = SENTIMENT[data.sentiment_badge];
  const sensitiveCount = data.dart_alerts.filter((a) => a.is_sensitive).length;

  return (
    <div className="flex flex-col gap-5">
      {/* 1) 배지 + 1줄 요약 + 새로고침 */}
      <section className="rounded-2xl border border-line p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge tone={s.tone} icon={s.icon} className="px-3 py-1 text-base">
            {s.label}
          </Badge>
          <SourceTag ai={data.ai_generated} />
        </div>
        <p className="mb-2 text-xl font-bold leading-snug tracking-tight">{data.one_line_summary}</p>
        {data.badge_reason && <p className="mb-4 text-sm leading-relaxed text-muted">배지 근거: {data.badge_reason}</p>}
        {!data.badge_reason && <div className="mb-2" />}
        <RefreshRow generatedAt={data.generated_at} cached={data.cached} refreshing={refreshing} onRefresh={refresh} />
      </section>

      <NoticeList notices={data.notices} />

      {/* 2) 3줄 상세 원인 */}
      <section>
        <SectionTitle>왜 움직였을까?</SectionTitle>
        {data.news_stats && data.news_stats.total > 0 && <StatsLine stats={data.news_stats} ai={data.ai_generated} />}
        {data.reason_items && data.reason_items.length > 0 ? (
          <ol className="space-y-3">
            {data.reason_items.map((r, i) => (
              <li key={i} className="flex gap-3 text-base leading-relaxed">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm font-bold tabular-nums">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <p>
                    {r.basis === "opinion" && (
                      <span className="mr-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 text-xs font-semibold text-muted">의견·전망</span>
                    )}
                    {r.text}
                  </p>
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
                <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-sm font-bold tabular-nums">
                  {i + 1}
                </span>
                <span className="pt-0.5">{r}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* 3) 최근 7일 DART 공시 쉬운 풀이 */}
      <section>
        <SectionTitle
          aside={
            sensitiveCount > 0 ? (
              <span className="text-sm font-semibold text-muted">주의 공시 {sensitiveCount}건</span>
            ) : undefined
          }
        >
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
                  className={`rounded-2xl border p-4 ${a.is_sensitive ? `${r.ring} border-2` : "border-line"}`}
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

      {/* 4) 핵심 뉴스 원문 링크 */}
      <section>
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
    </div>
  );
}
