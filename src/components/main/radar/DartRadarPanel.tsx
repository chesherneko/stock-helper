"use client";

import { useMemo, useState } from "react";
import { ChevronsDown, ExternalLink } from "lucide-react";
import type { RadarDartItem, RadarDay, RadarTag, StockQuote } from "@/types";
import { RADAR_TAGS, RADAR_TAG_LABEL } from "@/types";
import { useApp } from "@/components/layout/AppProvider";
import { api } from "@/lib/client/api";
import { useQuotes } from "@/lib/client/useQuotes";
import { Badge } from "@/components/ui/Badge";
import { ChangeRate } from "@/components/ui/ChangeRate";
import { Segmented } from "@/components/ui/Segmented";
import { SkeletonLines } from "@/components/ui/PhaseNotice";
import { ErrorBox, NoticeList } from "@/components/detail/DetailCommon";
import { EmptyBox, HintLine, ImpactBadge, ScrollChips, SyncBar, hhmm, monthDay, useRadarData } from "./radarCommon";

type TagFilter = RadarTag | "ALL";
const QUOTE_LIMIT = 45;

/** [DART 공시 레이더] 오늘/전일 공시 중 큰 계약·자사주·제3자 유증·기술이전·빅테크/빅파마만 */
export function DartRadarPanel() {
  const { selectStock, selected, autoRefreshTick } = useApp();
  const [day, setDay] = useState<RadarDay>("today");
  const [tag, setTag] = useState<TagFilter>("ALL");
  const { data, error, loading, refreshing, refresh, retry } = useRadarData(
    `dart:${day}`,
    (_force, signal) => api.getRadarDart(day, signal),
    60_000,
  );

  const items = useMemo(() => data?.items ?? [], [data]);
  const shown = tag === "ALL" ? items : items.filter((i) => i.tags.includes(tag));
  const { quotes, loading: quotesLoading } = useQuotes(
    shown.slice(0, QUOTE_LIMIT).map((i) => i.stock.stock_code),
    autoRefreshTick,
  );

  const chips = [
    { id: "ALL" as TagFilter, label: "전체", count: items.length },
    ...RADAR_TAGS.map((t) => ({ id: t as TagFilter, label: RADAR_TAG_LABEL[t], count: items.filter((i) => i.tags.includes(t)).length })),
  ];
  const syncedLabel = data?.synced_at ? `${hhmm(data.synced_at)} 기준` : null;
  const dayLabel = day === "today" ? "오늘" : "전일";

  return (
    <div className="flex flex-col gap-3">
      <SyncBar syncedLabel={syncedLabel} refreshing={refreshing} onRefresh={refresh}>
        <Segmented<RadarDay>
          label="공시 날짜"
          value={day}
          onChange={setDay}
          items={[
            { value: "today", label: "오늘 공시" },
            { value: "prev", label: "전일 공시" },
          ]}
        />
      </SyncBar>

      {data && data.pending_count > 0 && !data.busy && (
        <button
          type="button"
          onClick={refresh}
          disabled={refreshing}
          className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 text-base font-semibold transition-colors hover:bg-surface-2 disabled:opacity-60"
        >
          <ChevronsDown className={`size-5 ${refreshing ? "animate-bounce" : ""}`} aria-hidden />
          {refreshing ? "공시 원문을 확인하는 중…" : `이어서 더 불러오기 (남은 공시 ${data.pending_count}건)`}
        </button>
      )}

      <HintLine>
        코스피·코스닥 {dayLabel} 공시{data && day === "prev" ? `(${monthDay(data.target_date)})` : ""} 가운데 큰 계약, 자사주,
        제3자 유상증자, 기술이전처럼 눈여겨볼 것만 골랐어요.
        {data && data.scanned_count > 0 ? ` 지금까지 ${data.scanned_count.toLocaleString("ko-KR")}건을 훑었어요.` : ""}
      </HintLine>

      {data && <NoticeList notices={data.notices} />}

      <ScrollChips<TagFilter> label="공시 종류 고르기" items={chips} value={tag} onChange={setTag} />

      {loading && !data ? (
        <div className="rounded-2xl border border-line p-5" aria-busy="true">
          <p className="mb-3 text-[0.9375rem] text-muted">
            {dayLabel} 공시를 훑어보고 있어요… 처음에는 30초쯤 걸릴 수 있어요.
          </p>
          <SkeletonLines rows={5} />
        </div>
      ) : error && !data ? (
        <ErrorBox message={error} onRetry={retry} />
      ) : shown.length === 0 ? (
        <EmptyBox>
          {items.length === 0
            ? data?.synced_at
              ? `${dayLabel} 아직 레이더에 걸린 공시가 없어요.`
              : "아직 공시를 확인하지 못했어요. 잠시 뒤 [새로고침]을 눌러 주세요."
            : "이 종류의 공시는 없어요. 다른 칩을 골라 보세요."}
        </EmptyBox>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((it) => (
            <DartCard
              key={it.rcept_no}
              item={it}
              day={day}
              quote={quotes[it.stock.stock_code]}
              quotesLoading={quotesLoading}
              selected={selected?.stock_code === it.stock.stock_code}
              onSelect={() => selectStock(it.stock)}
            />
          ))}
        </ul>
      )}
      {data && error && <p className="text-sm text-muted">새로고침 실패: {error}</p>}
    </div>
  );
}

function DartCard({
  item,
  day,
  quote,
  quotesLoading,
  selected,
  onSelect,
}: {
  item: RadarDartItem;
  day: RadarDay;
  quote: StockQuote | null | undefined;
  quotesLoading: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const when = day === "today" ? `${hhmm(item.found_at)} 확인` : monthDay(item.rcept_dt);
  return (
    <li className={`overflow-hidden rounded-2xl border transition-colors ${selected ? "border-primary/50 bg-surface-2" : "border-line"}`}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-surface-2/70"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          {item.tags.map((t) => (
            <Badge key={t} tone="info">
              {RADAR_TAG_LABEL[t]}
            </Badge>
          ))}
          <ImpactBadge impact={item.impact} />
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-lg font-bold">{item.stock.stock_name}</span>
          {quote ? (
            <ChangeRate rate={quote.change_pct} className="shrink-0 text-base" />
          ) : quote === undefined && quotesLoading ? (
            <span className="skeleton inline-block h-4 w-14 shrink-0" aria-label="등락률 불러오는 중" />
          ) : null}
          <span className="ml-auto shrink-0 text-sm text-muted tabular-nums">{when}</span>
        </span>
        <span className="text-base font-semibold leading-snug break-keep">{item.headline}</span>
        <span className="text-[0.9375rem] leading-relaxed text-muted break-keep">
          {item.summary}
          {item.ai_generated && (
            <span className="ml-1.5 rounded-md bg-surface-3 px-1.5 py-0.5 align-middle text-xs font-semibold">AI</span>
          )}
        </span>
      </button>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2">
        {item.chips.map((c) => (
          <span key={`${c.label}-${c.value}`} className="max-w-full truncate rounded-lg bg-surface-2 px-2.5 py-1 text-sm">
            <span className="text-muted">{c.label}</span> <b className="font-semibold">{c.value}</b>
          </span>
        ))}
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto flex min-h-12 items-center gap-1 rounded-xl px-3 text-[0.9375rem] font-semibold transition-colors hover:bg-surface-2"
        >
          DART 원문
          <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only">(새 창)</span>
        </a>
      </div>
    </li>
  );
}
