"use client";

import { useState, type ReactNode } from "react";
import { BookOpen, ChevronDown, ExternalLink, FileText } from "lucide-react";
import type { NewsLink, RiskLevel, SentimentBadge, StockIssueResponse, StockSearchItem } from "@/types";
import { api } from "@/lib/client/api";
import { timeAgo, useStockResource } from "@/lib/client/useStockResource";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { AutoRetryNote, ErrorBox, NoticeList, RefreshRow, SectionTitle, SourceTag } from "./DetailCommon";
import { useAutoRetry } from "@/lib/client/useAutoRetry";
import { NewsReader } from "./NewsReader";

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

/** 제목을 눌러 접고 펼치는 구역 */
function Collapsible({
  title,
  count,
  aside,
  open,
  onToggle,
  tinted = false,
  children,
}: {
  /** true = 옅은 회색 바탕 (이웃 구역과 번갈아 구분) */
  tinted?: boolean;
  title: string;
  count: number;
  aside?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const id = `sec-${title.replace(/\s+/g, "-")}`;
  return (
    <section className={`rounded-2xl p-4 ${tinted ? "bg-surface-2" : "border border-line"}`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-1 text-left ${tinted ? "hover:bg-surface-3" : "hover:bg-surface-2"} ${open ? "mb-3" : ""}`}
      >
        <h3 className="text-lg font-bold">{title}</h3>
        <span
          className={`rounded-md px-1.5 py-0.5 text-sm font-semibold tabular-nums text-muted ${tinted ? "bg-surface-3" : "bg-surface-2"}`}
        >
          {count}
        </span>
        {aside && <span className="text-sm font-semibold text-muted">· {aside}</span>}
        <span className="ml-auto flex items-center gap-1 text-sm text-muted">
          {open ? "접기" : "펼치기"}
          <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </span>
      </button>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

const fetchIssue = (code: string, force: boolean, signal: AbortSignal) => api.getIssue(code, force, signal);

export function IssueTab({ stock }: { stock: StockSearchItem }) {
  const { data, error, loading, refreshing, refresh, retry, reload } = useStockResource<StockIssueResponse>(
    stock.stock_code,
    fetchIssue,
  );
  const autoRetry = useAutoRetry(!!data?.ai_retry, reload, stock.stock_code);
  const [reading, setReading] = useState<NewsLink | null>(null);
  // 펼침 상태는 기사 읽기 화면에 다녀와도 유지
  const [newsOpen, setNewsOpen] = useState(true);
  const [dartOpen, setDartOpen] = useState(true);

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
        <div className="mb-4 space-y-2">
          <p className="text-xl font-bold leading-snug tracking-tight">{data.one_line_summary}</p>
          {data.summary && data.summary !== data.one_line_summary && (
            <p className="text-base leading-relaxed">{data.summary}</p>
          )}
        </div>
        <RefreshRow generatedAt={data.generated_at} cached={data.cached} refreshing={refreshing} onRefresh={refresh} />
      </section>

      <AutoRetryNote state={autoRetry} busy={refreshing} />
      <NoticeList notices={data.notices} />

      {/* 2) 3줄 상세 원인 */}
      {/* 구역끼리 구분되도록 바탕을 번갈아: 왜 움직였을까(회색) → 핵심 뉴스(테두리) → 공시(회색) */}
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

      {/* 3) 핵심 뉴스 (접기 가능) */}
      <Collapsible
        title="핵심 뉴스"
        count={data.news_links.length}
        open={newsOpen}
        onToggle={() => setNewsOpen((v) => !v)}
      >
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
      </Collapsible>

      {/* 4) 최근 7일 DART 공시 쉬운 풀이 (접기 가능) */}
      <Collapsible
        title="최근 7일 공시"
        tinted
        count={data.dart_alerts.length}
        aside={sensitiveCount > 0 ? `주의 공시 ${sensitiveCount}건` : undefined}
        open={dartOpen}
        onToggle={() => setDartOpen((v) => !v)}
      >
        {data.dart_alerts.length === 0 ? (
          <p className="rounded-2xl bg-surface p-4 text-[0.9375rem] text-muted">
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
      </Collapsible>
    </div>
  );
}
