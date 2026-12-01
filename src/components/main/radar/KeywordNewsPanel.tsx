"use client";

import { useCallback, useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import type { NewsKeyword, RadarNewsItem } from "@/types";
import { NEWS_KEYWORDS, NEWS_KEYWORD_LABEL } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { hhmm, timeAgo } from "@/lib/format/date";
import { Badge } from "@/components/ui/Badge";
import { LoadingBox } from "@/components/ui/Skeleton";
import { AiMark, EmptyBox, ErrorBox, HintLine, NoticeList } from "@/components/ui/Notice";
import { ChipGroup } from "@/components/ui/ChipGroup";
import { NewsReaderSheet } from "@/components/news/NewsReaderSheet";
import { SyncBar, useRadarData } from "./radarCommon";

type KeywordFilter = NewsKeyword | "ALL";

/** [단독] 칩은 키워드와 상관없이 [단독] 머리말 기사를 모두 보여 줌 */
function inKeyword(item: RadarNewsItem, kw: KeywordFilter): boolean {
  if (kw === "ALL") return true;
  if (kw === "EXCLUSIVE") return item.exclusive;
  return item.keyword === kw;
}

/** [키워드 뉴스] DART 에 나오지 않는 인물·글로벌 계약·주제 키워드 기사 (최근 48시간) */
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
  const shown = items.filter((i) => inKeyword(i, kw));

  const closeReader = useCallback(() => setReading(null), []);

  const chips = [
    { id: "ALL" as KeywordFilter, label: "전체", count: items.length },
    ...NEWS_KEYWORDS.map((k) => ({ id: k as KeywordFilter, label: NEWS_KEYWORD_LABEL[k], count: items.filter((i) => inKeyword(i, k)).length })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <SyncBar syncedLabel={data?.synced_at ? `${hhmm(data.synced_at)} 기준` : null} refreshing={refreshing} onRefresh={refresh} />
      <HintLine>공시에는 나오지 않는 인물 발언, 글로벌 계약, 단독·조단위 계약·기술이전·비만·데이터센터 기사를 모았어요. 주제 키워드는 상장 종목 이름이 나온 기사만 보여 드려요. 기사 제목을 누르면 본문을 읽을 수 있어요.</HintLine>
      {data && <NoticeList notices={data.notices} />}
      <ChipGroup<KeywordFilter> layout="scroll" label="키워드 고르기" items={chips} value={kw} onChange={setKw} />

      {loading && !data ? (
        <LoadingBox message="키워드 뉴스를 모으고 있어요…" />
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
                  {n.keyword !== "EXCLUSIVE" && <Badge tone="info">{NEWS_KEYWORD_LABEL[n.keyword]}</Badge>}
                  {n.exclusive && <Badge tone="neutral">단독</Badge>}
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
                {n.exclusive && (
                  <span className="text-sm text-muted">공시로 확인되기 전 보도일 수 있어요.</span>
                )}
                {n.summary && (
                  <span className="text-[0.9375rem] leading-relaxed text-muted break-keep">
                    {n.summary}
                    {n.ai_generated && <AiMark />}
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
      <NewsReaderSheet news={reading} onClose={closeReader} />
    </div>
  );
}
