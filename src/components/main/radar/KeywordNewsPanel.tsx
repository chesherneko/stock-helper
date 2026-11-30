"use client";

import { useCallback, useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import type { NewsKeyword, RadarNewsItem } from "@/types";
import { NEWS_KEYWORDS, NEWS_KEYWORD_LABEL } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { timeAgo } from "@/lib/client/useStockResource";
import { Badge } from "@/components/ui/Badge";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { NewsReaderSheet } from "@/components/detail/NewsReaderSheet";
import { EmptyBox, HintLine, ScrollChips, SyncBar, hhmm, useRadarData } from "./radarCommon";

type KeywordFilter = NewsKeyword | "ALL";

/** [키워드 뉴스] DART 에 나오지 않는 인물·글로벌 계약 기사 (최근 48시간) */
export function KeywordNewsPanel() {
  const { selectStock, selected } = useApp();
  const [kw, setKw] = useState<KeywordFilter>("ALL");
  const [reading, setReading] = useState<RadarNewsItem | null>(null);
  const { data, error, loading, refreshing, refresh, retry } = useRadarData(
    "news",
    (force, signal) => api.getRadarNews(force, signal),
    5 * 60_000,
  );
  const items = useMemo(() => data?.items ?? [], [data]);
  const shown = kw === "ALL" ? items : items.filter((i) => i.keyword === kw);

  const closeReader = useCallback(() => setReading(null), []);

  const chips = [
    { id: "ALL" as KeywordFilter, label: "전체", count: items.length },
    ...NEWS_KEYWORDS.map((k) => ({ id: k as KeywordFilter, label: NEWS_KEYWORD_LABEL[k], count: items.filter((i) => i.keyword === k).length })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <SyncBar syncedLabel={data?.synced_at ? `${hhmm(data.synced_at)} 기준` : null} refreshing={refreshing} onRefresh={refresh} />
      <HintLine>공시에는 나오지 않는 인물 발언과 애플·아마존·글로벌 제약사 계약 기사를 모았어요. 기사 제목을 누르면 본문을 읽을 수 있어요.</HintLine>
      {data && <NoticeList notices={data.notices} />}
      <ScrollChips<KeywordFilter> label="키워드 고르기" items={chips} value={kw} onChange={setKw} />

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">키워드 뉴스를 모으고 있어요…</p>
          <SkeletonLines rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : shown.length === 0 ? (
        <EmptyBox>최근 이틀 동안 이 키워드로 모인 기사가 없어요.</EmptyBox>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((n) => (
            <li key={n.id} className="overflow-hidden rounded-2xl border border-line">
              <button
                type="button"
                onClick={() => setReading(n)}
                className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-surface-2/70"
              >
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <Badge tone="info">{NEWS_KEYWORD_LABEL[n.keyword]}</Badge>
                  <span>{timeAgo(n.published_at)}</span>
                  <span aria-hidden>·</span>
                  <span>{n.press}</span>
                  {n.cluster_count > 1 && (
                    <>
                      <span aria-hidden>·</span>
                      <span className="font-semibold text-ink">보도 {n.cluster_count}곳</span>
                    </>
                  )}
                </span>
                <span className="flex items-start gap-2 text-[1.0625rem] font-semibold leading-snug break-keep">
                  <span className="flex-1">{n.title}</span>
                  <BookOpen className="mt-1 size-4 shrink-0 text-muted" aria-label="본문 읽기" />
                </span>
                {n.summary && (
                  <span className="text-[0.9375rem] leading-relaxed text-muted break-keep">
                    {n.summary}
                    {n.ai_generated && (
                      <span className="ml-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 align-middle text-xs font-semibold">AI</span>
                    )}
                  </span>
                )}
              </button>
              {n.stocks.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
                  <span className="text-sm text-muted">연관 종목</span>
                  {n.stocks.map((s) => {
                    const on = selected?.stock_code === s.stock_code;
                    return (
                      <button
                        key={s.stock_code}
                        type="button"
                        onClick={() => selectStock(s)}
                        aria-current={on ? "true" : undefined}
                        className={`flex min-h-12 items-center rounded-full border px-4 text-base font-semibold transition-colors ${
                          on ? "border-primary bg-primary text-on-primary" : "border-line hover:bg-surface-2"
                        }`}
                      >
                        {s.stock_name}
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
      <NewsReaderSheet
        news={reading && { title: reading.title, press: reading.press, published_at: reading.published_at, url: reading.url }}
        onClose={closeReader}
      />
    </div>
  );
}
